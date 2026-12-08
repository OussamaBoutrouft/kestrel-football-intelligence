const fs = require('fs');
const raw = fs.readFileSync('assets/js/data/meta.js', 'utf8');
const db = JSON.parse(raw.replace(/^window\.KDB=/, '').replace(/;\s*$/, ''));
const fx = db.fixtures;
const dates = fx.map(f => f.d).filter(Boolean).sort();
const now = new Date().toISOString();
const today = now.slice(0, 10);
const stat = { total: fx.length, finished: fx.filter(f => f.fin).length, started: fx.filter(f => f.started && !f.fin).length, upcoming: fx.filter(f => !f.fin && !f.started).length, nullScore: fx.filter(f => f.fin && (f.hg == null || f.ag == null)).length, pastNotFinished: fx.filter(f => !f.fin && f.d < today).length, dupes: 0 };
const seen = new Set(); fx.forEach(f => { if (seen.has(String(f.id))) stat.dupes++; seen.add(String(f.id)); });
console.log(JSON.stringify({ now, dataset: db.meta, dateRange: [dates[0], dates[dates.length-1]], stat }, null, 1));
const per = db.leagues.map(l => {
  const own = fx.filter(f => f.l === l.id);
  const fin = own.filter(f => f.fin);
  return { id: l.id, name: l.short || l.name, cc: l.cc, season: l.season, computed: !!l.computed, teams: (l.teams||[]).length, fixtures: own.length, finished: fin.length, pending: own.length - fin.length, lastPlayed: fin.map(f=>f.d).sort().pop() || null, rows: (l.table||[]).length };
});
console.log(JSON.stringify(per, null, 0));
