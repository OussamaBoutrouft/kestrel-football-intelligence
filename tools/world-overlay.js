#!/usr/bin/env node
/* ==========================================================================
   Kestrel — archive overlay
   --------------------------------------------------------------------------
   The season archives are continuously updated by the community: published
   scorelines, postponed matches, new rounds. This script picks the playable
   fixtures of the competitions Kestrel builds from those archives, compares
   them with the archive source and writes only what changed into
   assets/js/data/live-overlay.js. The UI applies that overlay on top of the
   main dataset, so scores refresh without ever rewriting the cache-breaking
   dataset.

   Chunked requests keep memory bounded even with ~8k fixtures.
   ========================================================================== */
'use strict';

const fs = require('fs');
const path = require('path');
const wb = require('./world-build.js');
const ofb = require('./openfootball.js');

const ROOT = path.join(__dirname, '..');
const DATA = path.join(ROOT, 'assets', 'js', 'data');
const OVERLAY = path.join(DATA, 'live-overlay.js');
const UA = { 'User-Agent': 'kestrel-football-intelligence/1.0' };

async function download(spec) {
  const files = await ofb.listSeasons(spec);
  if (!files.length) return null;
  const newest = files[files.length - 1];
  const text = await fetch('https://raw.githubusercontent.com/openfootball/' + spec.repo + '/master/' + spec.dir + '/' + newest, { headers: UA }).then(function (r) { return r.ok ? r.text() : ''; });
  if (!text) return null;
  return { file: newest, matches: ofb.parseSeason(text, spec) };
}

function key(home, away, ts) { return (home + '|' + away + '|' + (ts || '')).toLowerCase(); }

async function main() {
  const db = wb.readDataset();
  const leagues = db.leagues.filter(function (l) { return l.src === 'openfootball' && l.archive; });
  const teamById = {};
  db.teams.forEach(function (t) { teamById[t.id] = t; });
  const byLeague = {};
  db.fixtures.forEach(function (f) {
    const l = db.leagues.find(function (x) { return x.id === f.l; });
    if (!l || l.src !== 'openfootball') return;
    (byLeague[f.l] = byLeague[f.l] || []).push(f);
  });
  const updates = {};
  const leaguesMeta = {};
  let scanned = 0, changed = 0;
  for (let i = 0; i < leagues.length; i += 6) {
    const batch = leagues.slice(i, i + 6);
    const results = await Promise.all(batch.map(function (lg) {
      const keyOf = Object.keys(ofb.COMPETITIONS).find(function (k) {
        const spec = ofb.COMPETITIONS[k];
        return 'openfootball' === lg.src && spec.name === lg.name && spec.cc === lg.cc;
      });
      return keyOf ? download(ofb.COMPETITIONS[keyOf]).catch(function () { return null; }) : null;
    }));
    results.forEach(function (res, j) {
      const lg = batch[j];
      if (!res) return;
      leaguesMeta[lg.id] = { archive: res.file, season: String(res.file).slice(0, 4) };
      const index = {};
      res.matches.forEach(function (m) { index[key(m.home, m.away, null)] = m; index[key(m.home, m.away, m.ts)] = m; });
      (byLeague[lg.id] || []).forEach(function (f) {
        scanned++;
        const home = teamById[f.h], away = teamById[f.a];
        if (!home || !away) return;
        const src = index[key(home.name, away.name, f.ts)] || index[key(home.name, away.name, null)];
        if (!src) return;
        const patch = {};
        if (src.hg !== null && src.hg !== f.hg) { patch.hg = src.hg; patch.ag = src.ag; patch.fin = true; }
        if (src.ts && src.ts !== f.ts) patch.ts = src.ts;
        if (src.void && !f.void) patch.void = true;
        if (Object.keys(patch).length) { updates[f.id] = patch; changed++; }
      });
    });
  }
  const payload = {
    generated: new Date().toISOString(),
    source: 'OpenFootball public domain archives',
    scanned: scanned,
    updated: Object.keys(updates).length,
    leagues: leaguesMeta,
    fixtures: updates
  };
  fs.writeFileSync(OVERLAY, 'window.KDO=' + JSON.stringify(payload) + ';\n');
  console.log('archive overlay: ' + JSON.stringify({ scanned: scanned, changed: changed, leagues: Object.keys(leaguesMeta).length }));
  return payload;
}

if (require.main === module) {
  main().then(function () { process.exit(0); }).catch(function (e) { console.error('overlay failed: ' + (e && e.message)); process.exit(1); });
}

module.exports = { main };
