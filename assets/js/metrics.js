/* ==========================================================================
   KESTREL — advanced derived metrics
   Season aggregates are turned into context metrics and percentile reads.
   No licensed event feed is redistributed here; every field is derived from
   the player record already carried by the Kestrel dataset.
   ========================================================================== */
(function (global) {
  'use strict';
  var U = global.KIT, KD = global.KD;
  var KMET = global.KMET = {};

  function n(v) { v = Number(v); return isFinite(v) ? v : 0; }
  function raw(p, k) { var s = (p && p.st) || {}; return s[k] == null || s[k] === '' ? null : n(s[k]); }
  function minutes(p) { return n(p && p.min); }
  function per90(p) { return minutes(p) / 90; }
  function to90(p, total) { var q = per90(p); return q ? total / q : null; }
  function pctv(a, b) { return a == null || !b ? null : a / b * 100; }
  function xgT(p) { var v = raw(p, 'xg90'); return v == null ? null : v * per90(p); }
  function xaT(p) { var v = raw(p, 'xa90'); return v == null ? null : v * per90(p); }
  function shT(p) { var v = raw(p, 'sh90'); return v == null ? null : v * per90(p); }
  function isGK(p) { return /GK/i.test(String((p && (p.pos || p.g)) || '')); }
  function fmt1(v) { return v == null || !isFinite(v) ? '—' : Number(v).toFixed(1); }
  function fmt2(v) { return v == null || !isFinite(v) ? '—' : Number(v).toFixed(2); }
  function fmt0(v) { return v == null || !isFinite(v) ? '—' : Math.round(v).toString(); }
  function fmtPct(v) { return v == null || !isFinite(v) ? '—' : Number(v).toFixed(1) + '%'; }
  function fmtSigned(v) { return v == null || !isFinite(v) ? '—' : (v > 0 ? '+' : '') + Number(v).toFixed(1); }
  function fmtSignedPct(v) { return v == null || !isFinite(v) ? '—' : (v > 0 ? '+' : '') + Number(v).toFixed(1) + '%'; }
  function fmtRatio(v) { return v == null || !isFinite(v) ? '—' : Number(v).toFixed(2) + '×'; }
  function clamp(v) { return Math.max(0, Math.min(100, Math.round(v))); }

  var TEAM = {};
  function teamInfo(p) {
    var key = p.t + ':' + p.l;
    if (TEAM[key]) return TEAM[key];
    var row = null, rows = (KD.table && KD.table(p.l)) || [];
    for (var i = 0; i < rows.length; i++) if (Number(rows[i].id) === Number(p.t)) { row = rows[i]; break; }
    var games = row ? n(row.pl) : 0, gf = row ? n(row.gf) : 0;
    if ((!games || !gf) && KD.fixturesByTeam) {
      var fs = KD.fixturesByTeam[p.t] || [];
      var pl = 0, goals = 0;
      fs.forEach(function (f) {
        if (!f.fin || f.hg == null || f.ag == null) return;
        pl++;
        goals += Number(f.h) === Number(p.t) ? n(f.hg) : n(f.ag);
      });
      if (!games) games = pl;
      if (!gf) gf = goals;
    }
    TEAM[key] = { games: games, gf: gf };
    return TEAM[key];
  }

  var FIELD = [
    { key: 'g_xg', label: 'Goals over xG', short: 'G−xG', cat: 'Finishing', better: 'high',
      season: function (p) { var x = xgT(p); return x == null ? null : n(p.gl) - x; },
      p90: function (p) { var x = xgT(p); return x == null ? null : to90(p, n(p.gl) - x); },
      fmt: fmtSigned, desc: 'Goals minus expected goals on the same shots. Positive means the player has outscored the model.' },
    { key: 'g_xg_pct', label: 'Goals vs xG', short: 'G/xG', cat: 'Finishing', better: 'high',
      season: function (p) { var x = xgT(p); return x ? n(p.gl) / x * 100 : null; },
      fmt: fmtPct, desc: 'Goals as a percentage of expected goals. 100% is on model; above 100% is overperformance.' },
    { key: 'xg_shot', label: 'xG per shot', short: 'xG/shot', cat: 'Finishing', better: 'high',
      season: function (p) { var x = xgT(p), s = shT(p); return x == null || !s ? null : x / s; },
      fmt: fmt2, desc: 'Average chance quality per shot. Higher means the player gets better looks, not simply more shots.' },
    { key: 'conv', label: 'Shot conversion', short: 'CONV', cat: 'Finishing', better: 'high',
      season: function (p) { var s = shT(p); return s ? n(p.gl) / s * 100 : null; },
      fmt: fmtPct, desc: 'Goals divided by shots. Read with shot volume and xG per shot; low volume can distort the rate.' },
    { key: 'shots_goal', label: 'Shots per goal', short: 'SH/G', cat: 'Finishing', better: 'low',
      season: function (p) { var s = shT(p); return n(p.gl) ? s / n(p.gl) : null; },
      fmt: fmt1, desc: 'How many shots the player needs per goal. Lower is better.' },
    { key: 'kp90', label: 'Key passes', short: 'KP/90', cat: 'Creation', better: 'high',
      season: function (p) { return raw(p, 'chances'); },
      p90: function (p) { var q = per90(p); return q ? n(raw(p, 'chances')) / q : null; },
      fmt: fmt1, desc: 'Chances created for team-mates per 90. The raw season count is shown in the total column.' },
    { key: 'bc90', label: 'Big chances created', short: 'BCC/90', cat: 'Creation', better: 'high',
      season: function (p) { return raw(p, 'bcc'); },
      p90: function (p) { var q = per90(p); return q ? n(raw(p, 'bcc')) / q : null; },
      fmt: fmt1, desc: 'Clear-cut chances created per 90. A smaller, more decisive sample than all key passes.' },
    { key: 'bc_share', label: 'Big-chance share', short: 'BCC%', cat: 'Creation', better: 'high',
      season: function (p) { return pctv(raw(p, 'bcc'), raw(p, 'chances')); },
      fmt: fmtPct, desc: 'Share of the player’s created chances that are big chances. Measures chance quality, not just volume.' },
    { key: 'xa_kp', label: 'xA per key pass', short: 'xA/KP', cat: 'Creation', better: 'high',
      season: function (p) { var x = xaT(p), c = raw(p, 'chances'); return x == null || !c ? null : x / c; },
      fmt: fmt2, desc: 'Expected assists per created chance. Higher means the player’s passes create better shooting positions.' },
    { key: 'a_xa', label: 'Assists over xA', short: 'A−xA', cat: 'Creation', better: 'high',
      season: function (p) { var x = xaT(p); return x == null ? null : n(p.as) - x; },
      p90: function (p) { var x = xaT(p); return x == null ? null : to90(p, n(p.as) - x); },
      fmt: fmtSigned, desc: 'Assists minus expected assists. Positive can reflect finishing from team-mates as well as creativity.' },
    { key: 'gi90', label: 'Goal involvement', short: 'G+A/90', cat: 'Output', better: 'high',
      season: function (p) { return n(p.gl) + n(p.as); },
      p90: function (p) { var q = per90(p); return q ? (n(p.gl) + n(p.as)) / q : null; },
      fmt: fmt2, desc: 'Goals plus assists per 90. The cleanest volume measure of direct attacking output.' },
    { key: 'xgi90', label: 'xG + xA', short: 'xGI/90', cat: 'Output', better: 'high',
      season: function (p) { var x = xgT(p), a = xaT(p); return x == null || a == null ? null : x + a; },
      p90: function (p) { var x = raw(p, 'xg90'), a = raw(p, 'xa90'); return x == null || a == null ? null : x + a; },
      fmt: fmt2, desc: 'Expected goal contribution per 90. Less dependent on finishing and assist luck than G+A.' },
    { key: 'pc90', label: 'Completed passes', short: 'PC/90', cat: 'Progression', better: 'high',
      season: function (p) { var q = raw(p, 'pass90'), a = raw(p, 'passPct'); return q == null || a == null ? null : q * a / 100 * per90(p); },
      p90: function (p) { var q = raw(p, 'pass90'), a = raw(p, 'passPct'); return q == null || a == null ? null : q * a / 100; },
      fmt: fmt1, desc: 'Passes completed per 90. Volume and accuracy read together, not accuracy in isolation.' },
    { key: 'prog90', label: 'Progressive actions', short: 'PROG/90', cat: 'Progression', better: 'high',
      season: function (p) { return raw(p, 'prog') == null ? null : raw(p, 'prog') * per90(p); },
      p90: function (p) { return raw(p, 'prog'); },
      fmt: fmt1, desc: 'Progressive actions per 90. Captures ball advancement without assuming a specific event taxonomy.' },
    { key: 'ti90', label: 'Tackles + interceptions', short: 'T+I/90', cat: 'Defending', better: 'high',
      season: function (p) { return (n(raw(p, 'tk90')) + n(raw(p, 'int90'))) * per90(p); },
      p90: function (p) { return n(raw(p, 'tk90')) + n(raw(p, 'int90')); },
      fmt: fmt1, desc: 'Direct ball-winning actions per 90. A volume measure, not a duel-success measure.' },
    { key: 'def90', label: 'Defensive actions', short: 'DEF/90', cat: 'Defending', better: 'high',
      season: function (p) { return raw(p, 'defAct') == null ? null : raw(p, 'defAct') * per90(p); },
      p90: function (p) { return raw(p, 'defAct'); },
      fmt: fmt1, desc: 'The player’s recorded defensive actions per 90, as carried in the season aggregate.' },
    { key: 'rec90', label: 'Ball recoveries', short: 'REC/90', cat: 'Defending', better: 'high',
      season: function (p) { return raw(p, 'rec90') == null ? null : raw(p, 'rec90') * per90(p); },
      p90: function (p) { return raw(p, 'rec90'); },
      fmt: fmt1, desc: 'Recoveries per 90. Useful for pressing and transition roles; game state affects volume.' },
    { key: 'aer90', label: 'Aerials won', short: 'AER/90', cat: 'Defending', better: 'high',
      season: function (p) { return raw(p, 'aer90') == null ? null : raw(p, 'aer90') * per90(p); },
      p90: function (p) { return raw(p, 'aer90'); },
      fmt: fmt1, desc: 'Aerial duels won per 90. Volume only; pair it with the duel-win percentage.' },
    { key: 'duel', label: 'Duels won', short: 'DUEL%', cat: 'Defending', better: 'high',
      season: function (p) { return raw(p, 'duel'); },
      fmt: fmtPct, desc: 'Share of duels won. A percentage without the number of duels can hide role and sample effects.' },
    { key: 'card90', label: 'Cards', short: 'CARD/90', cat: 'Discipline', better: 'low',
      season: function (p) { return n(p.yc) + n(p.rc); },
      p90: function (p) { var q = per90(p); return q ? (n(p.yc) + n(p.rc)) / q : null; },
      fmt: fmt2, desc: 'Yellow and red cards per 90. Lower is better; referee and role effects remain.' },
    { key: 'mpa', label: 'Minutes per appearance', short: 'MIN/APP', cat: 'Availability', better: 'high',
      season: function (p) { return n(p.ap) ? minutes(p) / n(p.ap) : null; },
      fmt: fmt1, desc: 'Average minutes per appearance. A load and trust signal, not a quality signal on its own.' },
    { key: 'avail', label: 'Availability', short: 'AVAIL%', cat: 'Availability', better: 'high',
      season: function (p) { var t = teamInfo(p); return pctv(n(p.ap), t.games); },
      fmt: fmtPct, desc: 'Appearances as a share of the club’s league games. Context for every per-90 number.' },
    { key: 'min_share', label: 'Minutes share', short: 'MIN%', cat: 'Availability', better: 'high',
      season: function (p) { var t = teamInfo(p); return t.games ? minutes(p) / (t.games * 90) * 100 : null; },
      fmt: fmtPct, desc: 'Minutes played as a share of the club’s possible league minutes.' },
    { key: 'goal_share', label: 'Team goal share', short: 'TEAM G%', cat: 'Availability', better: 'high',
      season: function (p) { var t = teamInfo(p); return t.gf ? n(p.gl) / t.gf * 100 : null; },
      fmt: fmtPct, desc: 'Share of the club’s league goals scored by the player. Useful for role and dependency context.' },
    { key: 'surplus_pct', label: 'Value vs market', short: 'VAL%', cat: 'Market', better: 'high',
      season: function (p) { return p.val > 0 ? (n(p.kv) - n(p.val)) / n(p.val) * 100 : null; },
      fmt: fmtSignedPct, desc: 'Kestrel model value relative to the listed market value. A model gap, not a price guarantee.' }
  ];

  var KEEPER = [
    { key: 'savepct', label: 'Save percentage', short: 'SAVE%', cat: 'Shot stopping', better: 'high', season: function (p) { return raw(p, 'savepct'); }, fmt: fmtPct, desc: 'Shots saved as a share of shots on target. Team defence and shot quality matter.' },
    { key: 'cs_rate', label: 'Clean-sheet rate', short: 'CS%', cat: 'Shot stopping', better: 'high', season: function (p) { return pctv(n(p.st && p.st.cs), n(p.ap)); }, fmt: fmtPct, desc: 'Clean sheets as a share of appearances. A team-influenced measure.' },
    { key: 'passPct', label: 'Pass accuracy', short: 'PASS%', cat: 'Distribution', better: 'high', season: function (p) { return raw(p, 'passPct'); }, fmt: fmtPct, desc: 'Completed passes as a share of attempted passes.' },
    { key: 'pc90', label: 'Completed passes', short: 'PC/90', cat: 'Distribution', better: 'high', season: function (p) { var q = raw(p, 'pass90'), a = raw(p, 'passPct'); return q == null || a == null ? null : q * a / 100 * per90(p); }, p90: function (p) { var q = raw(p, 'pass90'), a = raw(p, 'passPct'); return q == null || a == null ? null : q * a / 100; }, fmt: fmt1, desc: 'Completed passes per 90, combining volume and accuracy.' },
    { key: 'prog90', label: 'Progressive actions', short: 'PROG/90', cat: 'Distribution', better: 'high', season: function (p) { return raw(p, 'prog') == null ? null : raw(p, 'prog') * per90(p); }, p90: function (p) { return raw(p, 'prog'); }, fmt: fmt1, desc: 'Progressive actions per 90. For a keeper, read as build-up involvement.' },
    { key: 'aer90', label: 'Aerials won', short: 'AER/90', cat: 'Command', better: 'high', season: function (p) { return raw(p, 'aer90') == null ? null : raw(p, 'aer90') * per90(p); }, p90: function (p) { return raw(p, 'aer90'); }, fmt: fmt1, desc: 'Aerial duels won per 90, a proxy for command of the box.' },
    { key: 'duel', label: 'Duels won', short: 'DUEL%', cat: 'Command', better: 'high', season: function (p) { return raw(p, 'duel'); }, fmt: fmtPct, desc: 'Share of duels won, including aerial and ground contests.' },
    { key: 'card90', label: 'Cards', short: 'CARD/90', cat: 'Discipline', better: 'low', season: function (p) { return n(p.yc) + n(p.rc); }, p90: function (p) { var q = per90(p); return q ? (n(p.yc) + n(p.rc)) / q : null; }, fmt: fmt2, desc: 'Yellow and red cards per 90. Lower is better.' },
    { key: 'mpa', label: 'Minutes per appearance', short: 'MIN/APP', cat: 'Availability', better: 'high', season: function (p) { return n(p.ap) ? minutes(p) / n(p.ap) : null; }, fmt: fmt1, desc: 'Average minutes per appearance.' },
    { key: 'avail', label: 'Availability', short: 'AVAIL%', cat: 'Availability', better: 'high', season: function (p) { var t = teamInfo(p); return pctv(n(p.ap), t.games); }, fmt: fmtPct, desc: 'Appearances as a share of the club’s league games.' },
    { key: 'min_share', label: 'Minutes share', short: 'MIN%', cat: 'Availability', better: 'high', season: function (p) { var t = teamInfo(p); return t.games ? minutes(p) / (t.games * 90) * 100 : null; }, fmt: fmtPct, desc: 'Minutes played as a share of the club’s possible league minutes.' },
    { key: 'surplus_pct', label: 'Value vs market', short: 'VAL%', cat: 'Market', better: 'high', season: function (p) { return p.val > 0 ? (n(p.kv) - n(p.val)) / n(p.val) * 100 : null; }, fmt: fmtSignedPct, desc: 'Kestrel model value relative to the listed market value.' }
  ];

  var FIELD_INDEX = [
    { key: 'finishing', label: 'Finishing', short: 'FIN', color: 'var(--coral)', parts: [['g_xg', 0.4], ['xg_shot', 0.25], ['conv', 0.2], ['g90', 0.15]] },
    { key: 'creation', label: 'Creation', short: 'CRE', color: 'var(--brand)', parts: [['kp90', 0.3], ['bc90', 0.25], ['xa_kp', 0.25], ['a_xa', 0.2]] },
    { key: 'progression', label: 'Progression', short: 'PRO', color: 'var(--sky)', parts: [['prog90', 0.45], ['pc90', 0.3], ['dr90', 0.25]] },
    { key: 'defending', label: 'Defending', short: 'DEF', color: 'var(--gold)', parts: [['def90', 0.3], ['ti90', 0.25], ['rec90', 0.25], ['duel', 0.2]] },
    { key: 'security', label: 'Security', short: 'SEC', color: 'var(--brand-2)', parts: [['passPct', 0.55], ['pc90', 0.45]] },
    { key: 'availability', label: 'Availability', short: 'AVA', color: 'var(--muted)', parts: [['avail', 0.6], ['min_share', 0.4]] }
  ];
  var GK_INDEX = [
    { key: 'shot', label: 'Shot stopping', short: 'SAV', color: 'var(--brand)', parts: [['savepct', 0.7], ['cs_rate', 0.3]] },
    { key: 'distribution', label: 'Distribution', short: 'DIS', color: 'var(--sky)', parts: [['passPct', 0.4], ['pc90', 0.35], ['prog90', 0.25]] },
    { key: 'command', label: 'Command', short: 'CMD', color: 'var(--gold)', parts: [['aer90', 0.6], ['duel', 0.4]] },
    { key: 'availability', label: 'Availability', short: 'AVA', color: 'var(--muted)', parts: [['avail', 0.6], ['mpa', 0.4]] }
  ];

  function defsFor(p) { return isGK(p) ? KEEPER : FIELD; }
  function defMap(p) { var out = {}; defsFor(p).forEach(function (d) { out[d.key] = d; }); return out; }
  function cohort(p) {
    if (global.KVIZ && global.KVIZ.playerCohort) return global.KVIZ.playerCohort(p);
    var g = p.g || p.pos;
    var pool = (KD.playersByLeague[p.l] || []).filter(function (x) { return (x.g || x.pos) === g && n(x.min) >= 200; });
    if (pool.length < 8) pool = KD.players.filter(function (x) { return (x.g || x.pos) === g && n(x.min) >= 200; });
    if (!pool.length) pool = [p];
    if (pool.indexOf(p) < 0) pool.push(p);
    return pool;
  }
  function rank(value, list, better) {
    if (value == null || !isFinite(value) || !list.length) return 50;
    var less = 0, equal = 0, sign = better === 'low' ? -1 : 1;
    list.forEach(function (v) { if (!isFinite(v)) return; var a = v * sign, b = value * sign; if (a < b) less++; else if (a === b) equal++; });
    return clamp(((less + equal * 0.5) / list.length) * 100);
  }
  function baseValue(p, key) {
    if (key === 'g90' || key === 'dr90' || key === 'passPct') return raw(p, key);
    var d = defMap(p)[key];
    if (!d) return null;
    var a = d.season ? d.season(p) : null;
    return a == null && d.p90 ? d.p90(p) : a;
  }
  function scorePart(p, key, pool, vals) {
    if (vals && vals[key] && vals[key].score != null) return vals[key].score;
    var d = defMap(p)[key];
    var better = d ? d.better : 'high';
    var list = pool.map(function (x) { return baseValue(x, key); }).filter(function (v) { return v != null && isFinite(v); });
    return rank(baseValue(p, key), list, better);
  }
  function indexScore(p, pool, ix, vals) {
    var total = 0, weight = 0;
    ix.parts.forEach(function (part) {
      var sc = scorePart(p, part[0], pool, vals);
      if (sc == null) return;
      total += sc * part[1]; weight += part[1];
    });
    return weight ? clamp(total / weight) : 50;
  }
  function overallWeights(p) {
    var g = String(p.g || '').toUpperCase();
    if (g === 'FWD') return { finishing: 0.25, creation: 0.25, progression: 0.2, defending: 0.1, security: 0.1, availability: 0.1 };
    if (g === 'DEF') return { finishing: 0.05, creation: 0.1, progression: 0.15, defending: 0.45, security: 0.15, availability: 0.1 };
    if (isGK(p)) return { shot: 0.4, distribution: 0.3, command: 0.2, availability: 0.1 };
    return { finishing: 0.1, creation: 0.3, progression: 0.25, defending: 0.2, security: 0.1, availability: 0.05 };
  }
  function indices(p, pool, vals) {
    var defs = isGK(p) ? GK_INDEX : FIELD_INDEX;
    var out = defs.map(function (ix) { return { key: ix.key, label: ix.label, short: ix.short, color: ix.color, score: indexScore(p, pool, ix, vals) }; });
    var w = overallWeights(p), total = 0, weight = 0;
    out.forEach(function (ix) { if (w[ix.key] != null) { total += ix.score * w[ix.key]; weight += w[ix.key]; } });
    return { list: out, overall: weight ? clamp(total / weight) : 50 };
  }

  function signature(p) { return [p.min, p.gl, p.as, p.yc, p.rc, p.ap, JSON.stringify(p.st || {})].join('|'); }
  function compute(p) {
    if (p._km && p._kmSig === signature(p)) return p._km;
    var pool = cohort(p), defs = defsFor(p), vals = {};
    defs.forEach(function (d) {
      var season = d.season ? d.season(p) : null;
      var p90 = d.p90 ? d.p90(p) : null;
      vals[d.key] = { season: season == null || !isFinite(season) ? null : season, p90: p90 == null || !isFinite(p90) ? null : p90 };
    });
    defs.forEach(function (d) {
      var key = d.key;
      var primary = vals[key].season != null ? vals[key].season : vals[key].p90;
      var list = pool.map(function (x) { var a = d.season ? d.season(x) : null; return a == null || !isFinite(a) ? (d.p90 ? d.p90(x) : null) : a; }).filter(function (v) { return v != null && isFinite(v); });
      vals[key].score = rank(primary, list, d.better);
    });
    var idx = indices(p, pool, vals);
    var result = { vals: vals, defs: defs, indices: idx, pool: pool };
    p._km = result;
    p._kmSig = signature(p);
    return result;
  }

  KMET.compute = compute;
  KMET.value = function (p, key) {
    var d = defMap(p)[key];
    if (!d) return null;
    var a = d.season ? d.season(p) : null;
    if (a == null && d.p90) a = d.p90(p);
    return a;
  };
  KMET.defs = defsFor;
  KMET.discovery = function () {
    var keys = ['g_xg', 'xg_shot', 'conv', 'kp90', 'bc90', 'xa_kp', 'gi90', 'xgi90', 'pc90', 'prog90', 'ti90', 'def90', 'rec90', 'aer90', 'duel', 'avail', 'min_share', 'surplus_pct'];
    var map = {};
    FIELD.forEach(function (d) { map[d.key] = d; });
    return keys.map(function (k) {
      var d = map[k];
      return [k, d.label + (d.p90 ? ' / 90' : ''), function (p) { var v = d.p90 ? d.p90(p) : null; return v == null && d.season ? d.season(p) : v; }, d.fmt];
    });
  };

  function scoutRead(p, c) {
    var scored = c.defs.filter(function (d) { return c.vals[d.key] && isFinite(c.vals[d.key].score); }).sort(function (a, b) { return c.vals[b.key].score - c.vals[a.key].score; });
    var top = scored.slice(0, 3);
    var low = scored.slice().reverse().filter(function (d) { return c.vals[d.key].score < 40; }).slice(0, 2);
    var first = String(p.n || '').split(' ')[0] || 'The player';
    var topTxt = top.map(function (d) { return d.label.toLowerCase() + ' (' + c.vals[d.key].score + ')'; }).join(', ');
    var lowTxt = low.length ? low.map(function (d) { return d.label.toLowerCase() + ' (' + c.vals[d.key].score + ')'; }).join(', ') : 'no clear weak signal in the qualified sample';
    return { top: top, low: low, text: first + ' ranks highest for ' + topTxt + '. The lower-percentile areas are ' + lowTxt + '.' };
  }

  KMET.profileCard = function (p) {
    var c = compute(p);
    var keys = isGK(p) ? ['savepct', 'cs_rate', 'pc90', 'prog90', 'aer90', 'avail'] : ['g_xg', 'kp90', 'prog90', 'def90', 'duel', 'avail'];
    var rows = keys.map(function (key) {
      var d = null;
      for (var i = 0; i < c.defs.length; i++) if (c.defs[i].key === key) { d = c.defs[i]; break; }
      if (!d) return '';
      var v = c.vals[key];
      var shown = v.p90 != null ? v.p90 : v.season;
      return '<div class="km-profile-row" title="' + U.esc(d.desc) + '"><div class="km-profile-label"><span>' + U.esc(d.label) + '</span><small>p' + v.score + '</small></div>' +
        '<b>' + (shown == null ? '—' : d.fmt(shown)) + '</b><i><em style="width:' + v.score + '%"></em></i></div>';
    }).join('');
    return '<div class="card km-profile-card" data-reveal style="--i:4"><div class="card-head"><h3>Advanced metrics</h3><span class="badge">' + c.defs.length + ' model metrics</span></div>' +
      '<div class="km-profile-list">' + rows + '</div>' +
      '<div class="km-profile-foot">Percentiles vs ' + c.pool.length + ' qualified ' + U.esc(String(p.pos || p.g).toUpperCase()) + ' peers · full ledger below</div></div>';
  };

  KMET.playerSection = function (p) {
    var c = compute(p), lg = KD.league(p.l) || { short: 'League', season: '' }, read = scoutRead(p, c);
    var isKeeper = isGK(p), nMetrics = c.defs.length;
    var cols = c.indices.list.map(function (ix, i) {
      return '<div class="kx-col" style="--kx:' + ix.score + ';--kx-delay:' + (i * 55) + 'ms;--kx-c:' + ix.color + '">' +
        '<div class="kx-col-val"><b>' + ix.score + '</b><small>/100</small></div>' +
        '<div class="kx-col-track"><i></i></div>' +
        '<div class="kx-col-label" title="' + U.esc(ix.label) + '"><span class="kx-full">' + U.esc(ix.label) + '</span><span class="kx-short">' + U.esc(ix.short) + '</span></div>' +
        '<div class="kx-col-raw">percentile</div></div>';
    }).join('');
    var cats = [];
    c.defs.forEach(function (d) { if (cats.indexOf(d.cat) < 0) cats.push(d.cat); });
    var rows = cats.map(function (cat) {
      return '<tr class="km-cat-row"><td colspan="4">' + U.esc(cat) + '</td></tr>' + c.defs.filter(function (d) { return d.cat === cat; }).map(function (d) {
        var v = c.vals[d.key];
        return '<tr><td><div class="km-metric-name">' + U.esc(d.label) + '</div><div class="km-metric-desc">' + U.esc(d.desc) + '</div></td>' +
          '<td class="r num">' + (v.season == null ? '—' : d.fmt(v.season)) + '</td>' +
          '<td class="r num">' + (v.p90 == null ? '—' : d.fmt(v.p90)) + '</td>' +
          '<td class="r"><div class="km-pct"><span class="mono">' + v.score + '</span><i><b style="width:' + v.score + '%"></b></i></div></td></tr>';
      }).join('');
    }).join('');
    var topChips = read.top.map(function (d) { return '<span>' + U.esc(d.label) + ' <b>' + c.vals[d.key].score + '</b></span>'; }).join('');
    var lowChips = read.low.map(function (d) { return '<span class="is-low">' + U.esc(d.label) + ' <b>' + c.vals[d.key].score + '</b></span>'; }).join('');
    return '<section class="km-section" data-km>' +
      '<div class="km-head" data-reveal><div><div class="eyebrow">Advanced metrics · ' + U.esc(lg.short) + ' ' + U.esc(lg.season || '2026/27') + '</div>' +
      '<h2>The game behind the scoreline.</h2><p>' + nMetrics + ' measures derived from the current season record, each placed against ' + c.pool.length + ' qualified ' + U.esc(String(p.pos || p.g).toUpperCase()) + ' peers in ' + U.esc(lg.short) + '.</p></div>' +
      '<span class="km-badge"><i></i>Derived model</span></div>' +
      '<div class="km-top"><div class="card km-index-card" data-reveal><div class="card-head"><div><h3>Advanced profile</h3><p class="km-sub">' + c.indices.list.length + ' percentile composites. ' + (isKeeper ? 'Keeper-specific' : 'Position-weighted') + ' overall score: <b>' + c.indices.overall + '</b>.</p></div><span class="badge">' + c.pool.length + ' peers</span></div><div class="kx-columns km-cols" data-kx-cols>' + cols + '</div></div>' +
      '<div class="card km-read-card" data-reveal><div class="card-head"><div><h3>Model read</h3><p class="km-sub">What the advanced table says first.</p></div><span class="badge">' + U.esc(p.arch || 'Profile') + '</span></div><div class="km-read-body"><p>' + U.esc(read.text) + '</p><div class="km-chips">' + topChips + lowChips + '</div>' +
      '<div class="km-read-foot"><span>Overall index</span><b>' + c.indices.overall + '<small>/100</small></b></div></div></div></div>' +
      '<div class="card km-table-card" data-reveal><div class="card-head"><div><h3>Full metric ledger</h3><p class="km-sub">Season value, per-90 value and percentile. Bar length is the percentile, not the raw value.</p></div><span class="badge">' + nMetrics + ' metrics</span></div>' +
      '<div class="tbl-wrap km-table-wrap"><table class="tbl km-table"><thead><tr><th>Metric</th><th class="r">Season</th><th class="r">Per 90</th><th class="r">Percentile</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<div class="km-note"><b>Method.</b> Advanced metrics are calculated from season aggregates already present in the player record — goals, xG, xA, shots, passes, progression, duels, defensive actions, cards and minutes. Percentiles use the same position cohort as the phase model. They are model estimates, not a licensed event-level Opta, FBref or WhoScored feed. Values refresh when the player record is refreshed.</div></div>' +
    '</section>';
  };

  KMET.mount = function () {
    if (global.KVIZ && global.KVIZ.mountPhase) global.KVIZ.mountPhase(document);
  };
})(window);