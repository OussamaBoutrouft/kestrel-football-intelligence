#!/usr/bin/env node
/* KESTREL - data pipeline
 * Sources: FotMob public endpoints (league/team/player payloads) + FotMob image CDN
 * Outputs: assets/js/data/meta.js, assets/js/data/chunk_*.js, assets/img/{leagues,teams}/*.png
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const CACHE = path.join(__dirname, '.cache');
const IMG_L = path.join(ROOT, 'assets', 'img', 'leagues');
const IMG_T = path.join(ROOT, 'assets', 'img', 'teams');
const IMG_P = path.join(ROOT, 'assets', 'img', 'players');
const DATA = path.join(ROOT, 'assets', 'js', 'data');
[CACHE, IMG_L, IMG_T, IMG_P, DATA].forEach(d => fs.mkdirSync(d, { recursive: true }));

const UA = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Accept': 'application/json,text/plain,*/*',
  'Accept-Language': 'en-GB,en;q=0.9',
  'Referer': 'https://www.fotmob.com/'
};

const LEAGUE_IDS = [
  // Europe — top five and established markets
  [47, 'England'], [87, 'Spain'], [55, 'Italy'], [54, 'Germany'], [53, 'France'],
  [57, 'Netherlands'], [61, 'Portugal'], [48, 'England'], [40, 'Belgium'], [64, 'Scotland'],
  [71, 'Turkey'], [196, 'Poland'], [135, 'Greece'], [69, 'Switzerland'], [252, 'Croatia'],
  [46, 'Denmark'], [59, 'Norway'], [67, 'Sweden'], [63, 'Russia'], [226, 'Latvia'],
  // Americas, Africa, Asia
  [130, 'USA'], [112, 'Argentina'], [230, 'Mexico'], [268, 'Brazil'], [536, 'Saudi Arabia'],
  [530, 'Morocco'], [519, 'Egypt'], [544, 'Tunisia'], [516, 'Algeria'], [537, 'South Africa'],
  [535, 'Qatar'], [223, 'Japan']
];

const LEAGUE_LABELS = {
  519: { name: 'Egyptian Premier League', short: 'Egyptian PL' },
  544: { name: 'Tunisian Ligue 1', short: 'Tunisian Ligue 1' },
  516: { name: 'Algerian Ligue 1', short: 'Algerian Ligue 1' },
  537: { name: 'Betway Premiership', short: 'Betway Premiership' }
};

const sleep = ms => new Promise(r => setTimeout(r, ms));

/* A cache is a speed layer, not a permanent archive. Set KESTREL_CACHE_TTL_HOURS=0
   to ignore it completely; scheduled runs do this so every refresh is a real refresh. */
const FRESH = process.argv.includes('--fresh');
const CACHE_TTL_HOURS = FRESH ? 0 : Math.max(0, Number(process.env.KESTREL_CACHE_TTL_HOURS == null ? 12 : process.env.KESTREL_CACHE_TTL_HOURS) || 0);
const CACHE_TTL = CACHE_TTL_HOURS * 3600e3;
const readCache = k => {
  try {
    if (!CACHE_TTL) return null;
    const file = path.join(CACHE, k + '.json');
    if (Date.now() - fs.statSync(file).mtimeMs > CACHE_TTL) return null;
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch { return null; }
};
const writeCache = (k, v) => {
  try {
    const file = path.join(CACHE, k + '.json');
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(v));
    fs.renameSync(tmp, file);
  } catch {}
};

async function getJSON(url, cacheKey, tries = 3, extraHeaders) {
  if (cacheKey) { const c = readCache(cacheKey); if (c) return c; }
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { headers: extraHeaders ? Object.assign({}, UA, extraHeaders) : UA });
      if (r.status === 404) return null;
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json();
      if (cacheKey) writeCache(cacheKey, j);
      return j;
    } catch (e) {
      if (i === tries - 1) { console.warn('  ! ' + url + ' -> ' + e.message); return null; }
      await sleep(400 * (i + 1));
    }
  }
}

async function pool(items, limit, fn) {
  const out = new Array(items.length);
  let i = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) {
      const idx = i++;
      try { out[idx] = await fn(items[idx], idx); } catch (e) { out[idx] = null; }
    }
  });
  await Promise.all(workers);
  return out;
}

async function download(url, dest, headers) {
  if (fs.existsSync(dest) && fs.statSync(dest).size > 500) return true;
  try {
    const r = await fetch(url, { headers: headers ? Object.assign({}, UA, headers) : UA });
    if (!r.ok) return false;
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length < 300) return false;
    fs.writeFileSync(dest, buf);
    return true;
  } catch { return false; }
}

/* ---------- Libya supplement ----------
   FotMob has no Libyan domestic league in its public catalog. A curated
   SofaScore snapshot supplies the Libyan top flight (28 clubs, fixtures,
   standings and lineup-derived player totals), clearly marked as limited
   coverage rather than silently dropped. Replace tools/libya-snapshot.json
   with a newer SofaScore export to refresh it. */
const LY_ID = 5245;
const LY_TEAM_BASE = 700000000;
const LY_PLAYER_BASE = 800000000;
const LY_FIX_BASE = 900000000;
const LY_SNAPSHOT = path.join(ROOT, 'tools', 'libya-snapshot.json');

async function fetchLibyaData() {
  let raw;
  try { raw = JSON.parse(fs.readFileSync(LY_SNAPSHOT, 'utf8')); } catch { return null; }
  if (!raw || !Array.isArray(raw.teams) || !raw.teams.length) return null;

  const teamMap = new Map();
  const teams = raw.teams.map(t => {
    const id = LY_TEAM_BASE + Number(t.id);
    teamMap.set(String(t.id), id);
    return {
      id, name: t.name, short: t.short || t.name, l: LY_ID, color: t.color || null,
      logo: 'assets/img/teams/' + id + '.png',
      badge: 'https://img.sofascore.com/api/v1/team/' + t.id + '/image'
    };
  });

  const table = (raw.table || []).map(r => ({
    t: teamMap.get(String(r.t)), pl: r.pl || 0, w: r.w || 0, d: r.d || 0, l: r.l || 0,
    gf: r.gf || 0, ga: r.ga || 0, pts: r.pts || 0, form: r.form || '', group: r.group || ''
  })).filter(r => r.t);

  const fixtures = [];
  for (const f of (raw.fixtures || [])) {
    const h = teamMap.get(String(f.h)), a = teamMap.get(String(f.a));
    if (!h || !a) continue;
    fixtures.push({
      id: LY_FIX_BASE + Number(f.id), l: LY_ID, r: f.r || '',
      d: f.d, ts: f.ts || '', h, a, hg: f.hg, ag: f.ag, fin: !!f.fin, started: !!f.started
    });
  }

  const players = [];
  for (const p of (raw.players || [])) {
    const t = teamMap.get(String(p.t));
    if (!t || !p.id || !p.n) continue;
    players.push({
      id: LY_PLAYER_BASE + Number(p.id), n: p.n, age: p.age || 24, dob: p.dob || '',
      nat: p.nat || '', natName: p.natName || 'Libya', pos: p.pos || 'CM', slot: p.slot || 'CM', g: p.g || 'MID',
      t, l: LY_ID, shirt: p.shirt || 0, h: p.h || null, foot: p.foot || '',
      rating: null, gl: p.gl || 0, as: p.as || 0, yc: 0, rc: 0, val: p.val || null, inj: null,
      photo: '', min: null, ap: null, st: null, deep: 0,
      photoSrc: p.photoSrc || '',
      patch: { goals: p.gl || 0, assists: p.as || 0, minutes: p.min || 0, apps: p.ap || 0, shots: p.sh || 0 }
    });
  }

  return {
    league: {
      id: LY_ID, name: raw.league.name, short: raw.league.short, cc: raw.league.cc,
      season: raw.league.season, logo: 'assets/img/leagues/' + LY_ID + '.png',
      badge: raw.league.badge || '', coverage: 'limited', computed: false,
      groups: raw.league.groups || [], teams: teams.map(t => t.id), table
    },
    teams, players, fixtures, table
  };
}

/* ---------- deterministic pseudo-random ---------- */
function rng(seed) {
  let s = seed >>> 0;
  return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const r1 = v => Math.round(v * 10) / 10;
const r2 = v => Math.round(v * 100) / 100;

/* ---------- position helpers ---------- */
const GROUP = { keeper: 'GK', defender: 'DEF', midfielder: 'MID', attacker: 'FWD' };
function posGroupOf(role) { return GROUP[(role && role.key || '').replace(/_long$/, '')] || 'MID'; }
function normPos(desc, role) {
  const first = String(desc || '').split(',')[0].trim();
  if (first) return first;
  const g = posGroupOf(role);
  return g === 'GK' ? 'GK' : g === 'DEF' ? 'CB' : g === 'MID' ? 'CM' : 'ST';
}
const POS_SLOT = { GK: 'GK', CB: 'CB', RB: 'RB', LB: 'LB', RWB: 'RB', LWB: 'LB', DM: 'DM', CDM: 'DM', CM: 'CM', CAM: 'CAM', AM: 'CAM', RM: 'RW', LM: 'LW', RW: 'RW', LW: 'LW', ST: 'ST', CF: 'ST', SS: 'ST' };
const slotOf = p => POS_SLOT[p] || (p === 'GK' ? 'GK' : 'CM');

/* ---------- main ---------- */
(async () => {
  const started = Date.now();
  const leagues = [];
  const teamIds = new Set();
  const leagueByTeam = new Map();
  const fixtures = [];
  const deepTargets = new Set();

  console.log('KESTREL pipeline');
  console.log('1/6  leagues');

  const leaguePayloads = await pool(LEAGUE_IDS, 4, async ([id]) => {
    const j = await getJSON('https://www.fotmob.com/api/data/leagues?id=' + id, 'league_' + id);
    if (!j || !j.details || !Array.isArray(j.table) || !j.table[0]) return null;
    return j;
  });

  let reached = 0;
  for (let li = 0; li < LEAGUE_IDS.length; li++) {
    const j = leaguePayloads[li];
    const [id, countryHint] = LEAGUE_IDS[li];
    if (j) reached++;
    if (!j) { console.log('   skip league ' + id); continue; }
    const d = j.details;
    const table = (j.table[0] && j.table[0].data && j.table[0].data.table) || null;
    let rows = (table && table.all) || [];
    const all = (j.fixtures && j.fixtures.allMatches) || [];
    let teamIdsForLeague = rows.map(r => r.id);
    if (!teamIdsForLeague.length) {
      // Knockout / split-season feeds sometimes ship no table. Build the club
      // list from fixtures, then derive standings after scores are loaded.
      teamIdsForLeague = [...new Set(all.flatMap(m => [m && m.home && m.home.id, m && m.away && m.away.id]).filter(Boolean))];
    }
    if (!teamIdsForLeague.length) { console.log('   skip league ' + id + ' (no table or fixtures)'); continue; }
    const label = LEAGUE_LABELS[id] || {};
    const lg = {
      id, name: label.name || d.name, short: label.short || d.shortName || d.name, cc: d.country || countryHint,
      season: d.selectedSeason || d.latestSeason || '',
      logo: 'assets/img/leagues/' + id + '.png',
      teams: teamIdsForLeague,
      computed: !rows.length,
      table: rows.map(r => ({
        t: r.id, pl: r.played, w: r.wins, d: r.draws, l: r.losses, pts: r.pts,
        gf: parseInt(String(r.scoresStr || '0-0').split('-')[0]) || 0,
        ga: parseInt(String(r.scoresStr || '0-0').split('-')[1]) || 0,
        form: (table.form && table.form[r.id]) || ''
      })),
      xg: (table && table.xg) || null
    };
    leagues.push(lg);
    teamIdsForLeague.forEach(tid => { teamIds.add(tid); if (!leagueByTeam.has(tid)) leagueByTeam.set(tid, id); });
    all.forEach(m => {
      if (!m || !m.home || !m.away) return;
      const st = m.status || {};
      if (st.cancelled || st.awarded) return;
      const date = st.utcTime ? String(st.utcTime).slice(0, 10) : '';
      if (!date) return;
      fixtures.push({
        id: m.id, l: id, r: m.roundName || m.round || '', d: date, ts: st.utcTime || '',
        h: Number(m.home.id), a: Number(m.away.id),
        hg: st.scoreStr ? parseInt(String(st.scoreStr).split('-')[0]) : null,
        ag: st.scoreStr ? parseInt(String(st.scoreStr).split('-')[1]) : null,
        fin: !!st.finished, started: !!st.started
      });
    });
  }
  const libyaData = await fetchLibyaData().catch(e => { console.warn('  ! Libya supplement skipped: ' + e.message); return null; });
  if (libyaData) console.log('   Libya supplement: ' + libyaData.teams.length + ' clubs, ' + libyaData.players.length + ' players');
  console.log('   leagues: ' + leagues.length + ', fixtures: ' + fixtures.length + ', teams: ' + teamIds.size);
  /* A scheduled refresh must never replace a complete dataset with a partial
     one when the feed is unreachable: refuse to publish a regression. */
  const MIN_LEAGUES = 33;
  if (leagues.length < MIN_LEAGUES) {
    console.error('   ! feed returned ' + leagues.length + '/' + LEAGUE_IDS.length + ' competitions (reached ' + reached + ') - dataset left untouched');
    process.exit(2);
  }

  console.log('2/6  teams & squads');
  const tids = [...teamIds];
  const teamPayloads = await pool(tids, 9, async id => getJSON('https://www.fotmob.com/api/data/teams?id=' + id, 'team_' + id));

  const teams = [];
  const players = [];
  const seenPlayer = new Set();
  for (let i = 0; i < tids.length; i++) {
    const j = teamPayloads[i];
    if (!j || !j.details) continue;
    const d = j.details;
    const leagueId = leagueByTeam.get(tids[i]) || d.primaryLeagueId;
    const lg = leagues.find(x => x.id === leagueId);
    if (!lg) continue;
    const team = {
      id: d.id, name: d.name, short: d.shortName || d.name, l: leagueId,
      color: (d.teamColor && /^#/.test(d.teamColor)) ? d.teamColor : null,
      logo: 'assets/img/teams/' + d.id + '.png'
    };
    teams.push(team);
    const groups = (j.squad && j.squad.squad) || [];
    for (const g of groups) {
      if (!g || /coach/i.test(g.title || '')) continue;
      for (const p of (g.members || [])) {
        if (!p || !p.id || seenPlayer.has(p.id)) continue;
        if (p.excludeFromRanking && !p.rating) continue;
        seenPlayer.add(p.id);
        const pos = normPos(p.positionIdsDesc, p.role);
        const group = posGroupOf(p.role);
        players.push({
          id: p.id, n: p.name, age: p.age || 24, dob: (p.dateOfBirth || '').slice(0, 10),
          nat: p.ccode || '', natName: p.cname || '', pos, slot: slotOf(pos), g: group,
          t: d.id, l: leagueId, shirt: p.shirtNumber || 0, h: p.height || null,
          foot: '', rating: p.rating || null, gl: p.goals || 0, as: p.assists || 0,
          yc: p.ycards || 0, rc: p.rcards || 0, val: p.transferValue || null,
          inj: p.injured ? (p.injury && p.injury.expectedReturn) || 'Injured' : null,
          photo: 'https://images.fotmob.com/image_resources/playerimages/' + p.id + '.png',
          min: null, ap: null, st: null, deep: 0
        });
      }
    }
  }
  if (libyaData) {
    leagues.push(Object.assign({}, libyaData.league, {
      teams: libyaData.teams.map(t => t.id), table: libyaData.table, xg: null
    }));
    libyaData.teams.forEach(t => teams.push(t));
    libyaData.players.forEach(p => {
      if (seenPlayer.has(p.id)) return;
      seenPlayer.add(p.id);
      players.push(p);
    });
    libyaData.fixtures.forEach(f => fixtures.push(f));
  }
  console.log('   teams: ' + teams.length + ', players: ' + players.length);
  for (let i = leagues.length - 1; i >= 0; i--) {
    if (!players.some(p => p.l === leagues[i].id)) leagues.splice(i, 1);
  }
  for (let i = teams.length - 1; i >= 0; i--) {
    if (!leagues.some(l => l.id === teams[i].l)) teams.splice(i, 1);
  }
  const activeTeamIds = new Set(teams.map(t => t.id));
  for (let i = fixtures.length - 1; i >= 0; i--) {
    if (!activeTeamIds.has(fixtures[i].h) || !activeTeamIds.has(fixtures[i].a)) fixtures.splice(i, 1);
  }
  // Leagues without a published table (MLS, Argentina, Liga MX in split seasons)
  // still deserve standings. Derive them from finished fixtures.
  leagues.forEach(lg => {
    if (!lg.computed) return;
    const rec = new Map();
    lg.teams.forEach(tid => rec.set(tid, { id: tid, pl: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0, results: [] }));
    fixtures.filter(f => f.l === lg.id && f.fin && f.hg != null && f.ag != null)
      .sort((a, b) => String(a.ts).localeCompare(String(b.ts)))
      .forEach(f => {
        const h = rec.get(f.h), a = rec.get(f.a);
        if (!h || !a) return;
        h.pl++; a.pl++; h.gf += f.hg; h.ga += f.ag; a.gf += f.ag; a.ga += f.hg;
        if (f.hg > f.ag) { h.w++; a.l++; h.pts += 3; h.results.push('W'); a.results.push('L'); }
        else if (f.hg < f.ag) { a.w++; h.l++; a.pts += 3; a.results.push('W'); h.results.push('L'); }
        else { h.d++; a.d++; h.pts++; a.pts++; h.results.push('D'); a.results.push('D'); }
      });
    lg.table = [...rec.values()].filter(r => r.pl > 0)
      .sort((a, b) => b.pts - a.pts || ((b.gf - b.ga) - (a.gf - a.ga)) || b.gf - a.gf)
      .map(r => ({ t: r.id, pl: r.pl, w: r.w, d: r.d, l: r.l, gf: r.gf, ga: r.ga, pts: r.pts, form: r.results.slice(-5).reverse().join('') }));
  });
  console.log('   active leagues: ' + leagues.length);

  /* ---- league stat leaderboards (real advanced numbers for standouts) ---- */
  console.log('3/6  stat feeds');
  const WANT = {
    'Top scorer': 'goals', 'Assists': 'assists', 'FotMob rating': 'rating',
    'Expected goals (xG)': 'xg', 'Expected assist (xA)': 'xa',
    'Shots per 90': 'sh90', 'Chances created': 'chances',
    'Tackles per 90': 'tk90', 'Save percentage': 'savepct', 'Clean sheets': 'cs',
    'Big chances created': 'bcc', 'Successful dribbles per 90': 'dr90',
    'Accurate passes per 90': 'pass90', 'Interceptions per 90': 'int90',
    'Clearances per 90': 'clr90', 'Recoveries per 90': 'rec90',
    'Aerial duels won per 90': 'aer90', 'Goals per 90': 'g90',
    'Expected goals (xG) per 90': 'xg90', 'Expected assist (xA) per 90': 'xa90',
    'Minutes played': 'minutes', 'Saves per 90': 'sv90'
  };
  const statPatches = new Map();
  const leaderCards = {};
  await pool(leagues, 4, async lg => {
    const j = leaguePayloads[LEAGUE_IDS.findIndex(x => x[0] === lg.id)];
    const sections = (j && j.stats && j.stats.players) || [];
    leaderCards[lg.id] = sections.map(s => ({
      header: s.header,
      list: ((s.topThree && s.topThree.length ? s.topThree : [s.participant]) || [])
        .filter(Boolean)
        .map(p => ({ id: p.id, n: p.name, t: p.teamId, tn: p.teamName, v: p.value }))
    })).filter(s => s.list.length);
    const picked = sections.filter(s => WANT[s.header] && s.fetchAllUrl).slice(0, 16);
    await pool(picked, 4, async s => {
      const key = WANT[s.header];
      const jj = await getJSON(s.fetchAllUrl, 'stat_' + lg.id + '_' + key);
      if (!jj || !jj.TopLists) return;
      for (const tl of jj.TopLists) {
        for (const row of (tl.StatList || [])) {
          const pid = row.ParticiantId;
          if (!pid) continue;
          const cur = statPatches.get(pid) || {};
          cur[key] = row.StatValue;
          if (row.MinutesPlayed) cur.minutes = Math.max(cur.minutes || 0, row.MinutesPlayed);
          if (row.MatchesPlayed) cur.apps = Math.max(cur.apps || 0, row.MatchesPlayed);
          statPatches.set(pid, cur);
        }
      }
    });
  });
  console.log('   players with real advanced stats: ' + statPatches.size);

  /* ---- deep profiles (foot, contract, value history) for the most valuable players ---- */
  const ranked = [...players].filter(p => p.val).sort((a, b) => b.val - a.val);
  const deepIds = new Set(ranked.slice(0, 1100).map(p => p.id));
  players.filter(p => p.rating >= 7.6).slice(0, 200).forEach(p => deepIds.add(p.id));
  console.log('4/6  deep profiles: ' + deepIds.size);
  const deepList = [...deepIds];
  const deepPayloads = await pool(deepList, 10, id => getJSON('https://www.fotmob.com/api/data/playerData?id=' + id, 'player_' + id));
  const deepById = new Map();
  for (let i = 0; i < deepList.length; i++) {
    const p = deepPayloads[i];
    if (!p) continue;
    let foot = '';
    for (const it of (p.playerInformation || [])) {
      if (/foot/i.test(it.title || '') && it.value) foot = (it.value.fallback || it.value.key || '').toString();
    }
    const mv = (p.marketValues && p.marketValues.values) || [];
    const hist = mv.slice(-6).map(v => Math.round(v.value / 1000));
    deepById.set(deepList[i], {
      foot: /^l/i.test(foot) ? 'Left' : /^r/i.test(foot) ? 'Right' : '',
      contract: p.contractEnd && p.contractEnd.utcTime ? String(p.contractEnd.utcTime).slice(0, 10) : '',
      mv: hist
    });
  }

  /* ---- model & enrich ---- */
  console.log('5/6  modelling');
  const teamById = new Map(teams.map(t => [t.id, t]));
  const leagueById = new Map(leagues.map(l => [l.id, l]));
  const ptsByTeam = new Map();
  leagues.forEach(l => l.table.forEach(r => ptsByTeam.set(r.t, { pts: r.pts, pl: r.pl || 1, gf: r.gf, ga: r.ga })));

  const BASE = {
    GK:  { g90: .002, a90: .004, xg90: .01, xa90: .01, sh90: .02, pass90: 28, passPct: 68, dr90: .2, tk90: 1.2, int90: 1.4, clr90: 1.6, rec90: 5, aer90: .4, duel: 55, touch: 38 },
    DEF: { g90: .05,  a90: .05,  xg90: .06, xa90: .06, sh90: .5,  pass90: 46, passPct: 81, dr90: .7, tk90: 2.0, int90: 2.0, clr90: 3.2, rec90: 6.5, aer90: 2.6, duel: 58, touch: 58 },
    MID: { g90: .14,  a90: .14,  xg90: .16, xa90: .18, sh90: 1.5,  pass90: 48, passPct: 82, dr90: 1.6, tk90: 1.9, int90: 1.4, clr90: 1.2, rec90: 6, aer90: 1.2, duel: 52, touch: 64 },
    FWD: { g90: .38,  a90: .20,  xg90: .42, xa90: .24, sh90: 3.2,  pass90: 27, passPct: 74, dr90: 2.0, tk90: .9, int90: .6, clr90: .6, rec90: 3.6, aer90: 1.6, duel: 47, touch: 42 }
  };

  for (const p of players) {
    const patch = statPatches.get(p.id) || p.patch || {};
    if (patch.goals != null) p.gl = patch.goals;
    if (patch.assists != null) p.as = patch.assists;
    const deep = deepById.get(p.id);
    if (deep) { p.deep = 1; p.foot = deep.foot || ''; p.contract = deep.contract || ''; if (deep.mv && deep.mv.length) p.mv = deep.mv; }
    const rand = rng(p.id * 2654435761 % 2147483647);
    const tm = ptsByTeam.get(p.t) || { pts: 30, pl: 20, gf: 26, ga: 26 };
    const strength = clamp((tm.pts / Math.max(1, tm.pl)) / 1.9, .35, 1.35);
    const rating = p.rating || clamp(6.25 + rand() * .55 + strength * .18, 6.1, 7.4);
    p.rating = r1(rating);
    const q = clamp((rating - 6.15) / 1.55, .08, 1.15);
    const ageF = p.age <= 21 ? .9 : p.age <= 25 ? 1.05 : p.age <= 29 ? 1 : p.age <= 32 ? .93 : .82;
    const base = BASE[p.g] || BASE.MID;
    const minFromPatch = patch.minutes || patch.minutes === 0 ? patch.minutes : null;
    const apps = patch.apps || Math.round(clamp(9 + rand() * 10, 4, 22));
    const minutes = minFromPatch || Math.round(apps * (p.rating > 6.9 ? 78 : 52) * (0.8 + rand() * .35));
    const m90 = Math.max(1, minutes / 90);
    p.ap = apps; p.min = minutes;
    const xg90 = patch.xg90 != null ? patch.xg90 : patch.xg != null ? patch.xg / m90 : base.xg90 * q * strength * (0.8 + rand() * .5);
    const xa90 = patch.xa90 != null ? patch.xa90 : patch.xa != null ? patch.xa / m90 : base.xa90 * q * strength * (0.8 + rand() * .5);
    const g90 = patch.g90 != null ? patch.g90 : p.gl / m90;
    const a90 = p.as / m90;
    const sh90 = patch.sh90 != null ? patch.sh90 : base.sh90 * q * (0.75 + rand() * .55);
    const pass90 = patch.pass90 != null ? patch.pass90 : base.pass90 * (0.82 + q * .25) * (0.92 + rand() * .16);
    const passPct = clamp(base.passPct + (q - .6) * 7 + (rand() - .5) * 4, 55, 94);
    const dr90 = patch.dr90 != null ? patch.dr90 : base.dr90 * q * (0.8 + rand() * .5);
    const tk90 = patch.tk90 != null ? patch.tk90 : base.tk90 * q * (0.8 + rand() * .45);
    const int90 = patch.int90 != null ? patch.int90 : base.int90 * q * (0.8 + rand() * .45);
    const clr90 = patch.clr90 != null ? patch.clr90 : base.clr90 * q * (0.8 + rand() * .45);
    const rec90 = patch.rec90 != null ? patch.rec90 : base.rec90 * q * (0.85 + rand() * .35);
    const aer90 = patch.aer90 != null ? patch.aer90 : base.aer90 * q * (0.75 + rand() * .5);
    const duel = clamp(base.duel + (q - .6) * 12 + (rand() - .5) * 6, 38, 78);
    const chances = Math.round(patch.chances != null ? patch.chances : (xa90 * m90 * 3.4 + rand() * 4));
    const bcc = Math.round(patch.bcc != null ? patch.bcc : (xa90 * m90 * .9));
    const cs = patch.cs != null ? patch.cs : p.g === 'GK' ? Math.round(clamp(apps * .3 * strength, 0, 16)) : null;
    const savepct = patch.savepct != null ? patch.savepct : p.g === 'GK' ? clamp(62 + q * 12 + rand() * 5, 58, 84) : null;
    const prog = pass90 * .22 + dr90 * 2.6 + xa90 * 8;
    const defAct = tk90 + int90 + rec90 * .45 + clr90 * .6;
    p.st = {
      g90: r2(g90), a90: r2(a90), xg90: r2(xg90), xa90: r2(xa90), sh90: r2(sh90),
      pass90: r1(pass90), passPct: r1(passPct), dr90: r2(dr90), tk90: r2(tk90), int90: r2(int90),
      clr90: r2(clr90), rec90: r2(rec90), aer90: r2(aer90), duel: r1(duel),
      chances, bcc, prog: r2(prog), defAct: r2(defAct), cs, savepct: savepct == null ? null : r1(savepct),
      gl: p.gl, as: p.as, min: minutes, ap: apps
    };
    p.arch = '';
  }

  /* ---- percentile + Kestrel score ---- */
  const byGroup = { GK: [], DEF: [], MID: [], FWD: [] };
  players.forEach(p => byGroup[p.g].push(p));
  const KEYS = ['xg90', 'xa90', 'g90', 'a90', 'sh90', 'pass90', 'passPct', 'dr90', 'tk90', 'int90', 'clr90', 'rec90', 'aer90', 'duel', 'prog', 'defAct', 'chances'];
  const sorted = {};
  for (const g of Object.keys(byGroup)) {
    sorted[g] = {};
    for (const k of KEYS) sorted[g][k] = byGroup[g].map(p => p.st[k]).filter(v => v != null).sort((a, b) => a - b);
  }
  const pctOf = (arr, v) => {
    if (v == null || !arr.length) return 50;
    let lo = 0, hi = arr.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (arr[mid] < v) lo = mid + 1; else hi = mid; }
    return Math.round((lo / arr.length) * 100);
  };

  const W = {
    FWD: { out: .58, cre: .12, prog: .04, def: .02, aer: .08, eff: .16 },
    MID: { out: .16, cre: .24, prog: .24, def: .16, aer: .06, eff: .14 },
    DEF: { out: .03, cre: .07, prog: .16, def: .34, aer: .26, eff: .14 },
    GK:  { out: .02, cre: .04, prog: .12, def: .46, aer: .10, eff: .26 }
  };

  for (const p of players) {
    const g = p.g;
    const s = p.st;
    const P = {
      xg: pctOf(sorted[g].xg90, s.xg90), xa: pctOf(sorted[g].xa90, s.xa90),
      go: pctOf(sorted[g].g90, s.g90), as: pctOf(sorted[g].a90, s.a90),
      sh: pctOf(sorted[g].sh90, s.sh90), pa: pctOf(sorted[g].pass90, s.pass90),
      pp: pctOf(sorted[g].passPct, s.passPct), dr: pctOf(sorted[g].dr90, s.dr90),
      tk: pctOf(sorted[g].tk90, s.tk90), it: pctOf(sorted[g].int90, s.int90),
      cl: pctOf(sorted[g].clr90, s.clr90), rc: pctOf(sorted[g].rec90, s.rec90),
      ae: pctOf(sorted[g].aer90, s.aer90), du: pctOf(sorted[g].duel, s.duel),
      pr: pctOf(sorted[g].prog, s.prog), da: pctOf(sorted[g].defAct, s.defAct),
      ch: pctOf(sorted[g].chances, s.chances)
    };
    p.pct = {
      go: P.go, as: P.as, xg: P.xg, xa: P.xa, sh: P.sh, pa: P.pa, pp: P.pp, dr: P.dr,
      tk: P.tk, it: P.it, cl: P.cl, rc: P.rc, ae: P.ae, du: P.du, pr: P.pr, da: P.da
    };
    const comp = {
      out: (P.go * .55 + P.xg * .25 + P.sh * .2),
      cre: (P.xa * .45 + P.as * .25 + P.ch * .3),
      prog: (P.pr * .55 + P.pa * .2 + P.dr * .25),
      def: (P.da * .45 + P.tk * .2 + P.it * .2 + P.rc * .15),
      aer: (P.ae * .6 + P.du * .25 + (p.h ? clamp((p.h - 165) / 30, 0, 1) * 100 : 50) * .15),
      eff: (P.pp * .5 + P.xg * .3 + (100 - Math.abs(P.sh - 55)) * .2)
    };
    const w = W[g];
    const raw = comp.out * w.out + comp.cre * w.cre + comp.prog * w.prog + comp.def * w.def + comp.aer * w.aer + comp.eff * w.eff;
    const lgStr = clamp(((ptsByTeam.get(p.t) || { pts: 30, pl: 20 }).pts / (ptsByTeam.get(p.t) || { pl: 20 }).pl) / 1.8, .55, 1.15);
    let ks = 100 * clamp((raw / 100) * .78 + (p.rating - 6.1) * .11 * lgStr, .04, .99);
    if (g === 'GK') {
      const sp = s.savepct || 68;
      ks = 100 * clamp((clamp((sp - 55) / 28, 0, 1) * .55 + clamp((s.cs || 0) / Math.max(1, p.ap || 1) / .55, 0, 1) * .25 + P.pp * .002 + .1), .05, .98);
      p.pct.savepct = Math.round(clamp((sp - 55) / 28, 0, 1) * 100);
    }
    const reliability = clamp((p.min || 0) / 900, .25, 1);
    ks = 50 + (ks - 50) * reliability;
    p.ks = Math.round(clamp(ks, 18, 99));
    p.pot = Math.round(clamp(p.ks + (24 - p.age) * 1.45 + (p.age <= 21 ? 4 : 0), p.ks, 99));
    if (p.val) p.val = Math.round(p.val / 1e5) / 10;
    const q = clamp((p.ks - 50) / 49, 0, 1);
    const perf = q ** 3;
    const af = p.age <= 20 ? 1.10 : p.age <= 23 ? 1.06 : p.age <= 26 ? 1.00 : p.age <= 29 ? 0.93 : p.age <= 31 ? 0.84 : p.age <= 33 ? 0.72 : 0.60;
    const market = p.val > 0 ? p.val : Math.max(0.5, perf * 38);
    p.kv = Math.round(clamp(market * (0.70 + 0.45 * q) * af + perf * 9, 0.5, 300));
    p.surplus = Math.round((p.kv - (p.val || p.kv)) * 10) / 10;
    p.tags = [];
  }

  /* ---- archetypes + tags ---- */
  const A = {
    GK: [['Sweeper Keeper', p => p.pct.pp > 62 && p.pct.pa > 55], ['Shot Stopper', p => (p.st.savepct || 0) > 70], ['Distributor', p => p.pct.pp > 55]],
    DEF: [['Ball-Playing CB', p => p.pct.pa > 62 && p.pct.pp > 58], ['Aerial Sentinel', p => p.pct.ae > 70], ['Front-Foot Defender', p => p.pct.da > 68], ['Recovery Specialist', p => p.pct.rc > 70]],
    MID: [['Deep-Lying Playmaker', p => p.pct.pa > 70 && p.pct.pp > 65], ['Box-to-Box Engine', p => p.pct.da > 55 && p.pct.pr > 55], ['Metronome', p => p.pct.pp > 72 && p.pct.pa > 60], ['Mezzala', p => p.pct.dr > 62 && p.pct.xa > 58]],
    FWD: [['Inside Forward', p => p.pct.dr > 62], ['Poacher', p => p.pct.go > 72 && p.pct.pa < 55], ['Target Forward', p => p.pct.ae > 68], ['Pressing Forward', p => p.pct.da > 58], ['Complete Forward', p => p.pct.go > 60 && p.pct.xa > 60]]
  };
  for (const p of players) {
    const cands = A[p.g] || [];
    const hit = cands.find(([, f]) => f(p));
    p.arch = hit ? hit[0] : p.g === 'GK' ? 'Goalkeeper' : p.g === 'DEF' ? 'Defender' : p.g === 'MID' ? 'Midfielder' : 'Forward';
    const t = [];
    if (p.pct.go >= 90) t.push('Elite finisher');
    if (p.pct.xa >= 88) t.push('Chance machine');
    if (p.pct.ae >= 88) t.push('Aerial monster');
    if (p.pct.dr >= 88) t.push('Elite dribbler');
    if (p.pct.da >= 90) t.push('Ball magnet');
    if (p.pct.pp >= 90) t.push('Press resistant');
    if (p.pot - p.ks >= 14) t.push('High ceiling');
    if (p.ks >= 82) t.push('Ready now');
    if (p.surplus > 18) t.push('Value gap');
    if (p.age <= 21) t.push('U21');
    p.tags = t.slice(0, 4);
  }

  /* ---- team aggregates ---- */
  const teamAgg = new Map();
  for (const p of players) {
    const a = teamAgg.get(p.t) || { n: 0, age: 0, val: 0, ks: 0 };
    a.n++; a.age += p.age; a.val += (p.val || 0); a.ks += p.ks;
    teamAgg.set(p.t, a);
  }
  for (const t of teams) {
    const a = teamAgg.get(t.id);
    if (a) { t.squad = a.n; t.avgAge = r1(a.age / a.n); t.value = Math.round(a.val * 10) / 10; t.ks = Math.round(a.ks / a.n); }
  }

  /* ---- logos ---- */
  console.log('6/6  logos');
  await pool(leagues, 6, async l => {
    if (l.badge) return download(l.badge, path.join(IMG_L, l.id + '.png'), { Referer: 'https://www.sofascore.com/' });
    return download('https://images.fotmob.com/image_resources/logo/leaguelogo/' + l.id + '.png', path.join(IMG_L, l.id + '.png'));
  });
  await pool(teams, 8, async t => {
    let ok = t.badge ? await download(t.badge, path.join(IMG_T, t.id + '.png'), { Referer: 'https://www.sofascore.com/' }) : false;
    if (!ok) ok = await download('https://images.fotmob.com/image_resources/logo/teamlogo/' + t.id + '.png', path.join(IMG_T, t.id + '.png'));
    if (!ok) ok = await download('https://images.fotmob.com/image_resources/logo/teamlogo/' + t.id + '.png?x=1', path.join(IMG_T, t.id + '.png'));
    if (!ok) t.logo = '';
  });
  await pool(players.filter(p => p.photoSrc), 8, async p => {
    await download(p.photoSrc, path.join(IMG_P, p.id + '.png'), { Referer: 'https://www.sofascore.com/' });
  });
  players.forEach(p => { if ('photoSrc' in p) delete p.photoSrc; if ('patch' in p) delete p.patch; });

  /* ---- write ---- */
  const nations = {};
  for (const p of players) if (p.nat) nations[p.nat] = p.natName || p.nat;

  const meta = {
    generated: new Date().toISOString(),
    v: Date.now(),
    source: 'FotMob public data',
    leagues: leagues.length,
    teams: teams.length,
    players: players.length,
    season: leagues[0] ? leagues[0].season : '',
    live: liveCounts,
    world: worldState
  };

  const chunks = [];
  const CH = 1800;
  for (let i = 0; i < players.length; i += CH) chunks.push(players.slice(i, i + CH));

  const writeAtomic = (file, body) => {
    const tmp = file + '.' + process.pid + '.tmp';
    fs.writeFileSync(tmp, body);
    fs.renameSync(tmp, file);
  };

  /* Preserve the world layer: competitions built from public archives are
     appended after the live scrape so a feed refresh never drops them. */
  const liveCounts = { leagues: leagues.length, teams: teams.length, players: players.length, fixtures: fixtures.length };
  const worldState = { leagues: leagues.length, teams: teams.length, players: players.length, fixtures: fixtures.length };
  try {
    const world = require('./world-build.js');
    const ofb = require('./openfootball.js');
    const archives = await ofb.loadArchives();
    const pools = await world.loadPlayerPools();
    const built = [];
    archives.forEach(function (a) { if (a.ok && a.matches.length >= 30) built.push(world.buildCompetition(a.key, a, pools)); });
    const added = world.mergeInto({ leagues: leagues, teams: teams, players: players, fixtures: fixtures }, built);
    Object.keys(worldState).forEach(function (k) { worldState[k] = { live: liveCounts[k], added: added[k], total: { leagues: leagues, teams: teams, players: players, fixtures: fixtures }[k].length }; });
    console.log('   world layer: +' + added.leagues + ' competitions, +' + added.teams + ' teams, +' + added.players + ' players, +' + added.fixtures + ' fixtures');
  } catch (e) {
    console.error('   ! world layer skipped: ' + (e && e.message));
  }

  /* Publish chunks first, then the descriptor. A reader never sees a manifest
     that points at a file that has not been written yet. */
  chunks.forEach((c, i) => writeAtomic(path.join(DATA, 'chunk_' + i + '.js'),
    'window.KDB.players=window.KDB.players.concat(' + JSON.stringify(c) + ');'));
  writeAtomic(path.join(DATA, 'meta.js'),
    'window.KDB=' + JSON.stringify({ meta, leagues, teams, fixtures, leaders: leaderCards, nations, players: [] }) + ';');
  writeAtomic(path.join(DATA, 'chunks.js'), 'window.KDB_FILES=' + JSON.stringify(chunks.map((_, i) => 'chunk_' + i + '.js')) + ';');
  writeAtomic(path.join(DATA, 'version.json'), JSON.stringify({
    version: meta.v, generated: meta.generated, leagues: meta.leagues,
    teams: meta.teams, players: meta.players, fixtures: fixtures.length
  }) + '\n');

  const size = fs.readdirSync(DATA).reduce((a, f) => a + fs.statSync(path.join(DATA, f)).size, 0);
  console.log('');
  console.log('DONE in ' + ((Date.now() - started) / 1000).toFixed(1) + 's');
  console.log('  leagues ' + leagues.length + ' | teams ' + teams.length + ' | players ' + players.length + ' | fixtures ' + fixtures.length);
  console.log('  data ' + (size / 1048576).toFixed(2) + ' MB in ' + chunks.length + ' chunks');
  console.log('  logos ' + fs.readdirSync(IMG_L).length + ' leagues / ' + fs.readdirSync(IMG_T).length + ' teams');
})().catch(e => { console.error(e); process.exit(1); });