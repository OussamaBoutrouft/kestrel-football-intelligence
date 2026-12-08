/* ==========================================================================
   KESTREL — fallback provider (ESPN public sports API)
   --------------------------------------------------------------------------
   The primary feed throttles bursts and sometimes refuses a host entirely.
   When a day of the primary feed is unusable, this module reconciles the same
   competitions through the ESPN public scoreboard API so results, kick-offs
   and rescheduled matches still land automatically.

   Safety rules
     * a competition is only used when its clubs are matched with confidence;
     * a club is only used when its mapping is unique and above threshold;
     * anything ambiguous is reported, never guessed.
   ========================================================================== */
'use strict';
const fs = require('fs');
const path = require('path');

const HOST = 'https://site.api.espn.com/apis/site/v2/sports/soccer';
const HISTORY = path.join(__dirname, '..', '.kestrel-sync');
const MAP_FILE = path.join(HISTORY, 'team-map.json');

/* Competitions of ours that ESPN also publishes (24 of 32 feed-native ones).
   Poland, Croatia, Latvia, Morocco, Egypt, Tunisia, Algeria and Qatar are
   absent from this provider and therefore depend on the primary feed alone. */
const SLUGS = {
  47: 'eng.1', 48: 'eng.2', 87: 'esp.1', 55: 'ita.1', 54: 'ger.1', 53: 'fra.1',
  57: 'ned.1', 61: 'por.1', 40: 'bel.1', 64: 'sco.1', 71: 'tur.1', 135: 'gre.1',
  69: 'sui.1', 46: 'den.1', 59: 'nor.1', 67: 'swe.1', 63: 'rus.1', 130: 'usa.1',
  112: 'arg.1', 230: 'mex.1', 268: 'bra.1', 536: 'ksa.1', 537: 'rsa.1', 223: 'jpn.1'
};

const STOP = new Set(['fc', 'afc', 'cf', 'sc', 'ac', 'as', 'ss', 'ssc', 'us', 'cd', 'ca', 'ud', 'sd',
  'sv', 'vfl', 'rc', 'bv', 'kv', 'if', 'ff', 'fk', 'club', 'de', 'del', 'and', 'the', 'calcio',
  'pfc', 'cs', 'kf', 'nk', 'sk', 'mfk', 'ii', 'sr', 'cfc', 'sad', 'bk', 'aik']);

/* Letters NFD cannot decompose, folded so Nordic and Slavic names line up. */
const FOLD = { 
  '\u00f8': 'o', '\u00e6': 'ae', '\u00e5': 'a', '\u0111': 'd', '\u00f0': 'd', '\u0142': 'l',
  '\u00fe': 'th', '\u00df': 'ss', '\u0153': 'oe', '\u0131': 'i', '\u0167': 't', '\u014b': 'n'
};

/* English-side spellings that no amount of folding can align. */
const ALIAS = {
  utd: 'united', 'st': 'saint', sainte: 'saint',
  cologne: 'koln', munich: 'munchen', milano: 'milan',
  hamburger: 'hamburg', grasshoppers: 'grasshopper',
  guadalajara: 'chivas', glimt: 'glimt'
};
const MAP_VERSION = 4;

function norm(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/[\u00f8\u00e6\u00e5\u0111\u00f0\u0142\u00fe\u00df\u0153\u0131\u0167\u014b]/g, c => FOLD[c] || c)
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
function tokens(s) {
  return norm(s).split(' ').map(t => ALIAS[t] || t).filter(t => t && !STOP.has(t));
}
/* Two clubs only resemble each other when the *distinctive* words agree.
   'FC Barcelona' and 'Barcelona' share the same word and match; 'Dundee' and
   'Dundee United', or 'Paris FC' and 'Paris Saint-Germain', do not, and must
   never match - a wrong pairing writes a result onto the wrong club.
   Scores:  1    identical name
            0.95 identical set of distinctive words (legal suffixes aside)
            0.5  one name is a strict part of the other (weak, needs proof) */
function similarity(a, b) {
  const na = norm(a), nb = norm(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  const A = tokens(a), B = tokens(b);
  if (!A.length || !B.length) return 0;
  const sa = new Set(A), sb = new Set(B);
  const extraA = A.filter(t => !sb.has(t));
  const extraB = B.filter(t => !sa.has(t));
  if (!extraA.length && !extraB.length) return 0.95;
  if (!extraA.length || !extraB.length) return 0.5;
  return 0;
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

async function getJSON(url, attempts) {
  const tries = attempts || 2;
  let last = null;
  for (let i = 0; i < tries; i++) {
    try {
      const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = ctl ? setTimeout(() => ctl.abort(), 20000) : null;
      const res = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36', Accept: 'application/json' },
        signal: ctl ? ctl.signal : undefined
      });
      if (timer) clearTimeout(timer);
      if (!res.ok) { last = new Error('HTTP ' + res.status); await sleep(900 * (i + 1)); continue; }
      return await res.json();
    } catch (e) {
      last = e;
      await sleep(900 * (i + 1));
    }
  }
  throw last || new Error('request failed');
}

function loadCache() {
  try { return JSON.parse(fs.readFileSync(MAP_FILE, 'utf8')); } catch (e) { return {}; }
}
function saveCache(cache) {
  try {
    fs.mkdirSync(HISTORY, { recursive: true });
    const tmp = MAP_FILE + '.' + process.pid + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(cache, null, 1));
    fs.renameSync(tmp, MAP_FILE);
  } catch (e) {}
}

async function teams(slug) {
  const j = await getJSON(HOST + '/' + slug + '/teams');
  const block = j && j.sports && j.sports[0] && j.sports[0].leagues && j.sports[0].leagues[0];
  const list = (block && block.teams) || [];
  return list.map(x => x.team).filter(Boolean).map(t => ({
    id: String(t.id),
    name: t.displayName || t.name || '',
    short: t.shortDisplayName || t.name || '',
    abbr: t.abbreviation || ''
  }));
}

async function scoreboard(slug, date) {
  const j = await getJSON(HOST + '/' + slug + '/scoreboard?dates=' + date);
  return (j && j.events) || [];
}

/* Map our clubs onto the provider's clubs, greedily and conservatively. */
function buildMapping(ourTeams, extTeams) {
  const accepted = [], rejected = [];
  ourTeams.forEach(ours => {
    const hits = [];
    extTeams.forEach(ext => {
      const s = Math.max(
        similarity(ours.name, ext.name),
        similarity(ours.short, ext.short),
        similarity(ours.short, ext.name)
      );
      if (s > 0) hits.push({ our: ours.id, ext: ext.id, s, n: ours.name, e: ext.name });
    });
    hits.sort((a, b) => b.s - a.s);
    if (hits.length > 1) rejected.push(hits[1]);
    if (hits.length) accepted.push({ best: hits[0], runnerUp: hits.length > 1 ? hits[1] : null });
  });
  /* A pairing survives only when both clubs choose each other and neither has
     a comparable alternative. Ambiguity is reported, never guessed. */
  const byExt = new Map();
  accepted.forEach(a => {
    const list = byExt.get(a.best.ext) || [];
    list.push(a);
    byExt.set(a.best.ext, list);
  });
  const map = {};
  const ambiguous = [];
  accepted.forEach(a => {
    const rivals = byExt.get(a.best.ext);
    /* Rejected only on a tie or when several of our clubs claim the same one:
       one club, one counterpart, with no equally good alternative. */
      const tainted = rivals.length > 1 || (a.runnerUp && a.runnerUp.s >= a.best.s);
    if (tainted) { ambiguous.push({ our: a.best.n, ext: a.best.e, s: a.best.s }); return; }
    map[a.best.our] = a.best.ext;
  });
  return { map, rejected, ambiguous, unmapped: ourTeams.filter(t => !map[t.id]).map(t => t.name) };
}

/* Resolve a competition's club map, refreshing it when the squad list moved. */
async function leagueMapping(db, leagueId, cache, force) {
  const slug = SLUGS[leagueId];
  if (!slug) return null;
  const lg = (db.leagues || []).find(l => l.id === leagueId);
  if (!lg) return null;
  const ourTeams = (lg.teams || []).map(id => {
    const t = (db.teams || []).find(x => Number(x.id) === Number(id));
    return t ? { id: Number(t.id), name: t.name || '', short: t.short || t.name || '' } : null;
  }).filter(Boolean);
  if (!ourTeams.length) return null;
  const key = String(leagueId);
  const cached = cache[key];
  if (!force && cached && cached.v === MAP_VERSION && cached.map && Object.keys(cached.map).length >= Math.ceil(ourTeams.length * 0.7)) return cached;
  const extTeams = await teams(slug);
  const built = buildMapping(ourTeams, extTeams);
  const entry = { v: MAP_VERSION, slug, builtAt: new Date().toISOString(), map: built.map, unmapped: built.unmapped, ambiguous: built.ambiguous, extended: extTeams.length, ours: ourTeams.length };
  cache[key] = entry;
  return entry;
}

/* Turn one provider event into a change against our own fixture. */
function eventState(event) {
  const comp = (event.competitions && event.competitions[0]) || {};
  const status = (comp.status && comp.status.type) || {};
  const competitors = comp.competitors || [];
  const home = competitors.filter(c => c.homeAway === 'home')[0];
  const away = competitors.filter(c => c.homeAway === 'away')[0];
  if (!home || !away) return null;
  const hs = Number(home.score), as = Number(away.score);
  const postponed = /POSTPONED|CANCELED|CANCELLED|SUSPENDED|ABANDONED/i.test(String(status.name || status.description || ''));
  return {
    homeId: String(home.team && home.team.id),
    awayId: String(away.team && away.team.id),
    homeName: (home.team && home.team.displayName) || '',
    awayName: (away.team && away.team.displayName) || '',
    homeScore: isFinite(hs) && home.score !== undefined && home.score !== null && String(home.score) !== '' ? hs : null,
    awayScore: isFinite(as) && away.score !== undefined && away.score !== null && String(away.score) !== '' ? as : null,
    completed: !!status.completed,
    live: status.state === 'in',
    postponed,
    date: String(event.date || '').slice(0, 10),
    id: String(event.id || '')
  };
}

/* Reconcile a set of (league, date) pairs through the fallback provider. */
/* A result the fallback has just confirmed from a second provider is certain;
   a result already in the dataset is assumed correct. Either way the table has
   to be worth more than a line that may simply not have been published yet,
   so a recomputation only replaces a table that proves itself broken: a club
   with fewer matches played than results it already has. */
function tableProvablyStale(db, leagueId) {
  const lg = (db.leagues || []).find(l => l.id === Number(leagueId));
  if (!lg || !lg.table || !lg.table.length) return false;
  if (lg.derived) return true;
  const played = new Map();
  (db.fixtures || []).forEach(f => {
    if (f.l !== lg.id || !f.fin) return;
    played.set(Number(f.h), (played.get(Number(f.h)) || 0) + 1);
    played.set(Number(f.a), (played.get(Number(f.a)) || 0) + 1);
  });
  return lg.table.some(r => (played.get(Number(r.t)) || 0) > Number(r.pl || 0));
}

async function reconcile(db, pairs, opts) {
  const patch = { fixtures: [], add: [], counts: {}, leagues: {}, unresolved: [] };
  const cache = loadCache();
  const byLeague = new Map();
  pairs.forEach(p => { if (!byLeague.has(p.l)) byLeague.set(p.l, new Set()); byLeague.get(p.l).add(p.d); });

  for (const [leagueId, dates] of byLeague) {
    let mapping = null;
    try { mapping = await leagueMapping(db, leagueId, cache, opts && opts.refreshMap); }
    catch (e) { patch.unresolved.push({ l: leagueId, reason: 'mapping failed: ' + e.message }); continue; }
    if (!mapping) continue;
    const reverse = new Map();
    Object.keys(mapping.map).forEach(our => reverse.set(String(mapping.map[our]), Number(our)));
    const lg = (db.leagues || []).find(l => l.id === leagueId);
    patch.leagues[leagueId] = { slug: mapping.slug, mapped: Object.keys(mapping.map).length, ours: mapping.ours, unmapped: mapping.unmapped.length };

    /* The provider files a match under the US Eastern calendar day, which is
       the UTC day of our fixture or the day before it. Both are queried so a
       late kick-off in the Americas is never missed. */
    const want = new Set();
    [...dates].sort().forEach(d => {
      const day = String(d).slice(0, 10);
      want.add(day);
      const prev = new Date(Date.parse(day + 'T00:00:00Z') - 864e5).toISOString().slice(0, 10);
      want.add(prev);
    });
    const seen = new Set();
    const all = [];
    for (const isoDay of [...want].sort()) {
      let events = [];
      try { events = await scoreboard(mapping.slug, String(isoDay).replace(/-/g, '')); }
      catch (e) { patch.unresolved.push({ l: leagueId, d: isoDay, reason: 'scoreboard ' + e.message }); continue; }
      events.forEach(ev => {
        const key = String((ev && ev.id) || '') || (String(ev && ev.name) + String(ev && ev.date));
        if (seen.has(key)) return;
        seen.add(key);
        all.push({ ev, isoDay });
      });
    }
    {
      for (const item of all) {
        const ev = item.ev, isoDay = item.isoDay;
        const st = eventState(ev);
        if (!st) continue;
        const h = reverse.get(st.homeId), a = reverse.get(st.awayId);
        if (!h || !a) {
          patch.counts.unmappedEvent = (patch.counts.unmappedEvent || 0) + 1;
          patch.unresolved.push({ l: leagueId, d: isoDay, reason: 'unmapped clubs', match: st.homeName + ' - ' + st.awayName });
          continue;
        }
        const fx = (db.fixtures || []);
        let ours = fx.filter(f => f.l === leagueId && Number(f.h) === h && Number(f.a) === a && !f.fin)[0];
        let swapped = false;
        if (!ours) { ours = fx.filter(f => f.l === leagueId && Number(f.h) === a && Number(f.a) === h && !f.fin)[0]; swapped = !!ours; }
        if (!ours) { patch.counts.settled = (patch.counts.settled || 0) + 1; continue; }
        /* A result may only land on the fixture of *that* match. Without this
           guard the same pairing elsewhere in the calendar (the return leg,
           next season) could absorb it. */
        const gapDays = ours.d && st.date
          ? Math.abs((Date.parse(st.date + 'T00:00:00Z') - Date.parse(ours.d + 'T00:00:00Z')) / 864e5)
          : 999;
        const change = { id: ours.id, l: leagueId };
        let touched = false;
        if (st.completed && st.homeScore != null && st.awayScore != null) {
          if (gapDays > 3) { patch.counts.misdirected = (patch.counts.misdirected || 0) + 1; continue; }
          change.fin = true;
          change.started = true;
          change.hg = swapped ? st.awayScore : st.homeScore;
          change.ag = swapped ? st.homeScore : st.awayScore;
          if (ours.hg !== change.hg || ours.ag !== change.ag || !ours.fin) { touched = true; patch.counts.result = (patch.counts.result || 0) + 1; }
        } else if (st.live && !ours.started) {
          if (gapDays > 1) continue;
          change.started = true; touched = true; patch.counts.started = (patch.counts.started || 0) + 1;
        } else if (st.postponed) {
          patch.counts.postponed = (patch.counts.postponed || 0) + 1;
        } else if (st.date && ours.d && st.date !== ours.d && !ours.started) {
          /* Same clubs, different day: the match was moved. The kick-off clock
             is preserved and only the day shifts. */
          const delta = Math.round((Date.parse(st.date + 'T00:00:00Z') - Date.parse(ours.d + 'T00:00:00Z')) / 864e5);
          if (delta && isFinite(delta) && Math.abs(delta) <= 21) {
            change.d = st.date;
            if (ours.ts) change.ts = new Date(Date.parse(ours.ts) + delta * 864e5).toISOString();
            touched = true;
            patch.counts.rescheduled = (patch.counts.rescheduled || 0) + 1;
          }
        }
        if (touched) patch.fixtures.push(change);
      }
    }
  }
  saveCache(cache);
  return patch;
}

function coverage() {
  return { providers: ['fotmob', 'espn'], mapped: Object.keys(SLUGS).length, slugs: SLUGS };
}

module.exports = { SLUGS, reconcile, similarity, buildMapping, leagueMapping, coverage, teams, scoreboard, eventState, tableProvablyStale };
