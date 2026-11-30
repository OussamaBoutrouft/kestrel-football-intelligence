/* ==========================================================================
   KESTREL — local server + player photo cache
   node server.js  →  http://localhost:8086
   ========================================================================== */
'use strict';
const http = require('http');
const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');

const ROOT = __dirname;
const PORT = Number(process.env.PORT || 8086);
const PLAYER_DIR = path.join(ROOT, 'assets', 'img', 'players');
const FOTMOB = 'https://images.fotmob.com/image_resources/playerimages/';
const PRIVATE_DIR = path.join(ROOT, '.kestrel-data');
const SUBS_FILE = path.join(PRIVATE_DIR, 'subscriptions.json');
const WAIT_FILE = path.join(PRIVATE_DIR, 'waitlist.json');
const LIVE_TTL = 15000;
fs.mkdirSync(PRIVATE_DIR, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8'
};

fs.mkdirSync(PLAYER_DIR, { recursive: true });

/* ---------- tiny fetch queue ---------- */
let active = 0;
const queue = [];
function slot() {
  return new Promise((resolve) => {
    const run = () => { active++; resolve(() => { active--; const n = queue.shift(); if (n) n(); }); };
    if (active < 6) run(); else queue.push(run);
  });
}

function initials(name) {
  return String(name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
}
function fallbackSvg(id) {
  const hue = (Number(id) * 37) % 360;
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">' +
    '<rect width="100" height="100" fill="hsl(' + hue + ',26%,22%)"/>' +
    '<circle cx="50" cy="37" r="16" fill="rgba(255,255,255,.2)"/>' +
    '<path d="M20 92c4-17 15-26 30-26s26 9 30 26z" fill="rgba(255,255,255,.2)"/></svg>';
}

async function fetchPhoto(id) {
  const headers = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
    'Referer': 'https://www.fotmob.com/',
    'Accept': 'image/avif,image/webp,image/png,image/*,*/*;q=0.8'
  };
  let res = await fetch(FOTMOB + id + '_large.png', { headers });
  if (!res.ok || !/image/.test(res.headers.get('content-type') || '')) res = await fetch(FOTMOB + id + '.png', { headers });
  if (!res.ok) throw new Error('upstream ' + res.status);
  const type = res.headers.get('content-type') || '';
  if (!/image/.test(type)) throw new Error('not an image');
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 200) throw new Error('empty');
  await fsp.writeFile(path.join(PLAYER_DIR, id + '.png'), buf);
  return buf;
}


/* ---------- tiny JSON store, cookies and subscription state ---------- */
function loadJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return fallback; }
}
function saveJson(file, value) {
  try { fs.writeFileSync(file, JSON.stringify(value, null, 2)); } catch (e) {}
}
let subs = loadJson(SUBS_FILE, { users: {} });
if (!subs || !subs.users) subs = { users: {} };
let waitlist = loadJson(WAIT_FILE, []);
if (!Array.isArray(waitlist)) waitlist = [];

const PLANS = {
  'pro-monthly': { id: 'pro-monthly', name: 'Pro', amount: 19, currency: 'EUR', interval: 'month', days: 30, label: 'Pro monthly' },
  'pro-yearly': { id: 'pro-yearly', name: 'Pro', amount: 180, currency: 'EUR', interval: 'year', days: 365, label: 'Pro annual' },
  'club-monthly': { id: 'club-monthly', name: 'Club', amount: 49, currency: 'EUR', interval: 'month', days: 30, label: 'Club monthly' }
};
const PLAN_LIST = Object.keys(PLANS).map(k => PLANS[k]);

/* ---------- data freshness: version manifest + scheduled refresh ---------- */
const DATA_DIR = path.join(ROOT, 'assets', 'js', 'data');
const VERSION_FILE = path.join(DATA_DIR, 'version.json');
const REFRESH_STATE = path.join(PRIVATE_DIR, 'refresh.json');
const REFRESH_LOG = path.join(PRIVATE_DIR, 'refresh.log');
const REFRESH_LOCK = path.join(PRIVATE_DIR, 'refresh.lock');
const AUTO_REFRESH = process.env.KESTREL_AUTO_REFRESH !== '0';
const REFRESH_HOURS = Math.max(1, Number(process.env.KESTREL_REFRESH_HOURS || 24) || 24);
let refreshProc = null;

function readDataVersion() {
  try { return JSON.parse(fs.readFileSync(VERSION_FILE, 'utf8')); } catch (e) { return null; }
}
function dataAgeHours() {
  try { return (Date.now() - fs.statSync(path.join(DATA_DIR, 'meta.js')).mtimeMs) / 3600e3; } catch (e) { return Infinity; }
}
function refreshStatus() {
  let last = null;
  try { last = JSON.parse(fs.readFileSync(REFRESH_STATE, 'utf8')); } catch (e) {}
  return {
    enabled: AUTO_REFRESH,
    hours: REFRESH_HOURS,
    active: !!refreshProc,
    dataAgeHours: Math.round(dataAgeHours() * 10) / 10,
    version: readDataVersion(),
    last
  };
}
function startDataRefresh(trigger) {
  if (!AUTO_REFRESH || refreshProc) return false;
  try {
    const lockAge = Date.now() - fs.statSync(REFRESH_LOCK).mtimeMs;
    if (lockAge < 3 * 3600e3) return false;
  } catch (e) {}
  try {
    const log = fs.openSync(REFRESH_LOG, 'a');
    fs.writeSync(log, '\n\n[' + new Date().toISOString() + '] refresh started (' + trigger + ')\n');
    const child = spawn(process.execPath, [path.join(ROOT, 'tools', 'scrape.js')], {
      cwd: ROOT,
      env: Object.assign({}, process.env, { KESTREL_CACHE_TTL_HOURS: process.env.KESTREL_REFRESH_CACHE_HOURS || '6' }),
      stdio: ['ignore', log, log],
      windowsHide: true
    });
    refreshProc = child;
    try { fs.writeFileSync(REFRESH_LOCK, String(child.pid)); } catch (e) {}
    const state = { startedAt: new Date().toISOString(), trigger, ok: null, code: null, finishedAt: null, version: null };
    saveJson(REFRESH_STATE, state);
    let settled = false;
    const finish = (code, signal, error) => {
      if (settled) return;
      settled = true;
      refreshProc = null;
      try { fs.closeSync(log); } catch (e) {}
      try { fs.unlinkSync(REFRESH_LOCK); } catch (e) {}
      const v = readDataVersion();
      saveJson(REFRESH_STATE, {
        startedAt: state.startedAt, trigger, ok: !error && code === 0, code,
        signal: signal || null, finishedAt: new Date().toISOString(),
        version: v ? v.version : null, error: error ? String(error.message || error) : null
      });
      try {
        fs.appendFileSync(REFRESH_LOG, '[' + new Date().toISOString() + '] refresh ' + (!error && code === 0 ? 'complete' : 'failed') + '\n');
      } catch (e) {}
    };
    child.on('exit', (code, signal) => finish(code, signal));
    child.on('error', (error) => finish(null, null, error));
    return true;
  } catch (e) {
    refreshProc = null;
    try { fs.unlinkSync(REFRESH_LOCK); } catch (err) {}
    try { fs.appendFileSync(REFRESH_LOG, '[' + new Date().toISOString() + '] could not start refresh: ' + e.message + '\n'); } catch (err) {}
    return false;
  }
}
function maybeRefresh() {
  if (!AUTO_REFRESH || refreshProc) return;
  if (dataAgeHours() < REFRESH_HOURS) return;
  startDataRefresh('scheduled');
}
setTimeout(maybeRefresh, 25000).unref();
setInterval(maybeRefresh, 3600e3).unref();

function parseCookies(req) {
  const out = {};
  String(req.headers.cookie || '').split(';').forEach(part => {
    const i = part.indexOf('=');
    if (i > -1) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  });
  return out;
}
function setCookie(res, name, value, maxAge) {
  res.setHeader('Set-Cookie', name + '=' + encodeURIComponent(value) + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' + maxAge);
}
function ensureUser(req, res) {
  const jar = parseCookies(req);
  let user = jar.kestrel_uid ? subs.users[jar.kestrel_uid] : null;
  if (!user) {
    const id = crypto.randomUUID();
    const now = Date.now();
    user = {
      id, createdAt: now, name: '', email: '',
      subscription: { status: 'trialing', plan: 'trial', startedAt: now, endsAt: now + 7 * 86400000 }
    };
    subs.users[id] = user;
    saveJson(SUBS_FILE, subs);
    setCookie(res, 'kestrel_uid', id, 31536000);
  }
  return user;
}
function subView(user) {
  const s = user.subscription || {};
  const now = Date.now();
  const end = Number(s.status === 'active' ? (s.renewsAt || s.endsAt || 0) : (s.endsAt || 0));
  const active = s.status === 'active' && end > now;
  const trial = s.status === 'trialing' && end > now;
  return {
    status: active ? 'active' : trial ? 'trialing' : 'expired',
    plan: s.plan || 'trial', active, trial, expired: !active && !trial,
    daysLeft: Math.max(0, Math.ceil((end - now) / 86400000)),
    startedAt: s.startedAt || null, endsAt: end || null,
    cancelAtPeriodEnd: !!s.cancelAtPeriodEnd
  };
}
function mePayload(user) {
  return { ok: true, billing: process.env.STRIPE_SECRET_KEY ? 'stripe' : 'test', user: { id: user.id, name: user.name, email: user.email }, subscription: subView(user), plans: PLAN_LIST };
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => {
      body += chunk;
      if (body.length > 1000000) { reject(new Error('payload too large')); req.destroy(); }
    });
    req.on('end', () => { try { resolve(body ? JSON.parse(body) : {}); } catch (e) { reject(e); } });
    req.on('error', reject);
  });
}
function sendJson(res, code, value) {
  send(res, code, JSON.stringify(value), { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
}

/* ---------- live matches: FotMob public match feed ---------- */
const liveCache = new Map();
const livePending = new Map();
function localDate() {
  const d = new Date();
  return String(d.getFullYear()) + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0');
}
function cleanMinute(st) {
  if (!st) return '';
  if (st.finished) return (st.reason && st.reason.short) || 'FT';
  if (st.liveTime && st.liveTime.shortKey === 'halftime_short') return 'HT';
  const raw = String((st.liveTime && st.liveTime.short) || '').replace(/[^0-9+]/g, '');
  return raw ? raw + "'" : 'LIVE';
}
function teamLogo(id) {
  return id ? 'https://images.fotmob.com/image_resources/logo/teamlogo/' + id + '.png' : '';
}
function parseLive(j) {
  const leagues = [];
  const matches = [];
  for (const l of (j.leagues || [])) {
    const bucket = [];
    for (const m of (l.matches || [])) {
      const st = m.status || {};
      if (st.cancelled || st.awarded) continue;
      const state = st.finished ? 'ft' : (st.started ? 'live' : 'sched');
      const item = {
        id: m.id, l: l.primaryId || l.id, ln: l.name, cc: l.ccode || '',
        h: { id: Number(m.home && m.home.id) || 0, name: (m.home && m.home.name) || 'Home', score: m.home && m.home.score != null ? m.home.score : null, logo: teamLogo(m.home && m.home.id) },
        a: { id: Number(m.away && m.away.id) || 0, name: (m.away && m.away.name) || 'Away', score: m.away && m.away.score != null ? m.away.score : null, logo: teamLogo(m.away && m.away.id) },
        state, minute: state === 'sched' ? '' : cleanMinute(st),
        started: !!st.started, finished: !!st.finished,
        scoreStr: st.scoreStr || '',
        ts: st.utcTime || (m.timeTS ? new Date(m.timeTS).toISOString() : null),
        time: m.time || '',
        statusId: m.statusId
      };
      bucket.push(item);
      matches.push(item);
    }
    if (bucket.length) leagues.push({
      id: l.primaryId || l.id, name: l.name, cc: l.ccode || '',
      logo: 'https://images.fotmob.com/image_resources/logo/leaguelogo/' + (l.primaryId || l.id) + '.png',
      matches: bucket
    });
  }
  matches.sort((a, b) => (a.state === 'live' ? -1 : b.state === 'live' ? 1 : String(a.ts).localeCompare(String(b.ts))));
  return {
    ok: true, source: 'FotMob', date: null, updatedAt: new Date().toISOString(),
    counts: {
      matches: matches.length,
      live: matches.filter(m => m.state === 'live').length,
      finished: matches.filter(m => m.state === 'ft').length,
      scheduled: matches.filter(m => m.state === 'sched').length
    },
    leagues, matches
  };
}
async function getLive(date) {
  const hit = liveCache.get(date);
  if (hit && Date.now() - hit.at < LIVE_TTL) return hit.data;
  if (livePending.has(date)) return livePending.get(date);
  const p = (async () => {
    const r = await fetch('https://www.fotmob.com/api/data/matches?date=' + date, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
        'Referer': 'https://www.fotmob.com/', 'Accept': 'application/json'
      }
    });
    if (!r.ok) throw new Error('FotMob HTTP ' + r.status);
    const data = parseLive(await r.json());
    data.date = date;
    liveCache.set(date, { at: Date.now(), data });
    return data;
  })();
  livePending.set(date, p);
  try {
    return await p;
  } catch (e) {
    if (hit) return Object.assign({}, hit.data, { stale: true });
    throw e;
  } finally {
    livePending.delete(date);
  }
}
async function liveRoute(req, res, url) {
  const date = String(url.searchParams.get('date') || '').replace(/[^0-9]/g, '') || localDate();
  if (!/^[0-9]{8}$/.test(date)) return sendJson(res, 400, { ok: false, error: 'Invalid date' });
  try {
    const data = await getLive(date);
    sendJson(res, 200, data);
  } catch (e) {
    sendJson(res, 502, { ok: false, error: 'Live feed unavailable', detail: e.message });
  }
}

function send(res, code, body, headers) {
  res.writeHead(code, Object.assign({ 'X-Content-Type-Options': 'nosniff' }, headers || {}));
  res.end(body);
}

async function imageType(file) {
  try {
    const fh = await fsp.open(file, 'r');
    const buf = Buffer.alloc(12);
    await fh.read(buf, 0, 12, 0);
    await fh.close();
    if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
    if (buf.slice(0, 4).toString() === 'RIFF' && buf.slice(8, 12).toString() === 'WEBP') return 'image/webp';
    if (buf.slice(0, 3).toString() === 'GIF') return 'image/gif';
    if (buf.slice(0, 4).toString() === '<svg' || buf.slice(0, 5).toString() === '<?xml') return 'image/svg+xml';
  } catch (e) {}
  return null;
}

async function servePlayer(req, res, id) {
  const file = path.join(PLAYER_DIR, id + '.png');
  try {
    const buf = await fsp.readFile(file);
    return send(res, 200, buf, { 'Content-Type': (await imageType(file)) || 'image/png', 'Cache-Control': 'public, max-age=31536000, immutable' });
  } catch (e) {}
  let release = await slot();
  try {
    const buf = await fetchPhoto(id);
    send(res, 200, buf, { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=31536000, immutable' });
  } catch (e) {
    send(res, 200, fallbackSvg(id), { 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': 'public, max-age=86400' });
  } finally {
    release();
  }
}

async function serveStatic(req, res, pathname) {
  let rel = decodeURIComponent(pathname.split('?')[0]);
  if (rel === '/' || rel === '') rel = '/index.html';
  if (/^\/(?:\.kestrel-data|server\.js|package(?:-lock)?\.json|tools(?:\/|$))/i.test(rel)) return send(res, 404, 'Not found', { 'Content-Type': 'text/plain' });
  const file = path.join(ROOT, path.normalize(rel).replace(/^(\.\.[\/\\])+/, ''));
  if (!file.startsWith(ROOT)) return send(res, 403, 'Forbidden');
  let stat;
  try { stat = await fsp.stat(file); } catch (e) { return send(res, 404, 'Not found', { 'Content-Type': 'text/plain' }); }
  if (stat.isDirectory()) return serveStatic(req, res, path.join(rel, 'index.html'));
  const ext = path.extname(file).toLowerCase();
  const isAsset = /\.(png|jpg|jpeg|webp|svg|woff2|ico)$/.test(ext);
  const isChunk = /^\/assets\/js\/data\/chunk_[^/]+\.js$/.test(rel);
  const versioned = /[?&]v=/.test(req.url || '');
  const headers = {
    'Content-Type': (ext === '.png' ? await imageType(file) : null) || MIME[ext] || 'application/octet-stream',
    'Cache-Control': isChunk && versioned ? 'public, max-age=31536000, immutable' : isAsset ? 'public, max-age=86400' : 'no-cache'
  };
  const stream = fs.createReadStream(file);
  res.writeHead(200, headers);
  stream.pipe(res);
  stream.on('error', () => { try { res.destroy(); } catch (e) {} });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const m = url.pathname.match(/^\/img\/player\/(\d+)\.png$/);
  if (m) return servePlayer(req, res, m[1]);

  if (url.pathname === '/api/health') return sendJson(res, 200, { ok: true, app: 'kestrel', port: PORT, live: true, billing: process.env.STRIPE_SECRET_KEY ? 'stripe' : 'test', autoRefresh: AUTO_REFRESH });
  if (url.pathname === '/api/data-version') {
    const v = readDataVersion();
    return sendJson(res, 200, { ok: true, version: v ? v.version : null, generated: v ? v.generated : null, leagues: v ? v.leagues : null, players: v ? v.players : null });
  }
  if (url.pathname === '/api/refresh/status') return sendJson(res, 200, Object.assign({ ok: true }, refreshStatus()));
  if (url.pathname === '/api/live') return liveRoute(req, res, url);
  if (url.pathname === '/api/me') {
    const user = ensureUser(req, res);
    return sendJson(res, 200, mePayload(user));
  }
  if (url.pathname === '/api/subscribe' && req.method === 'POST') {
    try {
      const user = ensureUser(req, res);
      const body = await readBody(req);
      const plan = PLANS[body.plan];
      if (!plan) return sendJson(res, 400, { ok: false, error: 'Unknown plan' });
      if (process.env.STRIPE_SECRET_KEY) {
        const priceKey = { 'pro-monthly': 'STRIPE_PRICE_PRO_MONTHLY', 'pro-yearly': 'STRIPE_PRICE_PRO_YEARLY', 'club-monthly': 'STRIPE_PRICE_CLUB_MONTHLY' }[plan.id];
        const price = process.env[priceKey];
        if (!price) return sendJson(res, 503, { ok: false, error: 'Stripe price not configured' });
        const form = new URLSearchParams();
        form.set('mode', 'subscription');
        form.set('line_items[0][price]', price);
        form.set('line_items[0][quantity]', '1');
        form.set('client_reference_id', user.id);
        form.set('metadata[plan]', plan.id);
        const base = process.env.PUBLIC_URL || ('http://localhost:' + PORT);
        form.set('success_url', base + '/?billing=success&session_id={CHECKOUT_SESSION_ID}#/pricing');
        form.set('cancel_url', base + '/?billing=cancel#/pricing');
        if (body.email) form.set('customer_email', String(body.email).slice(0, 180));
        const sr = await fetch('https://api.stripe.com/v1/checkout/sessions', {
          method: 'POST',
          headers: { 'Authorization': 'Bearer ' + process.env.STRIPE_SECRET_KEY, 'Content-Type': 'application/x-www-form-urlencoded' },
          body: form.toString()
        });
        const sj = await sr.json();
        if (!sr.ok) return sendJson(res, 502, { ok: false, error: (sj.error && sj.error.message) || 'Stripe error' });
        return sendJson(res, 200, { ok: true, url: sj.url, stripe: true });
      }
      return sendJson(res, 200, { ok: true, demo: true, plan, message: 'Test mode — no charge. Connect Stripe keys for live billing.' });
    } catch (e) {
      return sendJson(res, 400, { ok: false, error: 'Bad request' });
    }
  }
  if (url.pathname === '/api/stripe/confirm' && req.method === 'POST') {
    if (!process.env.STRIPE_SECRET_KEY) return sendJson(res, 400, { ok: false, error: 'Stripe is not configured' });
    try {
      const user = ensureUser(req, res);
      const body = await readBody(req);
      const sessionId = String(body.sessionId || '');
      if (!/^cs_[A-Za-z0-9_]+$/.test(sessionId)) return sendJson(res, 400, { ok: false, error: 'Invalid session' });
      const sr = await fetch('https://api.stripe.com/v1/checkout/sessions/' + encodeURIComponent(sessionId), {
        headers: { 'Authorization': 'Bearer ' + process.env.STRIPE_SECRET_KEY }
      });
      const sj = await sr.json();
      if (!sr.ok) return sendJson(res, 502, { ok: false, error: (sj.error && sj.error.message) || 'Stripe error' });
      if (sj.payment_status !== 'paid' || sj.status !== 'complete') return sendJson(res, 402, { ok: false, error: 'Payment is not complete yet' });
      if (sj.client_reference_id && sj.client_reference_id !== user.id) return sendJson(res, 403, { ok: false, error: 'This checkout belongs to another session' });
      const plan = PLANS[(sj.metadata && sj.metadata.plan) || 'pro-monthly'];
      if (!plan) return sendJson(res, 400, { ok: false, error: 'Unknown plan' });
      if (user.subscription && user.subscription.stripeSession === sessionId && user.subscription.status === 'active') return sendJson(res, 200, mePayload(user));
      const now = Date.now();
      user.subscription = {
        status: 'active', plan: plan.id, startedAt: now,
        renewsAt: now + plan.days * 86400000,
        stripeSession: sessionId,
        stripeCustomer: sj.customer || null,
        stripeSubscription: sj.subscription || null
      };
      if (sj.customer_details && sj.customer_details.email) user.email = String(sj.customer_details.email).slice(0, 180);
      saveJson(SUBS_FILE, subs);
      return sendJson(res, 200, Object.assign(mePayload(user), { activated: true }));
    } catch (e) {
      return sendJson(res, 400, { ok: false, error: 'Could not verify checkout' });
    }
  }
  if (url.pathname === '/api/activate' && req.method === 'POST') {
    try {
      if (process.env.STRIPE_SECRET_KEY && !process.env.DEMO_PAYMENTS) return sendJson(res, 403, { ok: false, error: 'Use Stripe Checkout' });
      const user = ensureUser(req, res);
      const body = await readBody(req);
      const plan = PLANS[body.plan];
      if (!plan) return sendJson(res, 400, { ok: false, error: 'Unknown plan' });
      const now = Date.now();
      user.subscription = { status: 'active', plan: plan.id, startedAt: now, renewsAt: now + plan.days * 86400000, demo: true };
      if (body.email && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(body.email))) user.email = String(body.email).slice(0, 180);
      if (body.name) user.name = String(body.name).slice(0, 80);
      saveJson(SUBS_FILE, subs);
      return sendJson(res, 200, Object.assign(mePayload(user), { activated: true }));
    } catch (e) {
      return sendJson(res, 400, { ok: false, error: 'Bad request' });
    }
  }
  if (url.pathname === '/api/cancel' && req.method === 'POST') {
    const user = ensureUser(req, res);
    const s = user.subscription || {};
    if (s.status === 'active') {
      if (process.env.STRIPE_SECRET_KEY && s.stripeSubscription) {
        try {
          const form = new URLSearchParams();
          form.set('cancel_at_period_end', 'true');
          const sr = await fetch('https://api.stripe.com/v1/subscriptions/' + encodeURIComponent(s.stripeSubscription), {
            method: 'POST',
            headers: { 'Authorization': 'Bearer ' + process.env.STRIPE_SECRET_KEY, 'Content-Type': 'application/x-www-form-urlencoded' },
            body: form.toString()
          });
          const sj = await sr.json();
          if (!sr.ok) return sendJson(res, 502, { ok: false, error: (sj.error && sj.error.message) || 'Stripe could not cancel this subscription' });
        } catch (e) { return sendJson(res, 502, { ok: false, error: 'Stripe could not cancel this subscription' }); }
      }
      s.cancelAtPeriodEnd = true;
    }
    else if (s.status === 'trialing') { s.status = 'cancelled'; s.endsAt = Date.now(); }
    user.subscription = s;
    saveJson(SUBS_FILE, subs);
    return sendJson(res, 200, mePayload(user));
  }
  if (url.pathname === '/api/waitlist' && req.method === 'POST') {
    try {
      const body = await readBody(req);
      const email = String(body.email || '').trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return sendJson(res, 400, { ok: false, error: 'Enter a valid email' });
      const platform = body.platform === 'android' ? 'android' : 'ios';
      if (!waitlist.some(w => w.email === email)) {
        waitlist.push({ email, platform, at: new Date().toISOString() });
        saveJson(WAIT_FILE, waitlist);
      }
      return sendJson(res, 200, { ok: true, position: waitlist.filter(w => w.platform === platform).length, platform });
    } catch (e) {
      return sendJson(res, 400, { ok: false, error: 'Bad request' });
    }
  }

  try {
    await serveStatic(req, res, url.pathname);
  } catch (e) {
    send(res, 500, 'Server error');
  }
});

server.listen(PORT, () => {
  console.log('');
  console.log('  KESTREL — Football Intelligence');
  console.log('  ───────────────────────────────');
  console.log('  Local:    http://localhost:' + PORT);
  console.log('  Photos:   cached in assets/img/players');
  console.log('');
});
