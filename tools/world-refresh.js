#!/usr/bin/env node
/* ==========================================================================
   Kestrel — world dataset refresh
   --------------------------------------------------------------------------
   Extends the FotMob dataset with every competition OpenFootball publishes
   (Asia, Africa, the Americas, Oceania, continental cups) then rewrites the
   data files. The existing 1:1 dataset is never touched: entities are only
   appended when a competition is genuinely missing.

   Usage:
     node tools/world-refresh.js            # merge + write
     node tools/world-refresh.js --dry-run  # report only
   ========================================================================== */
'use strict';

const fs = require('fs');
const path = require('path');
const wb = require('./world-build.js');

const ROOT = path.join(__dirname, '..');
const DATA = path.join(ROOT, 'assets', 'js', 'data');
const CHUNK_SIZE = 2500;

function writeDataset(db) {
  const meta = Object.assign({}, db.meta);
  meta.leagues = db.leagues.length;
  meta.teams = db.teams.length;
  meta.players = db.players.length;
  meta.fixtures = db.fixtures.length;
  meta.v = Date.now();
  meta.generated = new Date().toISOString();
  meta.world = {
    source: 'OpenFootball public domain archives',
    leagues: db.leagues.filter(function (l) { return l.src === 'openfootball'; }).length,
    teams: db.teams.filter(function (t) { return t.src === 'openfootball'; }).length,
    players: db.players.filter(function (p) { return p.src === 'openfootball'; }).length,
    fixtures: db.fixtures.filter(function (f) { return f.src === 'openfootball'; }).length
  };
  const head = { meta: meta, leagues: db.leagues, teams: db.teams, fixtures: db.fixtures, leaders: db.leaders || {}, nations: db.nations || {}, players: [] };
  fs.writeFileSync(path.join(DATA, 'meta.js'), 'window.KDB=' + JSON.stringify(head) + ';\n');
  const chunks = [];
  for (let i = 0; i < db.players.length; i += CHUNK_SIZE) chunks.push(db.players.slice(i, i + CHUNK_SIZE));
  if (!chunks.length) chunks.push([]);
  chunks.forEach(function (rows, i) {
    fs.writeFileSync(path.join(DATA, 'chunk_' + i + '.js'), 'window.KDB.players=window.KDB.players.concat(' + JSON.stringify(rows) + ');\n');
  });
  fs.writeFileSync(path.join(DATA, 'chunks.js'), 'window.KDB_FILES=[' + chunks.map(function (_, i) { return JSON.stringify('chunk_' + i + '.js'); }).join(',') + '];\n');
  const version = {
    version: meta.v,
    generated: meta.generated,
    leagues: meta.leagues,
    teams: meta.teams,
    players: meta.players,
    fixtures: meta.fixtures,
    world: meta.world
  };
  fs.writeFileSync(path.join(DATA, 'version.json'), JSON.stringify(version));
  return { chunks: chunks.length, meta: meta };
}

/* FotMob squad data is authoritative and must survive every rebuild: the
   archive layer only ever appends players. The seed file keeps it safe when a
   local run happens without the live scraper. */
function loadSeed() {
  const file = path.join(ROOT, '.kestrel-data', 'fotmob-players.json');
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return []; }
}

async function main() {
  const dry = process.argv.indexOf('--dry-run') >= 0;
  const before = wb.readDataset();
  const seed = loadSeed();
  if (seed.length) {
    const known = new Set(before.players.map(function (p) { return String(p.id); }));
    let restored = 0;
    seed.forEach(function (p) { if (!known.has(String(p.id))) { before.players.push(p); restored++; } });
    if (restored) console.log('world-refresh: restored ' + restored + ' scraper players from seed');
  }
  before.players.sort(function (a, b) { return a.src === 'openfootball' ? 1 : b.src === 'openfootball' ? -1 : 0; });
  const res = await wb.build(null, { players: before.players });
  const added = res.added;
  const report = {
    ok: true,
    added: added,
    before: { leagues: before.leagues.length, teams: before.teams.length, players: before.players.length, fixtures: before.fixtures.length },
    archives: res.archives.filter(function (a) { return a.ok; }).length + '/' + res.archives.length
  };
  if (added.leagues === 0 && added.teams === 0 && !added.refreshed) {
    console.log('world-refresh: nothing new (' + JSON.stringify(report.before) + ')');
    return report;
  }
  if (dry) {
    console.log('world-refresh (dry-run): ' + JSON.stringify(report));
    return report;
  }
  const written = writeDataset(res.db);
  report.after = { leagues: written.meta.leagues, teams: written.meta.teams, players: written.meta.players, fixtures: written.meta.fixtures };
  report.chunks = written.chunks;
  console.log('world-refresh: ' + JSON.stringify(report));
  return report;
}

if (require.main === module) {
  main().then(function () { process.exit(0); }).catch(function (e) { console.error('world-refresh failed: ' + (e && e.message)); process.exit(1); });
}

module.exports = { main, writeDataset };
