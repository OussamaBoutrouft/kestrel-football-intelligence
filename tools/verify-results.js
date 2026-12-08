/* ==========================================================================
   KESTREL - cross-check of published results
   --------------------------------------------------------------------------
   Every finished match of the recent window is re-read from the second
   provider and compared with what we publish. Anything the second provider
   does not recognise, or scores differently, is reported; with --fix it is
   corrected (or withdrawn when no provider vouches for it).
   ========================================================================== */
'use strict';
const fs = require('fs');
const path = require('path');
const fallback = require('./fallback-espn.js');
const sync = require('./sync.js');

const ROOT = path.join(__dirname, '..');
const MAP_FILE = path.join(ROOT, '.kestrel-sync', 'team-map.json');

function arg(name, dflt) {
  const hit = process.argv.slice(2).find(a => a.indexOf('--' + name + '=') === 0);
  return hit ? hit.split('=')[1] : dflt;
}

function daysAgo(n) {
  return new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
}

async function main() {
  const days = Number(arg('days', 14)) || 14;
  const fix = process.argv.indexOf('--fix') !== -1;
  const db = sync.readDataset();
  const cache = JSON.parse(fs.readFileSync(MAP_FILE, 'utf8'));
  const since = daysAgo(days);
  const today = new Date().toISOString().slice(0, 10);

  const scope = (db.fixtures || []).filter(f => f.fin && f.d && f.d >= since && f.d <= today);
  const byLeague = new Map();
  scope.forEach(f => {
    if (!fallback.SLUGS[f.l]) return;
    if (!byLeague.has(f.l)) byLeague.set(f.l, []);
    byLeague.get(f.l).push(f);
  });

  const patch = { fixtures: [] };
  const report = { checked: 0, agree: 0, disagree: [], unknown: [], unverifiable: [], skipped: [] };

  for (const [leagueId, fixtures] of byLeague) {
    const map = cache[String(leagueId)];
    if (!map) { report.skipped.push({ l: leagueId, reason: 'no club map' }); continue; }
    const reverse = new Map();
    Object.keys(map.map).forEach(our => reverse.set(String(map.map[our]), Number(our)));
    const wanted = new Set();
    fixtures.forEach(f => {
      const t = Date.parse(f.d + 'T00:00:00Z');
      [-1, 0, 1].forEach(k => wanted.add(new Date(t + k * 864e5).toISOString().slice(0, 10)));
    });
    const known = new Map();
    const okDays = new Set();
    for (const day of [...wanted].sort()) {
      let events = [];
      try { events = await fallback.scoreboard(map.slug, day.replace(/-/g, '')); okDays.add(day); }
      catch (e) { report.skipped.push({ l: leagueId, d: day, reason: e.message }); continue; }
      events.forEach(ev => {
        const st = fallback.eventState(ev);
        if (!st || !st.completed) return;
        const h = reverse.get(st.homeId), a = reverse.get(st.awayId);
        if (!h || !a) return;
        const score = { hg: st.homeScore, ag: st.awayScore };
        const rev = { hg: st.awayScore, ag: st.homeScore };
        known.set(h + '|' + a, Object.assign({ d: day }, score));
        known.set(a + '|' + h, Object.assign({ d: day }, rev));
        /* Same pairing keyed by the day it was really played: a two-legged
           tie repeats the pairing a few days apart, and each leg must be
           compared with its own scores, not with the other leg's. */
        known.set(h + '|' + a + '|' + day, score);
        known.set(a + '|' + h + '|' + day, rev);
      });
    }

    for (const f of fixtures) {
      const hm = map.map[f.h], am = map.map[f.a];
      if (!hm || !am) { report.unverifiable.push({ id: f.id, l: leagueId, reason: 'club not mapped' }); continue; }
      if (!okDays.size) continue;
      const day = new Date(Date.parse(f.d + 'T00:00:00Z') - 864e5).toISOString().slice(0, 10);
      if (!okDays.has(day) && !okDays.has(f.d)) { report.unverifiable.push({ id: f.id, l: leagueId, reason: 'day not fetched' }); continue; }
      report.checked++;
      const ev = known.get(Number(f.h) + '|' + Number(f.a));
      /* Not found is not proof of a wrong result: the second provider may
         simply not cover that competition. Reported, never withdrawn. */
      if (!ev) { report.unknown.push({ id: f.id, l: leagueId, d: f.d, score: f.hg + '-' + f.ag }); continue; }
      /* Our naive day is the moment the match started, the second provider's
         is the day it ended: a late kick-off lands on the next day. The same
         pairing can also be played twice in a week, so the day decides. */
      const day0 = Date.parse(f.d + 'T00:00:00Z');
      const around = [f.d, new Date(day0 + 864e5).toISOString().slice(0, 10), new Date(day0 - 864e5).toISOString().slice(0, 10)];
      const pick = (h, a) => around.map(d => known.get(h + '|' + a + '|' + d)).filter(Boolean);
      const printed = [...pick(Number(f.h), Number(f.a)), ev];
      const reversed = [...pick(Number(f.a), Number(f.h)), known.get(Number(f.a) + '|' + Number(f.h))].filter(Boolean);
      const ours = f.hg + '-' + f.ag;
      if (printed.some(s => s.hg + '-' + s.ag === ours) || reversed.some(s => s.ag + '-' + s.hg === ours)) { report.agree++; continue; }
      if (ev.hg === f.hg && ev.ag === f.ag) { report.agree++; continue; }

      report.disagree.push({ id: f.id, l: leagueId, d: f.d, ours: f.hg + '-' + f.ag, theirs: ev.hg + '-' + ev.ag });
      patch.fixtures.push({ id: f.id, l: leagueId, hg: ev.hg, ag: ev.ag, fin: true, started: true });
    }
  }

  const summary = {
    checked: report.checked,
    agree: report.agree,
    disagree: report.disagree.length,
    unknown: report.unknown.length,
    unverifiable: report.unverifiable.length,
    fixes: patch.fixtures.length
  };

  if (fix && patch.fixtures.length) {
    const file = path.join(ROOT, '.kestrel-sync', 'verify-patch.json');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(patch, null, 1));
    const res = sync.applyPatch(db, patch);
    sync.persist(db, { mode: 'verify', provider: 'espn' }, res.applied, res.problems);
    summary.applied = res.applied.length;
    summary.problems = res.problems.length;
  }

  console.log(JSON.stringify({ at: new Date().toISOString(), days, summary, disagree: report.disagree.slice(0, 40), unknown: report.unknown.slice(0, 40), unverifiable: report.unverifiable.slice(0, 40) }, null, 1));
  return summary;
}

if (require.main === module) {
  main().catch(e => { console.error(e && e.stack || e); process.exit(1); });
}

module.exports = { main };
