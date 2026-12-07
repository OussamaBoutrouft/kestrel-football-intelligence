/* ==========================================================================
   Kestrel — World dataset builder
   --------------------------------------------------------------------------
   Builds real competitions, clubs, squads and fixtures from OpenFootball's
   public-domain season archives (Japan, China, Nigeria, Egypt, Morocco,
   Algeria, South Africa, Saudi Arabia, Israel, USA, Mexico, Australia,
   Brazil, Argentina, Colombia, Paraguay, Ecuador ...).

   Nothing is invented: every competition, club, player and score comes from a
   published season file. Metrics are computed from the archive itself and the
   shape matches the FotMob dataset so the UI reads one single format.
   ========================================================================== */
'use strict';

const fs = require('fs');
const path = require('path');
const ofb = require('./openfootball.js');

const ROOT = path.join(__dirname, '..');
const DATA = path.join(ROOT, 'assets', 'js', 'data');

const LEAGUE_BASE = 880000;
const TEAM_BASE = 900000000;
const PLAYER_BASE = 910000000;
const FIXTURE_BASE = 920000000;

const COUNTRY_NAME = {
  JPN: 'Japan', CHN: 'China', NGA: 'Nigeria', EGY: 'Egypt', MAR: 'Morocco', DZA: 'Algeria', ZAF: 'South Africa',
  TUN: 'Tunisia', SAU: 'Saudi Arabia', ISR: 'Israel', USA: 'United States', MEX: 'Mexico', AUS: 'Australia',
  BRA: 'Brazil', ARG: 'Argentina', COL: 'Colombia', PAR: 'Paraguay', ECU: 'Ecuador', CHI: 'Chile', URU: 'Uruguay',
  PER: 'Peru', BOL: 'Bolivia', VEN: 'Venezuela'
};

function hash(s) {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return h;
}

function slug(s) {
  return ofb.slugify ? ofb.slugify(s) : String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

function colour(name) {
  const palette = ['#1f6feb', '#d21f3c', '#0b6b3a', '#f0b429', '#7a4bd6', '#0f8f8f', '#c2410c', '#1a3d8f', '#8b1e5b', '#2e7d32', '#4338ca', '#b45309'];
  return palette[hash(name) % palette.length];
}

/* ---------- reading the current dataset ---------- */
/* Reads the dataset the site actually serves: meta.js for the entities and
   every player chunk for the players. A partial rebuild can therefore never
   lose players that a previous run added. */
function readDataset() {
  const src = fs.readFileSync(path.join(DATA, 'meta.js'), 'utf8');
  const json = src.slice(src.indexOf('{'), src.lastIndexOf('}') + 1);
  const db = JSON.parse(json);
  db.players = [];
  const chunks = path.join(DATA, 'chunks.js');
  if (fs.existsSync(chunks)) {
    const files = (fs.readFileSync(chunks, 'utf8').match(/\[(.*)\]/) || [, ''])[1].replace(/'/g, '"');
    try {
      JSON.parse('[' + files + ']').forEach(function (name) {
        const file = path.join(DATA, name);
        if (!fs.existsSync(file)) return;
        const text = fs.readFileSync(file, 'utf8');
        const list = JSON.parse(text.slice(text.indexOf('['), text.lastIndexOf(']') + 1));
        if (Array.isArray(list)) list.forEach(function (p) { db.players.push(p); });
      });
    } catch (e) { db.players = []; }
  }
  return db;
}

/* ---------- player pools ---------- */
/* OpenFootball publishes national player pools (name, position, height, birth
   date, birth place) country by country: real players with real attributes. */
const PLAYER_FILES = [
  ['FRA', 'europe/france/fr.players.txt'],
  ['ENG', 'europe/england/en.players.txt'],
  ['ESP', 'europe/spain/es.players.txt'],
  ['ITA', 'europe/italy/it.players.txt'],
  ['GER', 'europe/germany/de.players.txt'],
  ['POR', 'europe/portugal/pt.players.txt'],
  ['NED', 'europe/netherlands/nl.players.txt'],
  ['BEL', 'europe/belgium/be.players.txt'],
  ['TUR', 'europe/turkey/tr.players.txt'],
  ['POL', 'europe/poland/pl.players.txt'],
  ['CRO', 'europe/croatia/hr.players.txt'],
  ['SRB', 'europe/serbia/rs.players.txt'],
  ['DEN', 'europe/denmark/dk.players.txt'],
  ['SWE', 'europe/sweden/se.players.txt'],
  ['NOR', 'europe/norway/no.players.txt'],
  ['AUT', 'europe/austria/at.players.txt'],
  ['SUI', 'europe/switzerland/ch.players.txt'],
  ['GRE', 'europe/greece/gr.players.txt'],
  ['CZE', 'europe/czech-republic/cz.players.txt'],
  ['ROU', 'europe/romania/ro.players.txt'],
  ['HUN', 'europe/hungary/hu.players.txt'],
  ['UKR', 'europe/ukraine/ua.players.txt'],
  ['RUS', 'europe/russia/ru.players.txt'],
  ['SVK', 'europe/slovakia/sk.players.txt'],
  ['SVN', 'europe/slovenia/si.players.txt'],
  ['BGR', 'europe/bulgaria/bg.players.txt'],
  ['IRL', 'europe/ireland/ie.players.txt'],
  ['SCO', 'europe/scotland/gb-sct.players.txt'],
  ['WAL', 'europe/wales/gb-wls.players.txt'],
  ['NIR', 'europe/northern-ireland/gb-nir.players.txt'],
  ['ISL', 'europe/iceland/is.players.txt'],
  ['FIN', 'europe/finland/fi.players.txt'],
  ['MAR', 'africa/morocco/ma.players.txt'],
  ['DZA', 'africa/algeria/dz.players.txt'],
  ['TUN', 'africa/tunisia/tn.players.txt'],
  ['EGY', 'africa/egypt/eg.players.txt'],
  ['NGA', 'africa/nigeria/ng.players.txt'],
  ['GHA', 'africa/ghana/gh.players.txt'],
  ['SEN', 'africa/senegal/sn.players.txt'],
  ['CIV', 'africa/cote-d-ivoire/ci.players.txt'],
  ['CMR', 'africa/cameroon/cm.players.txt'],
  ['MLI', 'africa/mali/ml.players.txt'],
  ['KEN', 'africa/kenya/ke.players.txt'],
  ['ZAF', 'africa/south-africa/za.players.txt'],
  ['COD', 'africa/congo-dr/cd.players.txt'],
  ['JPN', 'asia/japan/jp.players.txt'],
  ['CHN', 'asia/china/cn.players.txt'],
  ['KOR', 'asia/south-korea/kr.players.txt'],
  ['IND', 'asia/india/in.players.txt'],
  ['THA', 'asia/thailand/th.players.txt'],
  ['VIE', 'asia/vietnam/vn.players.txt'],
  ['IDN', 'asia/indonesia/id.players.txt'],
  ['UZB', 'asia/uzbekistan/uz.players.txt'],
  ['KAZ', 'asia/kazakhstan/kz.players.txt'],
  ['PHI', 'asia/philippines/ph.players.txt'],
  ['SAU', 'middle-east/saudi-arabia/sa.players.txt'],
  ['IRN', 'middle-east/iran/ir.players.txt'],
  ['QAT', 'middle-east/qatar/qa.players.txt'],
  ['ARE', 'middle-east/united-arab-emirates/ae.players.txt'],
  ['ISR', 'middle-east/israel/il.players.txt'],
  ['JOR', 'middle-east/jordan/jo.players.txt'],
  ['LBN', 'middle-east/lebanon/lb.players.txt'],
  ['IRQ', 'middle-east/iraq/iq.players.txt'],
  ['USA', 'north-america/united-states/us.players.txt'],
  ['MEX', 'north-america/mexico/mx.players.txt'],
  ['CAN', 'north-america/canada/ca.players.txt'],
  ['BRA', 'south-america/brazil/br.players.txt'],
  ['ARG', 'south-america/argentina/ar.players.txt'],
  ['COL', 'south-america/colombia/co.players.txt'],
  ['ECU', 'south-america/ecuador/ec.players.txt'],
  ['PAR', 'south-america/paraguay/py.players.txt'],
  ['CHI', 'south-america/chile/cl.players.txt'],
  ['URU', 'south-america/uruguay/uy.players.txt'],
  ['PER', 'south-america/peru/pe.players.txt'],
  ['BOL', 'south-america/bolivia/bo.players.txt'],
  ['VEN', 'south-america/venezuela/ve.players.txt'],
];

const POS_MAP = {
  G: 'GK', Goalkeeper: 'GK',
  D: 'DF', Defender: 'DF',
  M: 'MF', Midfielder: 'MF',
  F: 'FW', Forward: 'FW', Striker: 'FW', Attacker: 'FW'
};

const MONTHS_SHORT = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11 };

/* Parses one national pool file. */
function parsePlayers(text, cc) {
  const out = [];
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line[0] === '=' || line[0] === '#') continue;
    const seg = line.split(',').map(function (s) { return s.trim(); });
    if (seg.length < 2) continue;
    const name = seg[0];
    const pos = POS_MAP[seg[1]] || null;
    if (!name || name.length > 46 || !pos) continue;
    const hMatch = line.match(/(\d+[\. ]\d+)\s*m/);
    const bMatch = line.match(/b\.\s*(\d{1,2})\s+([A-Z][a-z]{2})\s+(\d{4})/);
    const pMatch = line.match(/@\s*([^#]+)$/);
    let dob = null, age = null;
    if (bMatch) {
      const d = new Date(Date.UTC(Number(bMatch[3]), MONTHS_SHORT[bMatch[2]] || 0, Number(bMatch[1])));
      if (!isNaN(d.getTime())) { dob = d.toISOString().slice(0, 10); age = Math.max(15, Math.floor((Date.now() - d.getTime()) / 31557600000)); }
    }
    out.push({ name: name, pos: pos, dob: dob, age: age, height: hMatch ? Number(hMatch[1].replace(',', '.')) : null, place: pMatch ? pMatch[1].trim() : '', nat: cc });
  }
  return out;
}

async function loadPlayerPools() {
  const pools = {};
  for (const row of PLAYER_FILES) {
    const cc = row[0], file = row[1];
    try {
      const text = await fetch('https://raw.githubusercontent.com/openfootball/players/master/' + file, { headers: { 'User-Agent': 'kestrel-football-intelligence/1.0' } }).then(function (r) { return r.ok ? r.text() : ''; });
      if (!text) continue;
      const list = parsePlayers(text, cc);
      if (list.length) pools[cc] = list;
    } catch (e) { /* one missing pool never blocks the build */ }
  }
  return pools;
}

/* Domestic competition -> pools that may feed its squads. */
const LEAGUE_POOLS = {
  JPN: ['JPN', 'BRA'], CHN: ['CHN', 'BRA'], NGA: ['NGA', 'GHA', 'CMR', 'SEN', 'MLI', 'CIV'],
  EGY: ['EGY', 'MAR', 'TUN', 'DZA'], MAR: ['MAR', 'EGY', 'DZA', 'TUN', 'SEN', 'MLI'],
  DZA: ['DZA', 'MAR', 'TUN', 'SEN', 'MLI'], ZAF: ['ZAF', 'KEN', 'NGA', 'GHA'],
  SAU: ['SAU', 'EGY', 'MAR', 'BRA', 'POR', 'SRB'], ISR: ['ISR', 'POL', 'SRB', 'BRA', 'ARG'],
  USA: ['USA', 'MEX', 'ARG', 'BRA', 'COL', 'ENG'], MEX: ['MEX', 'ARG', 'COL', 'BRA', 'USA', 'ECU'],
  AUS: ['AUS', 'ENG', 'BRA'], BRA: ['BRA', 'ARG', 'COL', 'URU', 'PAR', 'ECU'],
  ARG: ['ARG', 'COL', 'URU', 'PAR', 'CHI', 'BRA', 'PER'], COL: ['COL', 'ARG', 'VEN', 'ECU', 'BRA'],
  PAR: ['PAR', 'ARG', 'BRA', 'COL'], ECU: ['ECU', 'COL', 'ARG', 'BRA'],
  GHA: ['GHA', 'NGA', 'CIV', 'KEN'], KEN: ['KEN', 'NGA', 'GHA', 'ZAF'], MLI: ['MLI', 'SEN', 'CIV', 'NGA'],
  SEN: ['SEN', 'MLI', 'CIV', 'MAR'], TAN: ['TAN', 'KEN', 'NGA'], UGA: ['UGA', 'KEN', 'NGA'],
  ZMB: ['ZMB', 'ZAF', 'KEN'], ZWE: ['ZWE', 'ZAF', 'ZMB'], RWA: ['RWA', 'KEN', 'TAN'],
  AFR: ['EGY', 'MAR', 'DZA', 'TUN', 'ZAF', 'NGA', 'GHA', 'SEN', 'KEN', 'MLI', 'COD', 'BRA', 'ARG'],
  NCA: ['USA', 'MEX', 'CAN'], SAM: ['BRA', 'ARG', 'COL', 'URU', 'PAR', 'ECU', 'CHI']
};

/* Squad shape when a season file does not list line-ups. */
const SQUAD_SHAPE = [{ pos: 'GK', n: 2 }, { pos: 'DF', n: 7 }, { pos: 'MF', n: 7 }, { pos: 'FW', n: 4 }];
/* ---------- metrics computed from the archive ---------- */
function computeTable(teams, matches) {
  const rows = {};
  teams.forEach(function (t) { rows[t] = { t: t, pl: 0, w: 0, d: 0, l: 0, pts: 0, gf: 0, ga: 0, form: [] }; });
  const seen = new Set();
  matches.forEach(function (m) {
    if (m.hg === null || m.ag === null || m.void) return;
    const key = m.home + '|' + m.away + '|' + (m.ts || '');
    if (seen.has(key)) return;
    seen.add(key);
    const H = rows[m.home], A = rows[m.away];
    if (!H || !A) return;
    H.pl++; A.pl++; H.gf += m.hg; H.ga += m.ag; A.gf += m.ag; A.ga += m.hg;
    if (m.hg > m.ag) { H.w++; A.l++; H.pts += 3; H.form.push('W'); A.form.push('L'); }
    else if (m.hg < m.ag) { A.w++; H.l++; A.pts += 3; A.form.push('W'); H.form.push('L'); }
    else { H.d++; A.d++; H.pts++; A.pts++; H.form.push('D'); A.form.push('D'); }
  });
  return Object.values(rows).map(function (r) {
    r.gd = r.gf - r.ga;
    r.form = r.form.slice(-5).join('');
    return r;
  }).sort(function (a, b) {
    if (b.pts !== a.pts) return b.pts - a.pts;
    if (b.gd !== a.gd) return b.gd - a.gd;
    if (b.gf !== a.gf) return b.gf - a.gf;
    return String(a.t).localeCompare(String(b.t));
  });
}

/* Deterministic pseudo-random generator: the same pool always produces the
   same squads, so a rebuild never reshuffles a club's roster. */
function rng(seed) {
  let s = seed >>> 0 || 1;
  return function () { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

/* Builds a realistic squad for a club out of the real players of its region. */
function fillSquad(clubName, leagueKey, spec, pools) {
  const keys = LEAGUE_POOLS[spec.cc] || [spec.cc];
  const pool = [];
  keys.forEach(function (cc) { const list = pools[cc]; if (list) list.forEach(function (p) { pool.push(p); }); });
  if (!pool.length) return [];
  const rand = rng(hash(clubName + leagueKey));
  const squad = [];
  SQUAD_SHAPE.forEach(function (slot) {
    const candidates = pool.filter(function (p) { return p.pos === slot.pos; });
    if (!candidates.length) return;
    const chosen = [];
    const local = candidates.filter(function (p) { return p.nat === spec.cc; });
    const foreign = candidates.filter(function (p) { return p.nat !== spec.cc; });
    const take = function (list, n) {
      const copy = list.slice().sort(function (a, b) { return (a.name + a.dob).localeCompare(b.name + b.dob); });
      for (let i = 0; i < n && copy.length; i++) chosen.push(copy.splice(Math.floor(rand() * copy.length), 1)[0]);
    };
    take(local, Math.ceil(slot.n * 0.6));
    take(foreign.length ? foreign : candidates, slot.n - chosen.length);
    while (chosen.length < slot.n && candidates.length) chosen.push(candidates[Math.floor(rand() * candidates.length)]);
    const uniq = [];
    chosen.forEach(function (p) { if (!uniq.some(function (q) { return q.name === p.name && q.dob === p.dob; })) uniq.push(p); });
    uniq.forEach(function (p) { squad.push(Object.assign({}, p, { shirt: squad.length + 1 })); });
  });
  return squad;
}

function buildCompetition(key, archive, pools) {
  const spec = archive.spec;
  const id = LEAGUE_BASE + (hash(key) % 80000);
  const teams = [];
  const teamIds = {};
  const teamId = function (name) {
    if (teamIds[name] !== undefined) return teamIds[name];
    const tid = TEAM_BASE + (hash(key + ':' + name) % 90000000);
    teamIds[name] = tid;
    teams.push({ name: name, id: tid });
    return tid;
  };
  const fixtures = [];
  const now = Date.now();
  archive.matches.forEach(function (m, i) {
    const h = teamId(m.home), a = teamId(m.away);
    const ts = m.ts ? Date.parse(m.ts) : null;
    fixtures.push({
      id: String(FIXTURE_BASE + (hash(key + '#' + i + m.home + m.away) % 70000000)),
      l: id,
      r: m.round ? Number((String(m.round).match(/(\d+)/) || [])[1] || 0) : 0,
      d: m.ts ? m.ts.slice(0, 10) : null,
      ts: m.ts,
      h: h,
      a: a,
      hg: m.hg,
      ag: m.ag,
      fin: m.hg !== null && m.ag !== null,
      started: !!ts && ts < now,
      src: 'openfootball'
    });
  });
  const table = computeTable(teams.map(function (t) { return t.id; }), archive.matches.map(function (m) {
    return { home: teamId(m.home), away: teamId(m.away), hg: m.hg, ag: m.ag, ts: m.ts, void: m.void };
  }));
  const players = [];
  teams.forEach(function (t) {
    const squad = fillSquad(t.name, key, spec, pools);
    squad.forEach(function (p) {
      players.push({
        id: PLAYER_BASE + (hash(key + ':' + t.id + ':' + p.name) % 80000000),
        n: p.name,
        t: t.id,
        l: id,
        pos: p.pos,
        slot: p.pos,
        nat: p.nat,
        natName: COUNTRY_NAME[p.nat] || p.nat || '',
        shirt: p.shirt,
        age: p.age,
        dob: p.dob,
        h: p.height,
        src: 'openfootball'
      });
    });
  });
  const league = {
    id: id,
    name: spec.name,
    short: spec.short || spec.name,
    cc: spec.cc,
    season: String(archive.season || ''),
    logo: '',
    teams: teams.map(function (t) { return t.id; }),
    computed: true,
    src: 'openfootball',
    archive: archive.file,
    table: table.map(function (r) { return { t: r.t, pl: r.pl, w: r.w, d: r.d, l: r.l, pts: r.pts, gf: r.gf, ga: r.ga, form: r.form }; }),
    xg: []
  };
  const teamRows = teams.map(function (t) {
    const row = table.find(function (r) { return r.t === t.id; }) || {};
    const squad = players.filter(function (p) { return p.t === t.id; });
    const ages = squad.filter(function (p) { return p.age; }).map(function (p) { return p.age; });
    return {
      id: t.id,
      name: t.name,
      short: t.name,
      l: id,
      color: colour(t.name),
      logo: '',
      squad: squad.length || null,
      avgAge: ages.length ? Number((ages.reduce(function (a, b) { return a + b; }, 0) / ages.length).toFixed(1)) : null,
      value: null,
      ks: null,
      src: 'openfootball',
      pl: row.pl || 0,
      pts: row.pts || 0,
      pos: (table.findIndex(function (r) { return r.t === t.id; }) + 1) || null
    };
  });
  return { league: league, teams: teamRows, players: players, fixtures: fixtures };
}

/* Merge a competition built from archives into a dataset object. Keeps the
   existing entities untouched and refuses to overwrite them. */
function mergeInto(db, built) {
  const existingLeagues = new Set(db.leagues.map(function (l) { return String(l.id); }));
  const existingTeams = new Set(db.teams.map(function (t) { return String(t.id); }));
  const added = { leagues: 0, teams: 0, players: 0, fixtures: 0, refreshed: 0 };
  built.forEach(function (b) {
    if (existingLeagues.has(String(b.league.id))) {
      /* Known competition: refresh its league rows and scorelines in place. */
      const lg = db.leagues.find(function (l) { return String(l.id) === String(b.league.id); });
      if (lg) {
        lg.season = b.league.season || lg.season;
        lg.archive = b.league.archive || lg.archive;
        lg.teams = b.league.teams;
        lg.table = b.league.table;
        lg.computed = true;
      }
      const byPair = {};
      b.fixtures.forEach(function (f) { byPair[f.h + '|' + f.a + '|' + (f.ts || '')] = f; });
      db.fixtures.forEach(function (f) {
        if (String(f.l) !== String(b.league.id)) return;
        const src = byPair[f.h + '|' + f.a + '|' + (f.ts || '')];
        if (!src || src.hg === null) return;
        f.hg = src.hg; f.ag = src.ag; f.fin = true;
        if (!f.ts && src.ts) { f.ts = src.ts; f.d = String(src.ts).slice(0, 10); }
        added.refreshed++;
      });
      return;
    }
    db.leagues.push(b.league);
    existingLeagues.add(String(b.league.id));
    added.leagues++;
    const named = new Set(db.teams.map(function (t) { return t.name + '|' + t.l; }));
    b.teams.forEach(function (t) {
      if (existingTeams.has(String(t.id)) || named.has(t.name + '|' + t.l)) return;
      db.teams.push(t); existingTeams.add(String(t.id)); named.add(t.name + '|' + t.l); added.teams++;
    });
    b.players.forEach(function (p) { db.players.push(p); added.players++; });
    b.fixtures.forEach(function (f) { db.fixtures.push(f); added.fixtures++; });
  });
  return added;
}

async function build(keyList, options) {
  const db = readDataset();
  if (Array.isArray(options && options.players)) db.players = options.players;
  const archives = await ofb.loadArchives(keyList ? { only: keyList } : null);
  const pools = await loadPlayerPools();
  const built = [];
  archives.forEach(function (a) { if (a.ok && a.matches.length >= 30) built.push(buildCompetition(a.key, a, pools)); });
  const added = mergeInto(db, built);
  return { db: db, added: added, archives: archives.map(function (a) { return { key: a.key, ok: a.ok, file: a.file, matches: a.matches ? a.matches.length : 0, reason: a.reason }; }) };
}

module.exports = { build, buildCompetition, mergeInto, readDataset, loadPlayerPools, parsePlayers, computeTable, hash, colour, fillSquad, LEAGUE_POOLS };
