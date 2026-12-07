/* Kestrel — scheduled match refresh
 * Keeps the dataset current by itself: today's scores, kick-off states and
 * finished results are merged back into assets/js/data, and playoff matches
 * that the standings feed omits (e.g. Liga MX / Liga Profesional semi-finals)
 * are appended to their competition's fixture list.
 * Nothing is removed: squads, values, metrics and competitions are untouched.
 */
const fs = require('fs');
const path = require('path');

const DATA = path.join(__dirname, '..', 'assets', 'js', 'data');
const UA = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Accept': 'application/json,text/plain,*/*',
  'Accept-Language': 'en-GB,en;q=0.9',
  'Referer': 'https://www.fotmob.com/'
};

function localDate(d) {
  d = d || new Date();
  return String(d.getFullYear()) + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0');
}

async function fetchMatches(date) {
  const res = await fetch('https://www.fotmob.com/api/data/matches?date=' + date, { headers: UA });
  if (!res.ok) throw new Error('FotMob HTTP ' + res.status);
  return res.json();
}

function score(s) {
  const parts = String(s || '').split('-');
  if (parts.length !== 2) return [null, null];
  const h = parts[0].trim(), a = parts[1].trim();
  return [/^\d+$/.test(h) ? Number(h) : null, /^\d+$/.test(a) ? Number(a) : null];
}

function writeAtomic(file, value) {
  const tmp = file + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, value);
  fs.renameSync(tmp, file);
}

function readDataset() {
  const raw = fs.readFileSync(path.join(DATA, 'meta.js'), 'utf8');
  const prefix = 'window.KDB=';
  if (raw.indexOf(prefix) !== 0) throw new Error('meta.js is not a Kestrel dataset');
  return JSON.parse(raw.slice(prefix.length).replace(/;\s*$/, ''));
}

async function refreshMatchday() {
  const now = Date.now();
  const days = [localDate(new Date(now - 86400000)), localDate(), localDate(new Date(now + 86400000))];
  const live = new Map();
  for (const day of days) {
    let payload = null;
    try { payload = await fetchMatches(day); } catch (e) { continue; }
    for (const league of (payload.leagues || [])) {
      for (const m of (league.matches || [])) {
        const st = m.status || {};
        if (!m.id || st.cancelled || st.awarded) continue;
        const [hg, ag] = score(st.scoreStr);
        live.set(String(m.id), {
          id: m.id,
          league: Number(league.primaryId || league.id) || 0,
          round: m.roundName || m.round || '',
          ts: st.utcTime || '',
          home: Number(m.home && m.home.id) || 0,
          away: Number(m.away && m.away.id) || 0,
          hg, ag, fin: !!st.finished, started: !!st.started
        });
      }
    }
  }
  if (!live.size) return { ok: false, reason: 'feed unavailable', days };

  const data = readDataset();
  const fixtures = data.fixtures || [];
  const known = new Set(fixtures.map(f => String(f.id)));
  const teamIds = new Set((data.teams || []).map(t => Number(t.id)));
  const leagueIds = new Set((data.leagues || []).map(l => Number(l.id)));
  let updated = 0;
  let added = 0;

  for (const f of fixtures) {
    const u = live.get(String(f.id));
    if (!u) continue;
    const nextHg = u.fin && u.hg != null ? u.hg : f.hg;
    const nextAg = u.fin && u.ag != null ? u.ag : f.ag;
    const started = !!f.started || u.started;
    const nextFin = u.fin || !!f.fin;
    if (nextHg === f.hg && nextAg === f.ag && nextFin === !!f.fin && started === !!f.started) continue;
    f.hg = nextHg; f.ag = nextAg; f.fin = nextFin; f.started = started;
    if (u.ts) f.ts = u.ts;
    updated++;
  }

  for (const u of live.values()) {
    if (known.has(String(u.id))) continue;
    if (!leagueIds.has(u.league) || !teamIds.has(u.home) || !teamIds.has(u.away)) continue;
    const date = String(u.ts || '').slice(0, 10);
    if (!date) continue;
    fixtures.push({
      id: u.id, l: u.league, r: u.round || '', d: date, ts: u.ts,
      h: u.home, a: u.away, hg: u.fin ? u.hg : null, ag: u.fin ? u.ag : null,
      fin: u.fin, started: u.started
    });
    known.add(String(u.id));
    added++;
  }

  if (!updated && !added) return { ok: true, updated: 0, added: 0, fixtures: fixtures.length, days };

  fixtures.sort((a, b) => (a.ts === b.ts ? 0 : a.ts < b.ts ? -1 : 1));
  data.meta = Object.assign({}, data.meta, { v: now, refreshedAt: new Date(now).toISOString(), fixtures: fixtures.length });
  writeAtomic(path.join(DATA, 'meta.js'), 'window.KDB=' + JSON.stringify(data) + ';');
  writeAtomic(path.join(DATA, 'version.json'), JSON.stringify({
    version: data.meta.v, generated: data.meta.generated, leagues: data.meta.leagues,
    teams: data.meta.teams, players: data.meta.players, fixtures: fixtures.length,
    updatedAt: data.meta.refreshedAt
  }) + '\n');
  return { ok: true, updated, added, fixtures: fixtures.length, days };
}

module.exports = { refreshMatchday };

if (require.main === module) {
  refreshMatchday()
    .then(r => console.log(JSON.stringify(r)))
    .catch(e => { console.error('match refresh failed: ' + e.message); process.exit(1); });
}
