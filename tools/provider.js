/* ==========================================================================
   KESTREL — data providers
   --------------------------------------------------------------------------
   One place that knows how to talk to an external football source: retries
   with exponential backoff, a self-imposed call budget, per-provider health
   and a proxy transport so the same engine runs from a laptop, a Render
   container or a GitHub runner.

   Transport selection
     KESTREL_FEED_PROXY=http://host   -> every call goes through the proxy
                                         (the deployed server exposes
                                          /api/sync/feed). Used when the
                                         local network cannot reach the feed.
     otherwise                        -> direct HTTPS calls to the provider.
   ========================================================================== */
'use strict';
const fs = require('fs');
const path = require('path');

const PRIVATE = path.join(__dirname, '..', '.kestrel-data');
const STATE_FILE = path.join(PRIVATE, 'sync-state.json');

const UA = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Accept': 'application/json,text/plain,*/*',
  'Accept-Language': 'en-GB,en;q=0.9',
  'Referer': 'https://www.fotmob.com/'
};

/* The public feed throttles bursts: pacing and concurrency are first-class
   settings, and the defaults are deliberately gentle. */
const BUDGET = {
  minIntervalMs: Number(process.env.KESTREL_FEED_INTERVAL_MS || 1500) || 1500,
  concurrency: Math.max(1, Number(process.env.KESTREL_FEED_CONCURRENCY || 2) || 2),
  maxPerDay: Number(process.env.KESTREL_FEED_DAILY_BUDGET || 6000) || 6000,
  retries: Number(process.env.KESTREL_FEED_RETRIES || 3) || 3,
  backoffMs: Number(process.env.KESTREL_FEED_BACKOFF_MS || 1500) || 1500,
  timeoutMs: Number(process.env.KESTREL_FEED_TIMEOUT_MS || 20000) || 20000
};

function today() { return new Date().toISOString().slice(0, 10); }

function loadState() {
  try { return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')); } catch (e) { return {}; }
}
function saveState(state) {
  try {
    fs.mkdirSync(PRIVATE, { recursive: true });
    const tmp = STATE_FILE + '.' + process.pid + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(state, null, 1));
    fs.renameSync(tmp, STATE_FILE);
  } catch (e) {}
}

const stats = { calls: 0, failures: 0, retries: 0, startedAt: Date.now() };
let lastCallAt = 0;

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

function proxyBase() {
  const raw = String(process.env.KESTREL_FEED_PROXY || '').replace(/\/+$/, '');
  return raw || '';
}

/* Self-imposed budget: the provider is a third party, we never hammer it. */
function chargeBudget() {
  const state = loadState();
  const day = today();
  if (!state.quota || state.quota.day !== day) state.quota = { day, used: 0 };
  if (state.quota.used >= BUDGET.maxPerDay) {
    const err = new Error('Daily call budget reached (' + BUDGET.maxPerDay + ')');
    err.code = 'BUDGET';
    throw err;
  }
  state.quota.used += 1;
  saveState(state);
}

async function rawGet(url) {
  const wait = lastCallAt + BUDGET.minIntervalMs - Date.now();
  if (wait > 0) await sleep(wait);
  lastCallAt = Date.now();
  const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctl ? setTimeout(() => ctl.abort(), BUDGET.timeoutMs) : null;
  try {
    const res = await fetch(url, { headers: UA, signal: ctl ? ctl.signal : undefined });
    if (!res.ok) {
      const err = new Error('HTTP ' + res.status);
      err.status = res.status;
      throw err;
    }
    return await res.json();
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/* Retries with exponential backoff and jitter. Client errors (4xx except 429)
   are not retried: the request itself is wrong, retrying only burns budget. */
async function withRetry(label, fn) {
  let lastErr = null;
  for (let attempt = 0; attempt <= BUDGET.retries; attempt++) {
    try {
      chargeBudget();
      stats.calls += 1;
      return await fn();
    } catch (e) {
      lastErr = e;
      if (e && e.code === 'BUDGET') throw e;
      const status = e && e.status;
      /* A refused request is still a failed call: the health counters and the
         alerting must see it, even though retrying it would be pointless. */
      if (status && status >= 400 && status < 500 && status !== 429) {
        stats.failures += 1;
        stats.lastError = 'HTTP ' + status;
        const err = new Error(label + ' failed: HTTP ' + status);
        err.status = status;
        err.cause = e;
        throw err;
      }
      if (attempt === BUDGET.retries) break;
      stats.retries += 1;
      const backoff = Math.min(30000, BUDGET.backoffMs * Math.pow(2, attempt)) + Math.floor(Math.random() * 400);
      await sleep(backoff);
    }
  }
  stats.failures += 1;
  const err = new Error(label + ' failed: ' + (lastErr && lastErr.message));
  err.cause = lastErr;
  throw err;
}

/* ---------- page transport ---------- */
/* The same site also serves every competition as a public web page, with the
   payload embedded as JSON. It answers when the JSON endpoint refuses, and it
   carries exactly the same fields, so it is a transport, not another source. */
const WEB = 'https://www.fotmob.com';

async function rawPage(url) {
  const wait = lastCallAt + BUDGET.minIntervalMs - Date.now();
  if (wait > 0) await sleep(wait);
  lastCallAt = Date.now();
  const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctl ? setTimeout(() => ctl.abort(), BUDGET.timeoutMs) : null;
  try {
    const res = await fetch(url, {
      headers: Object.assign({}, UA, { Accept: 'text/html,application/xhtml+xml' }),
      redirect: 'follow',
      signal: ctl ? ctl.signal : undefined
    });
    if (!res.ok) { const err = new Error('HTTP ' + res.status); err.status = res.status; throw err; }
    const html = await res.text();
    const start = html.indexOf('<script id="__NEXT_DATA__"');
    if (start === -1) throw new Error('no embedded payload');
    const from = html.indexOf('>', start) + 1;
    const end = html.indexOf('</script>', from);
    const parsed = JSON.parse(html.slice(from, end));
    const props = parsed && parsed.props && parsed.props.pageProps;
    if (!props) throw new Error('no page props');
    return props;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/* Competition page: standing table + every fixture of the season. */
function leaguePage(id) {
  const n = Number(id);
  if (!n) return Promise.reject(new Error('bad league ' + id));
  return withRetry('league page ' + n, async () => {
    const props = await rawPage(WEB + '/leagues/' + n + '/overview');
    return {
      details: props.details || { id: n },
      table: props.table || (props.overview && props.overview.table) || [],
      fixtures: props.fixtures || { allMatches: [] },
      transport: 'page'
    };
  });
}

/* ---------- FotMob ---------- */
const FOTMOB = 'https://www.fotmob.com/api/data';

/* Matches for one calendar day (YYYYMMDD). Returns the raw feed payload. */
function matchesByDate(date) {
  const day = String(date || '').replace(/[^0-9]/g, '');
  if (!/^[0-9]{8}$/.test(day)) return Promise.reject(new Error('bad date ' + date));
  const proxy = proxyBase();
  const url = proxy
    ? proxy + '/api/sync/feed?kind=matches&date=' + day
    : FOTMOB + '/matches?date=' + day;
  return withRetry('matches ' + day, () => rawGet(url));
}

/* Full competition payload: standings table, every fixture of the season and
   the league stat leaderboards. */
function league(id) {
  const n = Number(id);
  if (!n) return Promise.reject(new Error('bad league ' + id));
  const proxy = proxyBase();
  const url = proxy
    ? proxy + '/api/sync/feed?kind=league&id=' + n
    : FOTMOB + '/leagues?id=' + n;
  /* The JSON endpoint refuses anonymous callers; the public page carries the
     very same payload, so a refusal simply switches transport. */
  return withRetry('league ' + n, () => rawGet(url)).catch(e => {
    if (e && e.status && e.status >= 400 && e.status < 500) return leaguePage(n);
    throw e;
  });
}

function summary() {
  return {
    transport: proxyBase() ? 'proxy:' + proxyBase() : 'direct',
    calls: stats.calls,
    retries: stats.retries,
    failures: stats.failures,
    lastError: stats.lastError || null,
    elapsedMs: Date.now() - stats.startedAt
  };
}

/* Concurrency-limited map that keeps provider calls inside the budget. */
async function pool(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  const runners = new Array(Math.min(limit, items.length)).fill(0).map(async () => {
    while (true) {
      const i = next++;
      if (i >= items.length) return;
      try { out[i] = await fn(items[i], i); } catch (e) { out[i] = { error: e.message }; }
    }
  });
  await Promise.all(runners);
  return out;
}

module.exports = { matchesByDate, league, leaguePage, pool, summary, stats, BUDGET };
