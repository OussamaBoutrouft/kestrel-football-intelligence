/* ==========================================================================
   KESTREL — Multi-source football feed
   --------------------------------------------------------------------------
   Kestrel reads public competition data from several independent providers so
   a single blocked or rate-limited source never blanks the product:

     fotmob     — primary matchday feed (dates, live scores, competitions)
     sofascore  — secondary live feed used by the watchlist and cross-checks
     openfootball — public domain season archives (results + fixtures)

   Every provider keeps its own identity: normalised matches carry the
   provider tag in `src` so the UI can label where a match came from. Nothing
   here fakes data: when a provider is unreachable its entry is simply marked
   offline and the other providers keep serving.
   ========================================================================== */
'use strict';

const UA = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Accept': 'application/json, text/plain, */*',
  'Accept-Language': 'en-GB,en;q=0.9'
};

function fetchJson(url, extra, timeoutMs) {
  const ctrl = new AbortController();
  const timer = setTimeout(function () { ctrl.abort(); }, timeoutMs || 12000);
  return fetch(url, { headers: Object.assign({}, UA, extra || {}), signal: ctrl.signal, redirect: 'follow' })
    .then(function (r) {
      return r.text().then(function (t) {
        clearTimeout(timer);
        if (!r.ok) { const e = new Error('http ' + r.status); e.status = r.status; throw e; }
        if (!t) { const e = new Error('empty body'); e.status = r.status; throw e; }
        return JSON.parse(t);
      });
    })
    .catch(function (e) { clearTimeout(timer); throw e; });
}

function slugify(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

/* ---------- SofaScore ----------
   Public endpoints. The `.com` host is authoritative for live matches;
   `.app` mirrors some routes with an empty body, so both are attempted. */
const SOFASCORE = {
  hosts: ['https://api.sofascore.com/api/v1', 'https://api.sofascore.app/api/v1'],
  headers: { Origin: 'https://www.sofascore.com', Referer: 'https://www.sofascore.com/' }
};

async function sofaGet(path) {
  let lastErr = null;
  for (const host of SOFASCORE.hosts) {
    try {
      const j = await fetchJson(host + path, SOFASCORE.headers, 12000);
      if (j && typeof j === 'object' && Object.keys(j).length) return j;
      lastErr = new Error('empty payload');
    } catch (e) { lastErr = e; }
  }
  throw lastErr || new Error('sofascore unavailable');
}

function sofaStatus(isLive, code, type) {
  if (isLive || type === 'inprogress') return 'live';
  if (type === 'finished') return 'finished';
  if (type === 'canceled' || type === 'postponed' || type === 'abandoned' || type === 'interrupted') return 'finished';
  return 'upcoming';
}

function sofaEvent(e) {
  const hs = (e.homeScore && (e.homeScore.current !== undefined ? e.homeScore.current : e.homeScore.display)) ?? null;
  const as = (e.awayScore && (e.awayScore.current !== undefined ? e.awayScore.current : e.awayScore.display)) ?? null;
  const status = (e.status && e.status.type) || '';
  const ut = (e.tournament && e.tournament.uniqueTournament) || null;
  const cat = (e.tournament && e.tournament.category) || (ut && ut.category) || {};
  const start = e.startTimestamp ? new Date(e.startTimestamp * 1000).toISOString() : null;
  return {
    src: 'sofascore',
    id: 'ss:' + e.id,
    raw: e.id,
    l: ut ? 'ss:' + ut.id : (cat.id ? 'ss:' + cat.id : null),
    ln: (e.tournament && e.tournament.name) || (ut && ut.name) || '',
    lslug: ut ? ut.slug : null,
    lcc: cat.alpha2 || cat.name || '',
    r: (e.roundInfo && e.roundInfo.round) ? String(e.roundInfo.round) : '',
    ts: start,
    h: e.homeTeam ? { id: 'ss:' + e.homeTeam.id, name: e.homeTeam.name, short: e.homeTeam.shortName || e.homeTeam.name } : null,
    a: e.awayTeam ? { id: 'ss:' + e.awayTeam.id, name: e.awayTeam.name, short: e.awayTeam.shortName || e.awayTeam.name } : null,
    hg: hs,
    ag: as,
    state: sofaStatus(e.isLive || (e.status && e.status.code && e.status.code !== 0 && status === 'live'), e.status && e.status.code, status),
    minute: (e.time && e.time.currentPeriodStartTimestamp && e.time.playtime) ? null : (e.time && e.time.playtime) || null,
    status: status,
    detail: (e.status && e.status.description) || '',
    winner: e.winnerCode || null
  };
}

async function sofascoreLive() {
  const j = await sofaGet('/sport/football/events/live');
  const list = (j.events || []).map(sofaEvent);
  return {
    provider: 'sofascore',
    ok: true,
    fetchedAt: Date.now(),
    matches: list.filter(function (m) { return m.h && m.a; })
  };
}

async function sofascoreScheduled(dateStr) {
  const j = await sofaGet('/sport/football/scheduled-events/' + dateStr);
  const list = (j.events || []).map(sofaEvent);
  return { provider: 'sofascore', ok: true, fetchedAt: Date.now(), matches: list.filter(function (m) { return m.h && m.a; }) };
}

async function sofascoreTournamentCalendar(tournamentId) {
  const j = await sofaGet('/unique-tournament/' + tournamentId + '/seasons');
  return { provider: 'sofascore', ok: true, seasons: (j.seasons || []).slice(0, 4) };
}

/* Normalises a competitions catalogue coming from SofaScore's public list of
   tournaments used by the watchlist screen. */
function sofaTournament(t) {
  const cat = (t.category) || {};
  return {
    src: 'sofascore',
    id: 'ss:' + t.id,
    raw: t.id,
    name: t.name,
    slug: t.slug,
    cc: cat.alpha2 || cat.slug || '',
    country: cat.name || '',
    priority: t.priority || 0,
    logo: t.id ? 'https://img.sofascore.com/api/v1/unique-tournament/' + t.id + '/image' : ''
  };
}

module.exports = {
  UA, fetchJson, slugify,
  sofascoreLive, sofascoreScheduled, sofascoreTournamentCalendar, sofaTournament, sofaGet, sofaEvent
};
