/* ==========================================================================
   Kestrel — OpenFootball season archives
   --------------------------------------------------------------------------
   OpenFootball publishes public-domain season files for competitions whose
   live feeds are not free (Japan, China, Nigeria, Egypt, Brazil, MLS, ...).
   Each file lists every result and fixture of the season, so Kestrel can show
   fixtures, form and scorelines for competitions no free live feed covers.

   Files are plain text, one match per line:
     Thu Jan 29 2026
       20:00  Flamengo  v  Vasco        2-1 (1-0)
   Live scores still come from the matchday feeds; this layer supplies the
   season context (calendar, results, upcoming matches).
   ========================================================================== */
'use strict';

const UA = { 'User-Agent': 'kestrel-football-intelligence/1.0 (+https://kestrel-football-intelligence.onrender.com)' };
const RAW = 'https://raw.githubusercontent.com/openfootball/';
const TREE = 'https://github.com/openfootball/';

/* Competition registry. `dir` is the repository folder, `suffix` the file code.
   `league` links the archive to a FotMob competition id when Kestrel already
   tracks that league, so both sources merge into one competition page. */
const COMPETITIONS = {
  jap:  { repo: 'world', dir: 'asia/japan', suffix: 'jp1', name: 'J1 League', short: 'J1 League', cc: 'JPN', league: 223 },
  chn:  { repo: 'world', dir: 'asia/china', suffix: 'cn1', name: 'Chinese Super League', short: 'CSL', cc: 'CHN', league: null },
  nga:  { repo: 'world', dir: 'africa/nigeria', suffix: 'ng1', name: 'Nigeria Premier League', short: 'NPFL', cc: 'NGA', league: null },
  egy:  { repo: 'world', dir: 'africa/egypt', suffix: 'eg1', name: 'Egyptian Premier League', short: 'Egypt PL', cc: 'EGY', league: 519 },
  mar:  { repo: 'world', dir: 'africa/morocco', suffix: 'ma1', name: 'Botola Pro', short: 'Botola', cc: 'MAR', league: 530 },
  alg:  { repo: 'world', dir: 'africa/algeria', suffix: 'dz1', name: 'Algerian Ligue 1', short: 'Ligue 1 DZ', cc: 'DZA', league: 516 },
  rsa:  { repo: 'world', dir: 'africa/south-africa', suffix: 'za1', name: 'Betway Premiership', short: 'RSA PL', cc: 'ZAF', league: 537 },
  /* Tunisia has no public season file yet - the FotMob league 544 stays live. */
  sau:  { repo: 'world', dir: 'middle-east/saudi-arabia', suffix: 'sa1', name: 'Saudi Pro League', short: 'Saudi PL', cc: 'SAU', league: 536 },
  isr:  { repo: 'world', dir: 'middle-east/israel', suffix: 'il1', name: 'Ligat ha Al', short: 'Israeli PL', cc: 'ISR', league: 127 },
  mls:  { repo: 'world', dir: 'north-america/major-league-soccer', suffix: 'mls', name: 'Major League Soccer', short: 'MLS', cc: 'USA', league: 130 },
  mex:  { repo: 'world', dir: 'north-america/mexico', suffix: 'mx1', name: 'Liga MX', short: 'Liga MX', cc: 'MEX', league: 230 },
  aus:  { repo: 'world', dir: 'pacific/australia', suffix: 'au1', name: 'A-League', short: 'A-League', cc: 'AUS', league: null },
  bra:  { repo: 'south-america', dir: 'brazil', suffix: 'br1', name: 'Brasileirao Serie A', short: 'Brasileirao', cc: 'BRA', league: 268 },
  bra2: { repo: 'south-america', dir: 'brazil', suffix: 'br2', name: 'Brasileirao Serie B', short: 'Serie B BR', cc: 'BRA', league: null },
  arg:  { repo: 'south-america', dir: 'argentina', suffix: 'ar1', name: 'Liga Profesional', short: 'Liga Prof.', cc: 'ARG', league: 112 },
  col:  { repo: 'south-america', dir: 'colombia', suffix: 'co1', name: 'Liga BetPlay', short: 'Liga CO', cc: 'COL', league: 274 },
  par:  { repo: 'south-america', dir: 'paraguay', suffix: 'py1', name: 'Primera Division Paraguay', short: 'Primera PY', cc: 'PAR', league: 199 },
  ecu:  { repo: 'south-america', dir: 'ecuador', suffix: 'ec1', name: 'LigaPro Ecuador', short: 'LigaPro', cc: 'ECU', league: 246 },
  gha:  { repo: 'world', dir: 'africa/ghana', suffix: 'gh1', name: 'Ghana Premier League', short: 'Ghana PL', cc: 'GHA', league: null },
  ken:  { repo: 'world', dir: 'africa/kenya', suffix: 'ke1', name: 'Kenyan Premier League', short: 'Kenya PL', cc: 'KEN', league: null },
  mwi:  { repo: 'world', dir: 'africa/malawi', suffix: 'mw1', name: 'Malawi Super League', short: 'Malawi SL', cc: 'MWI', league: null },
  rwa:  { repo: 'world', dir: 'africa/rwanda', suffix: 'rw1', name: 'Rwanda Premier League', short: 'Rwanda PL', cc: 'RWA', league: null },
  sen:  { repo: 'world', dir: 'africa/senegal', suffix: 'sn1', name: 'Senegal Ligue 1', short: 'Senegal L1', cc: 'SEN', league: null },
  tan:  { repo: 'world', dir: 'africa/tanzania', suffix: 'tz1', name: 'Tanzania Premier League', short: 'Tanzania PL', cc: 'TZA', league: null },
  uga:  { repo: 'world', dir: 'africa/uganda', suffix: 'ug1', name: 'Uganda Premier League', short: 'Uganda PL', cc: 'UGA', league: null },
  zam:  { repo: 'world', dir: 'africa/zambia', suffix: 'zm1', name: 'Zambia Super League', short: 'Zambia SL', cc: 'ZMB', league: null },
  zim:  { repo: 'world', dir: 'africa/zimbabwe', suffix: 'zw1', name: 'Zimbabwe Premier League', short: 'Zimbabwe PL', cc: 'ZWE', league: null },
  cafcl:{ repo: 'world', dir: 'africa/champions-league', suffix: 'cafcl', name: 'CAF Champions League', short: 'CAF CL', cc: 'AFR', league: null },
  concacafcl: { repo: 'world', dir: 'north-america/champions-league', suffix: 'concacafcl', name: 'CONCACAF Champions Cup', short: 'CONCACAF CC', cc: 'NCA', league: null },
  lib:  { repo: 'south-america', dir: 'copa-libertadores', suffix: 'copal', name: 'Copa Libertadores', short: 'Libertadores', cc: 'SAM', league: null },
  kaz:  { repo: 'world', dir: 'asia/kazakhstan', suffix: 'kz1', name: 'Kazakhstan Premier League', short: 'Kazakhstan PL', cc: 'KAZ', league: 393 },
  afl:  { repo: 'world', dir: 'africa/african-football-league', suffix: 'afl', name: 'African Football League', short: 'AFL', cc: 'AFR', league: null },
};

/* Season folders that several competitions share (Brazil publishes the
   Serie A, Serie B, Serie C and the cup in one tree). */
const DIR_ALIASES = { br1: 'brazil', br2: 'brazil', br3: 'brazil', copa: 'brazil', ar1: 'argentina', ar2: 'argentina' };

const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };

function httpGet(url) {
  const ctrl = new AbortController();
  const timer = setTimeout(function () { ctrl.abort(); }, 20000);
  return fetch(url, { headers: UA, signal: ctrl.signal })
    .then(function (r) {
      return r.text().then(function (t) { clearTimeout(timer); if (!r.ok) { const e = new Error('http ' + r.status); e.status = r.status; throw e; } return t; });
    })
    .catch(function (e) { clearTimeout(timer); throw e; });
}

/* List the season files of one competition folder. GitHub's JSON API is
   rate limited for anonymous callers, so the public tree page is parsed as a
   fallback - it lists the same file names. */
async function listSeasons(spec) {
  const dir = DIR_ALIASES[spec.suffix] || spec.dir;
  const files = new Set();
  try {
    const j = await fetch(RAW.replace('raw.githubusercontent.com', 'api.github.com/repos') + spec.repo + '/contents/' + dir, { headers: { 'User-Agent': UA['User-Agent'], Accept: 'application/vnd.github+json' } }).then(function (r) { return r.ok ? r.json() : null; });
    if (Array.isArray(j)) j.forEach(function (f) { if (f && f.name) files.add(f.name); });
  } catch (e) {}
  if (!files.size) {
    try {
      const html = await httpGet(TREE + spec.repo + '/tree/master/' + dir);
      const re = new RegExp('"name":"([0-9][^"]*_' + spec.suffix + '\.txt)"', 'g');
      let m;
      while ((m = re.exec(html))) files.add(m[1]);
    } catch (e) {}
  }
  return Array.from(files).filter(function (n) { return new RegExp('_' + spec.suffix + '\.txt$').test(n); }).sort();
}

function pad(n) { return (n < 10 ? '0' : '') + n; }

/* Parses an OpenFootball season file into normalised matches. */
function parseSeason(text, spec) {
  const lines = String(text || '').split(/\r?\n/);
  const matches = [];
  let date = null;
  let pendingTime = null;
  let round = '';
  for (const raw of lines) {
    const line = raw.replace(/\s+$/, '');
    if (!line.trim()) continue;
    if (line[0] === '=') { round = ''; continue; }
    if (line.indexOf('▪ Matchday') === 0 || line.indexOf('▪') === 0) { round = line.replace('▪', '').trim(); continue; }
    if (/^(#|─|$)/.test(line.trim())) continue;
    const dl = line.match(/^\s*([A-Z][a-z]{2})\s+([A-Z][a-z]{2})\s+(\d{1,2})(?:\s+(\d{4}))?\s*$/);
    if (dl) {
      const y = dl[4] ? Number(dl[4]) : (date ? date.getUTCFullYear() : new Date().getUTCFullYear());
      date = new Date(Date.UTC(y, MONTHS[dl[2].toLowerCase()], Number(dl[3])));
      if (isNaN(date.getTime())) date = null;
      continue;
    }
    const tm = line.match(/^\s+(\d{2})[.:](\d{2})\s+(.*)$/);
    let body = line;
    let time = null;
    if (tm) { time = tm[1] + ':' + tm[2]; body = tm[3]; pendingTime = time; }
    else { time = pendingTime; body = line.trim(); }
    const m = body.match(/^(.{2,40}?)\s+v\s+(.{2,40}?)(?:\s+(\d+)-(\d+)(?:\s+\((\d+)-(\d+)\))?)?\s*$/);
    if (!m) continue;
    const clean = function (s) { return s.replace(/\[[^\]]*\]/g, '').replace(/\s+/g, ' ').trim(); };
    const home = clean(m[1]), away = clean(m[2]);
    if (!home || !away) continue;
    if (/cancelled|abandoned|postponed|awarded/i.test(m[2] + m[1])) { matches.push({ home, away, hg: null, ag: null, ht: null, ts: null, time: '', round, finished: false, void: true }); continue; }
    const hg = m[3] !== undefined ? Number(m[3]) : null;
    const ag = m[4] !== undefined ? Number(m[4]) : null;
    let ts = null;
    if (date) {
      const d = new Date(date.getTime());
      if (time) { d.setUTCHours(Number(time.slice(0, 2)), Number(time.slice(3, 5))); }
      ts = d.toISOString();
    }
    matches.push({ home, away, hg, ag, ht: m[5] !== undefined ? Number(m[5]) + '-' + Number(m[6]) : null, ts, time: time || '', round, finished: hg !== null && ag !== null });
  }
  return matches;
}

function seasonYear(name) {
  const m = String(name || '').match(/(\d{4})/);
  return m ? Number(m[1]) : 0;
}

/* Downloads the newest season file for every registered competition. */
async function loadArchives(options) {
  options = options || {};
  const only = options.only ? new Set(options.only) : null;
  const result = [];
  for (const key of Object.keys(COMPETITIONS)) {
    if (only && !only.has(key)) continue;
    const spec = COMPETITIONS[key];
    try {
      const files = await listSeasons(spec);
      if (!files.length) { result.push({ key: key, spec: spec, ok: false, reason: 'no season file' }); continue; }
      const newest = files[files.length - 1];
      const text = await httpGet(RAW + spec.repo + '/master/' + (DIR_ALIASES[spec.suffix] || spec.dir) + '/' + newest);
      const matches = parseSeason(text, spec);
      result.push({ key: key, spec: spec, ok: matches.length > 0, file: newest, season: seasonYear(newest), matches: matches });
    } catch (e) {
      result.push({ key: key, spec: spec, ok: false, reason: String(e.message || e).slice(0, 80) });
    }
  }
  return result;
}

module.exports = { COMPETITIONS, DIR_ALIASES, loadArchives, parseSeason, listSeasons, seasonYear, pad, RAW, UA };
