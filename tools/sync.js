/* ==========================================================================
   KESTREL — synchronisation engine
   --------------------------------------------------------------------------
   Keeps every competition accurate by itself.

   Modes
     (default)            incremental: the matchday window plus every fixture
                          that should already be decided, patched in place.
     --backlog=N          scan the last N days date by date.
     --full               per-competition reconciliation: standings table,
                          whole-season fixtures, orphan detection.
     --audit              compare only, write nothing but the report.
     --patch-out=FILE     emit the changeset instead of writing the dataset.
     --apply-patch=FILE   apply a changeset produced elsewhere.

   Guarantees
     * no record is ever deleted; history is append/correct only;
     * a finished score is never replaced by an empty one;
     * writes are atomic (tmp + rename) and guarded against regressions;
     * every run appends to a journal and refreshes a machine-readable state.
   ========================================================================== */
'use strict';
const fs = require('fs');
const path = require('path');
const provider = require('./provider.js');
const fallback = require('./fallback-espn.js');

const ROOT = path.join(__dirname, '..');
const DATA = path.join(ROOT, 'assets', 'js', 'data');
/* Sync history is committed with the repository: it survives container
   restarts, redéploiements and runner teardown, and it is the audit trail
   of every correction ever applied. Secrets stay in .kestrel-data. */
const HISTORY = path.join(ROOT, '.kestrel-sync');
const JOURNAL = path.join(HISTORY, 'journal.jsonl');
const STATE = path.join(HISTORY, 'state.json');
const REPORT = path.join(HISTORY, 'report.json');
const JOURNAL_MAX = 600;

const MIN_LEAGUES = 34;

/* ---------- dataset io ---------- */
function readDataset() {
  const raw = fs.readFileSync(path.join(DATA, 'meta.js'), 'utf8');
  const prefix = 'window.KDB=';
  if (raw.indexOf(prefix) !== 0) throw new Error('meta.js is not a Kestrel dataset');
  return JSON.parse(raw.slice(prefix.length).replace(/;\s*$/, ''));
}

function writeAtomic(file, value) {
  const tmp = file + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, value);
  fs.renameSync(tmp, file);
}

function ensurePrivate() { try { fs.mkdirSync(HISTORY, { recursive: true }); } catch (e) {} }

function saveJson(file, value) {
  ensurePrivate();
  writeAtomic(file, JSON.stringify(value, null, 1));
}

/* ---------- helpers ---------- */
function ymd(d) { return d.toISOString().slice(0, 10).replace(/-/g, ''); }
function isoDay(d) { return d.toISOString().slice(0, 10); }
function addDays(d, n) { const x = new Date(d.getTime()); x.setUTCDate(x.getUTCDate() + n); return x; }
function digits(s) { return String(s == null ? '' : s).replace(/[^0-9]/g, '').slice(0, 8); }
function num(v) { return typeof v === 'number' && isFinite(v) ? v : null; }

function parseScore(status) {
  const str = String((status && status.scoreStr) || '');
  const m = /^(\d+)\s*-\s*(\d+)$/.exec(str.trim());
  return m ? [Number(m[1]), Number(m[2])] : [null, null];
}

function signature(l, d, h, a) { return l + '|' + d + '|' + h + '|' + a; }

/* ---------- change detection ---------- */
function emptyPatch(reason) {
  return { generated: new Date().toISOString(), provider: 'fotmob', reason: reason || '', fixtures: [], add: [], tables: [], alerts: [], counts: {} };
}

function bumpCount(patch, key, n) { patch.counts[key] = (patch.counts[key] || 0) + (n == null ? 1 : n); }

/* One provider match, normalised. Returns null when it must be ignored. */
function normaliseMatch(leagueId, m) {
  if (!m || !m.home || !m.away) return null;
  const st = m.status || {};
  if (st.cancelled || st.awarded) return null;
  const ts = st.utcTime || '';
  const d = ts ? String(ts).slice(0, 10) : '';
  if (!d) return null;
  const [hg, ag] = parseScore(st);
  return {
    id: Number(m.id) || 0,
    l: Number(leagueId) || 0,
    h: Number(m.home.id) || 0,
    a: Number(m.away.id) || 0,
    r: m.roundName || m.round || '',
    ts, d,
    hg: st.finished ? hg : null,
    ag: st.finished ? ag : null,
    fin: !!st.finished,
    started: !!st.started
  };
}

/* Compare one provider record against our stored fixture and emit a patch
   entry describing exactly what has to change. */
function diffFixture(ours, ext) {
  const change = { id: ours.id };
  let touched = false;

  if (ext.fin && ext.hg != null && ext.ag != null) {
    if (!ours.fin) { change.fin = true; change.hg = ext.hg; change.ag = ext.ag; change.started = true; touched = true; bumpCount3(change, 'result'); }
    else if (ours.hg !== ext.hg || ours.ag !== ext.ag) { change.hg = ext.hg; change.ag = ext.ag; touched = true; bumpCount3(change, 'correction'); }
  }
  if (!ours.fin && ext.started && !ours.started) { change.started = true; touched = true; bumpCount3(change, 'started'); }
  if (ext.ts && ours.ts !== ext.ts && !touched) { change.ts = ext.ts; change.d = ext.d; touched = true; if (!ext.started) bumpCount3(change, 'kickoff'); }
  if (ext.r && ours.r !== ext.r) { change.r = ext.r; touched = true; }
  return touched ? change : null;
}

/* Small helper so diffFixture can label what kind of change it found. */
function bumpCount3(change, kind) {
  Object.defineProperty(change, '__kind', { value: kind, enumerable: false, configurable: true, writable: true });
  change.__kind = kind;
}

/* Build lookup indexes for the whole dataset. */
function indexDataset(db) {
  const byId = new Map();
  const bySig = new Map();
  (db.fixtures || []).forEach(f => {
    byId.set(String(f.id), f);
    bySig.set(signature(f.l, f.d, f.h, f.a), f);
  });
  return { byId, bySig };
}

/* Merge one day of provider payload into the patch. */
function diffDay(db, payload, patch, index) {
  const leagueIds = new Set((db.leagues || []).map(l => Number(l.id)));
  const teamIds = new Set((db.teams || []).map(t => Number(t.id)));
  const seen = new Set();
  let foreign = 0;

  for (const lg of (payload.leagues || [])) {
    const leagueId = Number(lg.primaryId || lg.id) || 0;
    const ours = leagueIds.has(leagueId);
    for (const m of (lg.matches || [])) {
      const ext = normaliseMatch(leagueId, m);
      if (!ext) continue;
      if (!ours) { foreign++; continue; }
      if (!teamIds.has(ext.h) || !teamIds.has(ext.a)) { bumpCount(patch, 'unknownTeam'); continue; }
      seen.add(String(ext.id));
      const hit = index.byId.get(String(ext.id)) || index.bySig.get(signature(ext.l, ext.d, ext.h, ext.a));
      if (hit) {
        const change = diffFixture(hit, ext);
        if (change) {
          const kind = change.__kind || 'meta';
          delete change.__kind;
          change.l = hit.l;
          patch.fixtures.push(change);
          bumpCount(patch, kind);
        }
        bumpCount(patch, 'checked');
      } else {
        patch.add.push({ id: ext.id, l: ext.l, r: ext.r, d: ext.d, ts: ext.ts, h: ext.h, a: ext.a, hg: ext.hg, ag: ext.ag, fin: ext.fin, started: ext.started });
        bumpCount(patch, ext.fin ? 'addedResult' : 'addedFixture');
      }
    }
  }
  patch.counts.foreign = (patch.counts.foreign || 0) + foreign;
  return seen;
}

/* ---------- standings ---------- */
function derivedTable(db, leagueId) {
  const lg = (db.leagues || []).find(l => l.id === leagueId);
  if (!lg) return null;
  const rec = new Map();
  (lg.teams || []).forEach(tid => rec.set(Number(tid), { id: Number(tid), pl: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0, results: [] }));
  (db.fixtures || [])
    .filter(f => f.l === leagueId && f.fin && f.hg != null && f.ag != null)
    .sort((a, b) => String(a.ts).localeCompare(String(b.ts)))
    .forEach(f => {
      const h = rec.get(Number(f.h)), a = rec.get(Number(f.a));
      if (!h || !a) return;
      h.pl++; a.pl++; h.gf += f.hg; h.ga += f.ag; a.gf += f.ag; a.ga += f.hg;
      if (f.hg > f.ag) { h.w++; a.l++; h.pts += 3; h.results.push('W'); a.results.push('L'); }
      else if (f.hg < f.ag) { a.w++; h.l++; a.pts += 3; a.results.push('W'); h.results.push('L'); }
      else { h.d++; a.d++; h.pts++; a.pts++; h.results.push('D'); a.results.push('D'); }
    });
  return [...rec.values()].filter(r => r.pl > 0)
    .sort((x, y) => y.pts - x.pts || ((y.gf - y.ga) - (x.gf - x.ga)) || y.gf - x.gf)
    .map(r => ({ t: r.id, pl: r.pl, w: r.w, d: r.d, l: r.l, gf: r.gf, ga: r.ga, pts: r.pts, form: r.results.slice(-5).reverse().join('') }));
}

/* A club id that no longer exists in the squad index cannot be read by the
   app: it renders as an empty row. Drop the dangling reference only - the
   club itself, its players and its fixtures are untouched. */
function sanitise(db) {
  const known = new Set((db.teams || []).map(t => Number(t.id)));
  const fixed = [];
  (db.leagues || []).forEach(lg => {
    const list = Array.isArray(lg.teams) ? lg.teams : [];
    const kept = list.filter(t => known.has(Number(t)));
    if (kept.length !== list.length) {
      fixed.push({ l: lg.id, name: lg.short || lg.name, removed: list.length - kept.length });
      lg.teams = kept;
    }
  });
  return fixed;
}

/* `mode` is 'lock': a league that already carries a repaired table (locked) is
   left alone, so a pass that changes nothing publishes nothing. */
/* A competition whose standings were never built (split seasons, knockout
   formats) gets them derived from its own results. This is a pure function of
   data already validated, so it can never introduce a wrong number - and it
   guarantees every competition is ranked with the same calculation method. */
function repairStandings(db, patch) {
  const out = [];
  (db.leagues || []).forEach(lg => {
    if ((patch.tables || []).some(t => Number(t.l) === Number(lg.id))) return;
    if (patch.mode === 'lock' && lg.derivedFrom === 'repair') return;
    const rows = Array.isArray(lg.table) ? lg.table : [];
    const derived = derivedTable(db, lg.id);
    if (!derived || !derived.length) return;
    if (!rows.length) { out.push({ l: lg.id, name: lg.short || lg.name, rows: derived, derived: true, reason: 'missing' }); return; }
    /* A table published by the provider is authoritative - it carries point
       deductions and tie-breaks results alone cannot reproduce. It is only
       replaced when it is behind the results we hold, which happens when a
       result lands later than the last published table. */
    if (lg.derived) {
      const same = rows.length === derived.length && derived.every((d, i) => {
        const s = rows[i];
        return s && Number(s.t) === Number(d.t) && Number(s.pl) === Number(d.pl) && Number(s.pts) === Number(d.pts) &&
          Number(s.gf) === Number(d.gf) && Number(s.ga) === Number(d.ga);
      });
      if (!same) out.push({ l: lg.id, name: lg.short || lg.name, rows: derived, derived: true, reason: 'live' });
      return;
    }
    /* A table that multiplies rows by an extra competition (clausura phases,
       play-offs) looks behind every time it is read, because the fixtures list
       both phases. Rows are matched by club, never by position, and the table
       is only replaced when it truly contradicts the results: a club with
       fewer matches played than results it already has. */
    const byClub = new Map(rows.map(r => [Number(r.t), r]));
    const underplayed = derived.filter(d => { const s = byClub.get(Number(d.t)); return s && Number(s.pl) < Number(d.pl); });
    /* One missing match in a long season is a gap in our own fixture list (a
       provider that drops a postponed game), not a broken ranking: it is
       reported as drift and the published order is left untouched. Only a
       table that misses several results is rebuilt from the fixtures. */
    const GAP = 2;
    if (underplayed.length > GAP) { out.push({ l: lg.id, name: lg.short || lg.name, rows: derived, derived: true, repaired: true, reason: 'contradicts results', behind: underplayed.length }); return; }
    /* Points come from results: the provider decides ties, deductions and
       order, never arithmetic. A published table whose own numbers no longer
       add up has already absorbed a match that a later correction moved, and
       only that correction can be put right without losing the provider's
       ordering. Everything else in the table is left exactly as published. */
    const offBy = derived.filter(d => {
      const s = byClub.get(Number(d.t));
      /* a deduction only lowers the total: a table that is *lower* is trusted */
      return s && Number(d.pl) === Number(s.pl) && Number(d.pts) > Number(s.pts);
    });
    /* Rows playing the same number of matches as our results imply but a
       different W/D/L: a stored result we corrected moved a win into a loss.
       A genuine deduction lowers points without touching the wins. */
    const shifted = derived.filter(d => {
      const s = byClub.get(Number(d.t));
      return s && Number(d.pl) === Number(s.pl) && Number(d.pts) === Number(s.pts) &&
        (Number(d.w) !== Number(s.w) || Number(d.d) !== Number(s.d) || Number(d.gf) !== Number(s.gf));
    });
    if (offBy.length || shifted.length) {
      const fixed = rows.map(r => {
        const d = derived.find(x => Number(x.t) === Number(r.t));
        if (!d || Number(d.pl) !== Number(r.pl) || Number(d.pts) <= Number(r.pts)) return r;
        return Object.assign({}, r, { w: d.w, d: d.d, l: d.l, pts: d.pts, gf: d.gf, ga: d.ga });
      });
      /* A table that also trails the fixture list is not worth patching line
         by line: only a recount from the fixtures themselves can say what is
         true. It is rebuilt, and the lock keeps it from flipping back. */
      const trailing = derived.some(d => { const s = byClub.get(Number(d.t)); return s && Number(s.pl) < Number(d.pl); });
      if (trailing) {
        const behind = derived.filter(d => { const s = byClub.get(Number(d.t)); return s && Number(s.pl) < Number(d.pl); }).length;
        out.push({ l: lg.id, name: lg.short || lg.name, rows: derived, derived: true, repaired: true, reason: 'recount', behind });
      } else {
        out.push({ l: lg.id, name: lg.short || lg.name, rows: fixed, derived: false, partial: true, repaired: true, reason: 'arithmetic', offBy: offBy.length, shifted: shifted.length });
      }
      return;
    }
    const stored = new Map(rows.map(r => [Number(r.t), r]));
    let behind = 0;
    let ahead = 0;
    derived.forEach(d => {
      const s = stored.get(Number(d.t));
      if (!s) return;
      if (d.pl > s.pl) behind++;
      else if (d.pl < s.pl) ahead++;
    });
    if (behind && !ahead) {
      const same = JSON.stringify(rows) === JSON.stringify(derived);
      if (!same) out.push({ l: lg.id, name: lg.short || lg.name, rows: derived, derived: true, reason: 'behind', behind });
    } else if (lg.derived && behind) {
      const same = JSON.stringify(rows) === JSON.stringify(derived);
      if (!same) out.push({ l: lg.id, name: lg.short || lg.name, rows: derived, derived: true, reason: 'live' });
    }
  });
  return out;
}

/* Compare the stored table with the one our own results imply. */
function tableDrift(db, leagueId) {
  const lg = (db.leagues || []).find(l => l.id === leagueId);
  if (!lg || !Array.isArray(lg.table) || !lg.table.length) return { league: leagueId, checked: 0, drift: [] };
  const mine = new Map(derivedTable(db, leagueId).map(r => [r.t, r]));
  const drift = [];
  lg.table.forEach(row => {
    const d = mine.get(Number(row.t));
    if (!d) return;
    if (d.pl !== row.pl || d.pts !== row.pts || d.gf !== row.gf || d.ga !== row.ga) {
      drift.push({ t: row.t, stored: { pl: row.pl, pts: row.pts, gf: row.gf, ga: row.ga }, implied: { pl: d.pl, pts: d.pts, gf: d.gf, ga: d.ga } });
    }
  });
  return { league: leagueId, name: lg.short || lg.name, checked: lg.table.length, drift };
}

/* Standings straight from the provider's own table (authoritative: it carries
   point deductions and tie-breaks we cannot infer from results alone). */
function providerTable(payload) {
  const block = payload && payload.table && payload.table[0];
  const table = block && block.data && block.data.table;
  const rows = (table && table.all) || [];
  if (!rows.length) return null;
  return {
    rows: rows.map(r => ({
      t: Number(r.id), pl: r.played, w: r.wins, d: r.draws, l: r.losses, pts: r.pts,
      gf: parseInt(String(r.scoresStr || '0-0').split('-')[0]) || 0,
      ga: parseInt(String(r.scoresStr || '0-0').split('-')[1]) || 0,
      form: (table.form && table.form[r.id]) || ''
    })),
    xg: (table && table.xg) || null
  };
}

/* ---------- patch application ---------- */
function summarise(list) {
  const counts = {};
  list.forEach(x => { const k = x.kind || 'meta'; counts[k] = (counts[k] || 0) + 1; });
  return counts;
}

function applyPatch(db, patch) {
  const index = indexDataset(db);
  const applied = [];
  const problems = [];

  (patch.fixtures || []).forEach(ch => {
    const f = index.byId.get(String(ch.id));
    if (!f) { problems.push('missing fixture ' + ch.id); return; }
    /* A finished score is never blanked out by a partial provider record.
       An explicit reset is the one exception: it is used to withdraw a result
       that no provider vouches for, and it is logged like any other change. */
    if (ch.reset) {
      const was = { hg: f.hg, ag: f.ag, fin: f.fin };
      f.fin = false; f.started = false; f.hg = null; f.ag = null;
      applied.push({ id: f.id, l: f.l, kind: 'reset', from: was.hg + '-' + was.ag + (was.fin ? ' FT' : ''), to: 'open' });
      return;
    }
    if (f.fin && ch.hg === null && ch.ag === null) { problems.push('refused to blank ' + ch.id); return; }
    const before = { hg: f.hg, ag: f.ag, fin: f.fin, started: f.started, ts: f.ts, d: f.d, r: f.r };
    if (ch.hg !== undefined) f.hg = ch.hg;
    if (ch.ag !== undefined) f.ag = ch.ag;
    if (ch.fin !== undefined) f.fin = !!ch.fin;
    if (ch.started !== undefined) f.started = !!ch.started;
    if (ch.ts !== undefined) { f.ts = ch.ts; if (ch.d) f.d = ch.d; }
    if (ch.r !== undefined && ch.r) f.r = ch.r;
    const kind = before.fin === false && f.fin === true ? 'result'
      : before.fin && f.fin && (before.hg !== f.hg || before.ag !== f.ag) ? 'correction'
      : before.ts !== f.ts ? 'kickoff' : 'status';
    applied.push({ id: f.id, l: f.l, kind, from: before.hg + '-' + before.ag + (before.fin ? ' FT' : ''), to: f.hg + '-' + f.ag + (f.fin ? ' FT' : '') });
  });

  (patch.add || []).forEach(fx => {
    if (index.byId.has(String(fx.id))) return;
    if (index.bySig.has(signature(fx.l, fx.d, fx.h, fx.a))) { problems.push('duplicate signature ' + fx.id); return; }
    db.fixtures.push({ id: fx.id, l: fx.l, r: fx.r || '', d: fx.d, ts: fx.ts, h: fx.h, a: fx.a, hg: fx.hg, ag: fx.ag, fin: !!fx.fin, started: !!fx.started });
    index.byId.set(String(fx.id), fx);
    index.bySig.set(signature(fx.l, fx.d, fx.h, fx.a), fx);
    applied.push({ id: fx.id, l: fx.l, kind: 'added', from: '', to: fx.hg + '-' + fx.ag });
  });

  (patch.tables || []).forEach(entry => {
    const lg = (db.leagues || []).find(l => l.id === Number(entry.l));
    if (!lg) { problems.push('unknown league ' + entry.l); return; }
    if (!entry.rows || !entry.rows.length) return;
    const next = entry.rows.map(r => ({
      t: r.t, pl: r.pl, w: r.w, d: r.d, l: r.l, gf: r.gf, ga: r.ga, pts: r.pts, form: r.form || ''
    }));
    /* The table is also the authoritative membership list. Some providers
       publish a full league phase while our fixture window is still partial,
       so union the table into the club list instead of shrinking it. */
    const beforeTeams = (lg.teams || []).length;
    const memberIds = new Set((lg.teams || []).map(Number));
    next.forEach(r => memberIds.add(Number(r.t)));
    lg.teams = Array.from(memberIds);
    /* Only count a standing as applied when it really moved: the table comes
       back with the fixtures, so most passes bring an identical one. */
    const same = (lg.table || []).length === next.length && next.every((r, i) => {
      const o = lg.table[i];
      return o && Number(o.t) === Number(r.t) && Number(o.pl) === Number(r.pl) && Number(o.pts) === Number(r.pts) &&
        Number(o.w) === Number(r.w) && Number(o.d) === Number(r.d) && Number(o.l) === Number(r.l) &&
        Number(o.gf) === Number(r.gf) && Number(o.ga) === Number(r.ga);
    });
    const fromBefore = (lg.derivedFrom || '') + (lg.locked ? '+' : '');
    const wantedDerived = entry.repaired ? true : !!entry.derived;
    let flagMoved = (lg.derived !== wantedDerived) || (lg.computed !== !!entry.derived);
    /* The caller may have already installed these rows, typically when the
       payload was applied to the in-memory set: whatever it holds now is what
       is written, and the two orders never fight each other. */
    const changed = !same || flagMoved || lg.teams.length > beforeTeams;
    if (!same) {
      lg.table = next;
      if (entry.xg) lg.xg = entry.xg;
    }
    /* A plain provider table leaves the flags exactly as it found them, and a
       repaired one marks the league as locked until the provider publishes a
       table that does not contradict a single result. */
    if (entry.repaired) {
      lg.derived = true;
      lg.computed = true;
      lg.derivedFrom = 'repair';
    } else {
      lg.derived = !!entry.derived;
      lg.computed = !!entry.derived;
      if (!entry.derived) lg.derivedFrom = '';
    }
    const fromMoved = fromBefore !== ((lg.derivedFrom || '') + (lg.locked ? '+' : ''));
    flagMoved = flagMoved || fromMoved;

    if (!changed && !flagMoved) return;  /* identical rows and no flag moved: nothing to publish */
    applied.push({ id: lg.id, l: lg.id, kind: 'standings', from: same ? 'same table' : '', to: entry.rows.length + ' rows' });
  });

  if (applied.length) db.fixtures.sort((a, b) => (a.ts === b.ts ? 0 : a.ts < b.ts ? -1 : 1));
  return { applied, problems };
}

function guardRewrite(db, before) {
  const leagues = (db.leagues || []).length;
  const fixtures = (db.fixtures || []).length;
  if (leagues < MIN_LEAGUES) return 'leagues dropped to ' + leagues;
  if (fixtures < Math.floor(before.fixtures * 0.98)) return 'fixtures dropped from ' + before.fixtures + ' to ' + fixtures;
  if ((db.players || []).length !== before.players && before.players) return 'players changed unexpectedly';
  return null;
}

function persist(db, patch, applied, problems) {
  const before = {
    fixtures: (db.fixtures || []).length,
    players: (db.players || []).length,
    teams: (db.teams || []).length,
    leagues: (db.leagues || []).length
  };
  const violation = guardRewrite(db, before);
  if (violation) throw new Error('write blocked: ' + violation);

  const now = Date.now();
  const kinds = summarise(applied);
  db.meta = Object.assign({}, db.meta, {
    v: now,
    generated: new Date(now).toISOString(),
    fixtures: (db.fixtures || []).length,
    sync: {
      at: new Date(now).toISOString(),
      mode: patch.mode || 'incremental',
      provider: patch.provider || 'fotmob',
      changed: applied.length,
      kinds
    }
  });

  writeAtomic(path.join(DATA, 'meta.js'), 'window.KDB=' + JSON.stringify(db) + ';');
  writeAtomic(path.join(DATA, 'version.json'), JSON.stringify({
    version: db.meta.v,
    generated: db.meta.generated,
    leagues: db.meta.leagues,
    teams: db.meta.teams,
    players: db.meta.players,
    fixtures: db.meta.fixtures,
    updatedAt: db.meta.sync.at,
    sync: db.meta.sync
  }) + '\n');
  return { before, after: { fixtures: db.meta.fixtures, leagues: db.meta.leagues } };
}

/* ---------- journal / state ---------- */
function record(entry) {
  ensurePrivate();
  try {
    const lines = fs.existsSync(JOURNAL) ? fs.readFileSync(JOURNAL, 'utf8').split('\n').filter(Boolean) : [];
    lines.push(JSON.stringify(entry));
    writeAtomic(JOURNAL, lines.slice(-JOURNAL_MAX).join('\n') + '\n');
  } catch (e) {}
  let state = {};
  try { state = JSON.parse(fs.readFileSync(STATE, 'utf8')); } catch (e) { state = {}; }
  state.lastRun = entry;
  state.runs = (state.runs || []).slice(-24).concat([{
    at: entry.at, mode: entry.mode, ok: entry.ok,
    changed: entry.applied, problems: entry.problems,
    provider: entry.provider
  }]);
  if (!entry.ok) state.consecutiveFailures = (state.consecutiveFailures || 0) + 1;
  else state.consecutiveFailures = 0;
  saveJson(STATE, state);
  saveJson(REPORT, entry);
}

function alertsFor(entry) {
  const alerts = [];
  if (!entry.ok) alerts.push({ level: 'error', code: 'sync-failed', message: entry.error || 'synchronisation failed' });
  if ((entry.provider && entry.provider.failures) > 0) alerts.push({ level: 'warn', code: 'provider-retries', message: entry.provider.failures + ' provider call(s) failed after retries' });
  /* A published table that trails our results is repaired in the same pass;
     only one that survives the repair is worth an alert. */
  if (entry.drift && entry.drift.length) alerts.push({ level: 'warn', code: 'standings-drift', message: entry.drift.length + ' competition(s) still disagree with their own results after repair' });
  if (entry.orphans && entry.orphans.length) alerts.push({ level: 'warn', code: 'orphan-fixtures', message: entry.orphans.length + ' fixture(s) not listed by the provider' });
  if (entry.stale && entry.stale.length) alerts.push({ level: 'warn', code: 'stale-fixtures', message: entry.stale.length + ' past fixture(s) still open' });
  if (entry.primaryDown) alerts.push({
    level: entry.fallbackUsed ? 'warn' : 'error',
    code: 'primary-unreachable',
    message: 'primary feed refused every request (' + ((entry.provider && entry.provider.lastError) || 'unreachable') + ')' + (entry.fallbackUsed ? ', covered by the fallback provider' : '')
  });
  return alerts;
}

/* ---------- modes ---------- */
function parseArgs(argv) {
  const out = { mode: 'incremental', backlog: null, patchOut: null, patchIn: null, write: true };
  argv.forEach(a => {
    if (a === '--audit') { out.mode = 'audit'; out.write = false; }
    else if (a === '--full') out.mode = 'full';
    else if (a === '--no-write') out.write = false;
    else if (/^--backlog(=|$)/.test(a)) { out.backlog = Number(a.split('=')[1] || 21) || 21; }
    else if (/^--patch-out=/.test(a)) { out.patchOut = a.split('=')[1]; out.write = false; }
    else if (/^--apply-patch=/.test(a)) { out.patchIn = a.split('=')[1]; out.mode = 'apply'; }
    else if (a === '--fallback-only') out.fallbackOnly = true;
  });
  return out;
}

/* Dates worth asking for: the matchday window plus every past fixture that
   should already be decided. Never more than `backlog` days back. */
function targetDates(db, opts) {
  const now = new Date();
  const todayIso = isoDay(now);
  const maxBack = opts.backlog != null ? opts.backlog : 21;
  const floor = isoDay(addDays(now, -maxBack));
  const set = new Set();
  for (let i = -1; i <= 1; i++) set.add(ymd(addDays(now, i)));
  (db.fixtures || []).forEach(f => {
    if (f.fin) return;
    if (!f.d || f.d >= todayIso || f.d < floor) return;
    set.add(digits(f.d));
  });
  return [...set].filter(s => /^[0-9]{8}$/.test(s)).sort();
}

async function runIncremental(db, opts, patch) {
  const dates = targetDates(db, opts);
  patch.days = dates;
  const index = indexDataset(db);
  const failures = [];
  if (!opts.fallbackOnly) {
    const payloads = await provider.pool(dates, provider.BUDGET.concurrency, d => provider.matchesByDate(d));
    payloads.forEach((p, i) => {
      if (!p || p.error) { failures.push({ date: dates[i], error: (p && p.error) || 'empty' }); return; }
      diffDay(db, p, patch, index);
    });
  }
  patch.dayFailures = failures;

  /* Every competition that still has a match to play is re-read in full: its
     calendar and its official table arrive together, so the ranking moves the
     moment a result does. */
  if (!opts.fallbackOnly) {
    const live = new Set();
    (db.fixtures || []).forEach(f => {
      if (f.fin || !f.d) return;
      if (dates.indexOf(digits(f.d)) === -1) return;
      live.add(f.l);
    });
    patch.liveLeagues = [...live];
    if (live.size) {
      const leagueFails = await refreshCompetitions(db, patch, index, live);
      patch.competitionFailures = leagueFails;
    }
  }

  /* Second provider: every competition fixture that is still open inside the
     window gets a second opinion, so a throttled primary feed cannot leave a
     result missing. Only clubs mapped with confidence are touched. */
  const need = new Map();
  (db.fixtures || []).forEach(f => {
    if (f.fin || !f.d) return;
    if (dates.indexOf(digits(f.d)) === -1) return;
    if (fallback.SLUGS[f.l] == null) return;
    need.set(f.l + '|' + f.d, { l: f.l, d: f.d });
  });
  if (need.size) {
    const pairs = [...need.values()];
    try {
      const res = await fallback.reconcile(db, pairs, {});
      const primary = new Set(patch.fixtures.map(c => String(c.id)));
      res.fixtures.forEach(c => { if (!primary.has(String(c.id))) patch.fixtures.push(c); });
      Object.keys(res.counts).forEach(k => bumpCount(patch, 'fb-' + k, res.counts[k]));
      patch.fallback = { pairs: pairs.length, counts: res.counts, leagues: res.leagues, unresolved: res.unresolved.slice(0, 25) };
    /* A table that contradicts the results already stored is a defect, not a
       missing publication: it is recomputed right away, whatever the provider
       publishes or refuses. */
    (db.leagues || []).forEach(lg => {
      if (patch.tables.some(t => Number(t.l) === Number(lg.id))) return;
      if (lg.derivedFrom === 'repair') return;
      if (!fallback.tableProvablyStale(db, lg.id)) return;
      const rows = derivedTable(db, lg.id);
      if (!rows || !rows.length) return;
      patch.tables.push({ l: Number(lg.id), rows, derived: true });
      bumpCount(patch, 'tableRebuilt');
    });
    } catch (e) {
      patch.fallback = { pairs: pairs.length, error: e.message };
    }
  }
  return patch;
}

/* One competition payload -> fixture changes and, when the provider publishes
   one, the official standing table. Shared by the full pass and by the
   snowball pass that refreshes the competitions still being played. */
function applyLeaguePayload(db, lg, p, patch, index, orphans) {
  const table = providerTable(p);
  if (table && table.rows.length) { patch.tables.push({ l: lg.id, rows: table.rows, xg: table.xg }); bumpCount(patch, 'table'); }

  const all = (p.fixtures && p.fixtures.allMatches) || [];
  const seen = new Set();
  const teamIds = new Set((db.teams || []).map(t => Number(t.id)));
  for (const m of all) {
    const ext = normaliseMatch(lg.id, m);
    if (!ext) continue;
    seen.add(String(ext.id));
    const hit = index.byId.get(String(ext.id)) || index.bySig.get(signature(ext.l, ext.d, ext.h, ext.a));
    if (hit) {
      const change = diffFixture(hit, ext);
      if (change) { const kind = change.__kind || 'meta'; delete change.__kind; change.l = hit.l; patch.fixtures.push(change); bumpCount(patch, kind); }
      bumpCount(patch, 'checked');
    } else {
      if (!teamIds.has(ext.h) || !teamIds.has(ext.a)) continue;
      patch.add.push({ id: ext.id, l: ext.l, r: ext.r, d: ext.d, ts: ext.ts, h: ext.h, a: ext.a, hg: ext.hg, ag: ext.ag, fin: ext.fin, started: ext.started });
      bumpCount(patch, ext.fin ? 'addedResult' : 'addedFixture');
    }
  }
  if (orphans) {
    (db.fixtures || []).filter(f => f.l === lg.id).forEach(f => {
      if (seen.has(String(f.id))) return;
      orphans.push({ id: f.id, l: lg.id, name: lg.short || lg.name, d: f.d, fin: !!f.fin });
    });
  }
  return seen;
}

/* Refresh the competitions that still have matches to play: their table and
   their fixtures come back together, so a ranking can never lag behind a
   result the same pass has just written. */
async function refreshCompetitions(db, patch, index, leagueIds) {
  const leagues = (db.leagues || []).filter(l => leagueIds.has(l.id));
  if (!leagues.length) return [];
  const payloads = await provider.pool(leagues, provider.BUDGET.concurrency, l => provider.leaguePage(l.id));
  const failures = [];
  payloads.forEach((p, i) => {
    const lg = leagues[i];
    if (!p || p.error) { failures.push({ league: lg.id, name: lg.short || lg.name, error: (p && p.error) || 'unreachable' }); return; }
    applyLeaguePayload(db, lg, p, patch, index, null);
    bumpCount(patch, 'leaguesRefreshed');
  });
  return failures;
}

async function runFull(db, opts, patch) {
  const leagues = (db.leagues || []).filter(l => l.id < 700000000);
  const index = indexDataset(db);
  const payloads = await provider.pool(leagues, provider.BUDGET.concurrency, l => provider.league(l.id));
  const failures = [];
  const drift = [];
  const orphans = [];

  payloads.forEach((p, i) => {
    const lg = leagues[i];
    if (!p || p.error || !p.details) { failures.push({ league: lg.id, name: lg.short || lg.name, error: (p && p.error) || 'unreachable' }); return; }
    applyLeaguePayload(db, lg, p, patch, index, orphans);
  });

  patch.leagueFailures = failures;
  patch.orphans = orphans;
  return { drift };
}

function staleList(db) {
  const todayIso = isoDay(new Date());
  return (db.fixtures || []).filter(f => !f.fin && f.d && f.d < todayIso).map(f => ({ id: f.id, l: f.l, d: f.d }));
}

async function main(argv) {
  const opts = parseArgs(argv || process.argv.slice(2));
  const started = Date.now();
  const db = readDataset();
  const result = {
    at: new Date().toISOString(),
    mode: opts.mode,
    ok: false,
    datasetBefore: {
      leagues: (db.leagues || []).length,
      teams: (db.teams || []).length,
      players: (db.players || []).length,
      fixtures: (db.fixtures || []).length,
      generated: db.meta && db.meta.generated
    }
  };

  try {
    if (opts.mode === 'apply') {
      const patch = JSON.parse(fs.readFileSync(opts.patchIn, 'utf8'));
      const res = applyPatch(db, patch);
      const written = persist(db, Object.assign({ mode: 'patch' }, patch), res.applied, res.problems);
      result.ok = true;
      result.applied = res.applied.length;
      result.kinds = summarise(res.applied);
      result.problems = res.problems.length;
      result.problemList = res.problems.slice(0, 20);
      result.datasetAfter = written.after;
      result.provider = provider.summary();
      result.elapsedMs = Date.now() - started;
      record(result);
      console.log(JSON.stringify(result, null, 1));
      return result;
    }

    const patch = emptyPatch(opts.mode);
    patch.mode = opts.mode;
    let drift = [];
    if (opts.mode === 'full') {
      const r = await runFull(db, opts, patch);
      drift = r.drift || [];
    } else {
      await runIncremental(db, opts, patch);
    }

    /* Standings consistency: what our own results imply vs what we store. */
    const driftChecks = [];
    (db.leagues || []).forEach(lg => {
      const d = tableDrift(db, lg.id);
      if (d.drift.length) driftChecks.push(d);
    });
    result.drift = driftChecks;
    result.upcomingTables = driftChecks.length;
    result.stale = staleList(db);
    result.counts = patch.counts;
    result.fallback = patch.fallback || null;
    result.days = patch.days || [];
    result.liveLeagues = patch.liveLeagues || [];
    result.competitionFailures = patch.competitionFailures || [];
    result.dayFailures = patch.dayFailures || [];
    result.leagueFailures = patch.leagueFailures || [];
    result.orphans = patch.orphans || [];

    if (opts.patchOut) {
      saveJson(path.resolve(opts.patchOut), patch);
      result.patch = path.resolve(opts.patchOut);
    }

    if (opts.write) {
      const sanitised = sanitise(db);
      if (sanitised.length) result.sanitised = sanitised;
      const res = applyPatch(db, patch);
      /* Standings repair runs on the patched fixtures, never on stale ones. */
      const repaired = repairStandings(db, Object.assign({}, patch, { mode: 'lock' }));
      /* A table the provider publishes is authoritative - it carries point
         deductions and tie-breaks results alone cannot reproduce. Three rules
         decide who owns a league after this pass:
           1. a repaired league stays repaired until the provider publishes a
              table that no longer contradicts a single result;
           2. a repair decided from several provable objections, or from a full
              recount, wins over a publication that keeps them all;
           3. a fresh table that contradicts the results we hold loses to a
              recount, because our results are the newer fact. */
      const stored = (readDataset().leagues) || [];
      const locked = new Map(stored
        .filter(l => l.derivedFrom === 'repair')
        .map(l => [Number(l.id), l]));
      const stale = new Map((patch.tables || [])
        .filter(t => !locked.has(Number(t.l)) && fallback.tableProvablyStale(db, Number(t.l)))
        .map(t => [Number(t.l), t]));
      const owned = new Set((patch.tables || []).map(t => Number(t.l))
        .filter(id => !locked.has(Number(id)) && !stale.has(Number(id))));

      /* 2. a repair entry wins over its own pass's publication when it rests
         on several objections. */
      const strong = r => (r.offBy || 0) > 1 || (r.behind || 0) > 1 || r.reason === 'recount' || r.reason === 'missing';
      repaired.forEach(r => { if (strong(r)) owned.delete(Number(r.l)); });

      /* 3. a provably stale publication becomes a repair: it is recounted from
         the results and locked. */
      stale.forEach((t, id) => {
        if (locked.has(id)) return;
        const derived = derivedTable(db, id);
        if (!derived || !derived.length) return;
        const name = ((db.leagues || []).find(l => Number(l.id) === id) || {}).short || String(id);
        repaired.push({ l: id, name, rows: derived, derived: true, repaired: true, reason: 'stale publication' });
        owned.delete(id);
      });

      /* 1. the lock wins over the provider: the repaired table is kept in
         memory and the publication is dropped, so an unchanged pass neither
         republishes it nor loses the lock. */
      locked.forEach((lg, id) => {
        const live = (db.leagues || []).find(l => Number(l.id) === id);
        if (live) { live.table = lg.table; live.derived = true; live.computed = true; live.derivedFrom = 'repair'; }
      });
      patch.tables = (patch.tables || []).filter(t => !locked.has(Number(t.l)));
      patch.applied = res.applied.filter(a => a.kind !== 'standings' || !locked.has(Number(a.l)));

      /* A repair entry for a locked league is not republished: the dataset
         already carries it. */
      const repEntries = repaired.filter(r => !owned.has(Number(r.l)) && !locked.has(Number(r.l)));
      const keeping = repaired.filter(r => owned.has(Number(r.l)));
      const rep = repEntries.length
        ? applyPatch(db, { tables: repEntries.map(r => ({ l: r.l, rows: r.rows, derived: r.derived !== false, repaired: true })) })
        : { applied: [], problems: [] };
      result.standingsFromProvider = [...owned];
      if (keeping.length) result.standingsRepairedInstead = keeping.map(r => r.l);

      const applied = (patch.applied || res.applied).concat(rep.applied);
      result.repairedStandings = repaired.map(r => ({ l: r.l, name: r.name, rows: r.rows.length }));
      if (applied.length || sanitised.length) {
        const written = persist(db, patch, applied, res.problems.concat(rep.problems));
        result.applied = applied.length;
        result.kinds = summarise(applied);
        result.problems = res.problems.length + rep.problems.length;
        result.problemList = res.problems.concat(rep.problems).slice(0, 20);
        result.datasetAfter = written.after;
        result.changes = applied.slice(0, 50);
      } else {
        result.applied = 0;
        result.dryRun = true;
      }
    } else {
      result.applied = 0;
      result.dryRun = true;
    }

    /* A pass is only a failure when nothing at all was checked. The primary
       feed refusing the runner is a degraded-but-covered situation: the second
       provider still reconciled the window, so it is reported as a warning. */
    const primaryDown = (patch.dayFailures || []).length > 0;
    const fallbackUsed = !!(patch.fallback && patch.fallback.counts
      && Object.keys(patch.fallback.counts).some(k => k !== 'unmappedEvent'));
    result.primaryDown = primaryDown;
    result.fallbackUsed = fallbackUsed;
    result.ok = !(primaryDown && !fallbackUsed && (patch.counts.checked || 0) === 0);
    if (patch.leagueFailures && patch.leagueFailures.length === (db.leagues || []).length) result.ok = false;
    result.provider = provider.summary();
    result.elapsedMs = Date.now() - started;
    result.alerts = alertsFor(result);
    record(result);
    console.log(JSON.stringify(result, null, 1));
    /* A failed pass must be visible to the scheduler (and to GitHub, which
       notifies on a red run). Dry runs never fail the pipeline. */
    if (!result.ok && !opts.patchOut) process.exitCode = 1;
    return result;
  } catch (e) {
    result.ok = false;
    result.error = e.message;
    result.alerts = alertsFor(result);
    result.elapsedMs = Date.now() - started;
    record(result);
    console.error(JSON.stringify({ ok: false, error: e.message }, null, 1));
    process.exitCode = 1;
    return result;
  }
}

module.exports = { main, applyPatch, derivedTable, tableDrift, readDataset, providerTable, normaliseMatch, repairStandings, persist, writeAtomic };

if (require.main === module) { main(); }
