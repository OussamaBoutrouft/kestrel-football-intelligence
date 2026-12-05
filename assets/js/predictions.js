/* ==========================================================================
   KESTREL — Player projection lab + competition outlook
   Derived projections from season output, minutes, xG/xA, age and peers.
   ========================================================================== */
(function (global) {
  'use strict';
  var U = global.KIT, KD = global.KD, UI = global.KUI;
  var P = global.KPRED = {};

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function mean(arr) { return arr.length ? arr.reduce(function (s, x) { return s + x; }, 0) / arr.length : 0; }
  function median(arr) {
    if (!arr.length) return 0;
    var s = arr.slice().sort(function (a, b) { return a - b; });
    var m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }
  function percentile(arr, v) {
    if (!arr.length) return 50;
    var lo = 0, hi = arr.length;
    while (lo < hi) { var mid = (lo + hi) >> 1; if (arr[mid] <= v) lo = mid + 1; else hi = mid; }
    return clamp(lo / arr.length * 100, 1, 99);
  }
  function teamShort(t) { return t.short || t.name || '—'; }
  function posLabel(p) { return p.pos || p.g || '—'; }
  function delta(v, digits) { return (v > 0 ? '+' : '') + v.toFixed(digits == null ? 1 : digits); }
  function ordinal(n) {
    var m = Math.round(n) % 100;
    if (m >= 11 && m <= 13) return Math.round(n) + 'th';
    return Math.round(n) + ({ 1: 'st', 2: 'nd', 3: 'rd' }[m % 10] || 'th');
  }

  P.tableFor = function (lg) {
    if (!lg) return [];
    P._tables = P._tables || {};
    if (P._tables[lg.id]) return P._tables[lg.id];
    var rows = KD.table(lg.id);
    if (!rows.length) {
      var map = {};
      KD.teams.filter(function (t) { return t.l === lg.id; }).forEach(function (t) {
        map[t.id] = { id: t.id, team: t, pl: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, gd: 0, pts: 0, group: '', form: '', ppg: 0 };
      });
      (KD.fixturesByLeague[lg.id] || []).forEach(function (f) {
        if (!f.fin || f.hg == null || f.ag == null) return;
        var h = map[f.h], a = map[f.a];
        if (!h || !a) return;
        h.pl++; a.pl++; h.gf += f.hg; h.ga += f.ag; a.gf += f.ag; a.ga += f.hg;
        if (f.hg > f.ag) { h.w++; h.pts += 3; a.l++; }
        else if (f.hg < f.ag) { a.w++; a.pts += 3; h.l++; }
        else { h.d++; a.d++; h.pts++; a.pts++; }
      });
      rows = Object.keys(map).map(function (k) { return map[k]; }).filter(function (r) { return r.pl > 0; });
      rows.forEach(function (r) { r.gd = r.gf - r.ga; r.ppg = r.pl ? r.pts / r.pl : 0; });
      rows.sort(function (a, b) { return b.pts - a.pts || b.gd - a.gd || b.gf - a.gf; });
    }
    P._tables[lg.id] = rows;
    return rows;
  };

  P.teamContext = function () {
    if (P._teamCtx) return P._teamCtx;
    var map = {};
    KD.teams.forEach(function (t) {
      var table = P.tableFor(KD.league(t.l));
      var row = table.find(function (r) { return r.id === t.id; });
      var fix = KD.fixturesByLeague[t.l] || [];
      var rem = 0;
      fix.forEach(function (f) {
        if (!f.fin && f.d >= KD.today && (f.h === t.id || f.a === t.id)) rem++;
      });
      map[t.id] = { row: row || null, rem: rem, tableN: table.length };
    });
    P._teamCtx = map;
    return map;
  };

  P.cohorts = function () {
    if (P._cohorts) return P._cohorts;
    var map = {};
    KD.players.forEach(function (p) {
      if (!(p.val > 0) || !p.age || p.min < 250) return;
      var g = p.g || 'MID';
      map[g] = map[g] || {};
      (map[g][p.age] = map[g][p.age] || []).push(p.val);
    });
    Object.keys(map).forEach(function (g) {
      Object.keys(map[g]).forEach(function (a) { map[g][a].sort(function (x, y) { return x - y; }); });
    });
    P._cohorts = map;
    return map;
  };

  P.peers = function (p) {
    var cohorts = P.cohorts();
    var byAge = cohorts[p.g || 'MID'] || {};
    function gather(spread) {
      var out = [];
      for (var a = p.age - spread; a <= p.age + spread; a++) {
        var arr = byAge[a];
        if (arr) out = out.concat(arr);
      }
      return out.sort(function (x, y) { return x - y; });
    }
    var vals = gather(2);
    if (vals.length < 12) vals = gather(4);
    if (vals.length < 8) vals = gather(8);
    var q1 = vals.length ? vals[Math.floor(vals.length * .25)] : 0;
    var q3 = vals.length ? vals[Math.floor(vals.length * .75)] : 0;
    return { vals: vals, n: vals.length, median: vals.length ? vals[Math.floor(vals.length / 2)] : 0, p25: q1, p75: q3 };
  };

  function ageCurve(age) {
    if (age <= 20) return 1.12;
    if (age <= 23) return 1.08;
    if (age <= 26) return 1.03;
    if (age <= 28) return 0.99;
    if (age <= 30) return 0.92;
    if (age <= 32) return 0.84;
    if (age <= 34) return 0.74;
    return 0.64;
  }

  P.get = function (p) {
    if (p._proj) return p._proj;
    var ctx = (P.teamContext()[p.t] || { row: null, rem: 8 });
    var played = (ctx.row && ctx.row.pl) || p.ap || 1;
    var seasonRem = ctx.rem == null ? Math.max(0, 34 - played) : ctx.rem;
    var offSeason = seasonRem === 0;
    var rem = offSeason ? 8 : seasonRem;
    var availability = clamp((p.ap || 0) / Math.max(1, played), .25, 1);
    var minPerApp = clamp((p.min || 0) / Math.max(1, p.ap || 1), 18, 90);
    var projMin = clamp(rem * availability * minPerApp * .92, 0, rem * 90);
    var n90 = projMin / 90;
    var g90 = (p.st && p.st.g90) || 0;
    var a90 = (p.st && p.st.a90) || 0;
    var xg90 = (p.st && p.st.xg90) || 0;
    var xa90 = (p.st && p.st.xa90) || 0;
    var projG = (.40 * g90 + .60 * xg90) * n90;
    var projA = (.40 * a90 + .60 * xa90) * n90;
    var projGA = projG + projA;
    var projGA90 = n90 > .4 ? projGA / n90 : 0;
    var actualGA90 = (p.min || 0) ? ((p.gl || 0) + (p.as || 0)) / p.min * 90 : 0;
    var expGA90 = xg90 + xa90;
    var lift = expGA90 - actualGA90;
    var rating = p.rating || 6.5;
    var projRating = clamp(rating + .16 * ((xg90 - g90) + (xa90 - a90)), 5.2, 9.8);
    var projKs = clamp((p.ks || 50) + .04 * ((p.pot || p.ks || 50) - (p.ks || 50)) + (projRating - rating) * 8, 30, 99);
    var peers = P.peers(p);
    var peerValue = peers.median || null;
    var valueGap = (peerValue && p.val) ? (p.val / peerValue - 1) : null;
    var valuePct = (p.val && peers.vals.length) ? percentile(peers.vals, p.val) : null;
    var futureValue = null, futureUpside = null;
    if (p.val) {
      var perf = 1 + clamp((projKs - (p.ks || 50)) / 100, -.18, .18) * .65;
      var ceiling = 1 + clamp(((p.pot || p.ks || 50) - (p.ks || 50)) / 100, 0, .30) * .28;
      futureValue = clamp(p.val * ageCurve(p.age || 24) * perf * ceiling, .05, 420);
      futureUpside = (futureValue / p.val - 1) * 100;
    }
    var confidence = clamp(42 + Math.min(24, (p.min || 0) / 90) + Math.min(18, rem * 1.2) + ((p.ap || 0) >= 8 ? 7 : 0), 42, 96);
    var out = {
      p: p, projMin: projMin, projApps: minPerApp ? projMin / minPerApp : 0, remaining: seasonRem, window: rem, offSeason: offSeason,
      projG: projG, projA: projA, projGA: projGA, projGA90: projGA90, projRating: projRating, projKs: projKs,
      actualGA90: actualGA90, expGA90: expGA90, lift: lift, valueGap: valueGap, valuePct: valuePct,
      peerValue: peerValue, peerN: peers.n, peerP25: peers.p25, peerP75: peers.p75,
      futureValue: futureValue, futureUpside: futureUpside, confidence: confidence,
      marketTag: valuePct == null ? 'No value' : valuePct >= 88 ? 'Premium' : valuePct <= 25 ? 'Below peers' : 'At peer level'
    };
    p._proj = out;
    return out;
  };

  P.lenses = {
    performance: { label: 'Performance', short: 'PROJ', sub: 'Projected output, minutes and score' },
    value: { label: 'Market value', short: 'VAL', sub: 'Peer regression and 12-month value' },
    regression: { label: 'Regression', short: 'REG', sub: 'Finishing and creation versus expected' },
    breakout: { label: 'Breakout', short: 'U23', sub: 'Young profiles with a rising ceiling' }
  };

  P.list = function (opts) {
    opts = opts || {};
    var league = Number(opts.league || 0);
    var pos = opts.pos || '';
    var ageMax = Number(opts.ageMax || 0);
    var minMin = Number(opts.minMin || 400);
    var lens = P.lenses[opts.lens] ? opts.lens : 'performance';
    var pool = KD.players.filter(function (p) {
      if (league && p.l !== league) return false;
      if (pos && p.g !== pos) return false;
      if (ageMax && p.age > ageMax) return false;
      if ((p.min || 0) < minMin) return false;
      if (lens === 'value' && !(p.val > 0)) return false;
      return true;
    });
    var out = pool.map(function (p) { return { p: p, v: P.get(p) }; }).filter(function (x) { return x.v.projMin > 0; });
    if (lens === 'value') {
      out = out.filter(function (x) { return x.p.val >= 1 && x.v.projKs >= 45; });
      out.sort(function (a, b) { return (b.v.futureValue - b.p.val) - (a.v.futureValue - a.p.val); });
    } else if (lens === 'regression') {
      out.sort(function (a, b) {
        var sa = a.v.lift * .62 + (a.v.projKs - 50) * .012;
        var sb = b.v.lift * .62 + (b.v.projKs - 50) * .012;
        return sb - sa;
      });
    } else if (lens === 'breakout') {
      out = out.filter(function (x) { return x.p.age <= 23 && (x.p.ks || 0) >= 70 && (x.p.pot || 0) >= 88; });
      out.sort(function (a, b) {
        var sa = ((b.p.pot || 0) - b.p.ks) * .9 + b.v.projKs * .2 + (b.v.futureUpside || 0) * .15;
        var sb = ((a.p.pot || 0) - a.p.ks) * .9 + a.v.projKs * .2 + (a.v.futureUpside || 0) * .15;
        return sa - sb;
      });
    } else {
      out.sort(function (a, b) {
        var sa = a.v.projKs * .58 + Math.min(20, a.v.projGA90 * 12) * .42;
        var sb = b.v.projKs * .58 + Math.min(20, b.v.projGA90 * 12) * .42;
        return sb - sa;
      });
    }
    return out;
  };

  function tagClass(tag) {
    if (!tag) return '';
    if (/Below|rise|Under/i.test(tag)) return ' is-under';
    if (/Premium|risk|above/i.test(tag)) return ' is-over';
    return '';
  }

  function peerBar(v) {
    var pct = v.valuePct == null ? v.projKs : v.valuePct;
    return '<div class="pp-peer"><div class="pp-peer-top"><span>Peer position</span><b>' + ordinal(pct) + '</b></div>' +
      '<div class="pp-peer-bar"><i style="width:' + pct.toFixed(1) + '%"></i><em style="left:' + pct.toFixed(1) + '%"></em></div></div>';
  }

  function valueLine(v) {
    if (v.futureValue == null) return '<span class="pp-muted">No market value</span>';
    return U.money(v.futureValue) + ' <em class="' + (v.futureUpside >= 0 ? 'pp-up' : 'pp-down') + '">' + delta(v.futureUpside, 0) + '%</em>';
  }

  P.card = function (x, rank, opts) {
    var p = x.p, v = x.v, t = KD.team(p.t), lg = KD.league(p.l);
    opts = opts || {};
    return '<article class="pp-card" data-reveal style="--i:' + (opts.i || 0) + '">' +
      '<a class="pp-card-media" href="#/player/' + p.id + '" aria-label="' + U.esc(p.n) + '">' +
      '<span class="pp-rank">' + String(rank).padStart(2, '0') + '</span>' +
      '<span class="pp-kst"><small>PROJ</small><b>' + Math.round(v.projKs) + '</b></span>' +
      UI.photo(p, 'face') +
      '<span class="pp-club" title="' + U.esc(t.name) + '">' + UI.teamBadge(p.t, 26) + '</span>' +
      '</a>' +
      '<div class="pp-card-body">' +
      '<div class="pp-name-row"><a class="pp-name" href="#/player/' + p.id + '">' + U.esc(p.n) + '</a><span class="pp-nat">' + U.esc(p.nat || '—') + '</span></div>' +
      '<div class="pp-meta">' + U.esc(teamShort(t)) + ' · ' + U.esc(posLabel(p)) + ' · ' + p.age + 'y <span>·</span> ' + U.esc(lg.name) + '</div>' +
      '<div class="pp-score-line"><b>' + Math.round(v.projKs) + '</b><span>projected Kestrel</span><em class="' + (v.projKs >= p.ks ? 'pp-up' : 'pp-down') + '">' + delta(v.projKs - p.ks) + '</em></div>' +
      '<div class="pp-metrics">' +
      '<div><b>' + v.projG.toFixed(1) + '</b><span>proj. goals</span></div>' +
      '<div><b>' + v.projA.toFixed(1) + '</b><span>proj. assists</span></div>' +
      '<div><b>' + (v.futureValue == null ? '—' : U.money(v.futureValue)) + '</b><span>12-mo value</span></div>' +
      '</div>' +
      '<div class="pp-subline"><span>' + Math.round(v.projMin) + ' min · ' + (v.offSeason ? '8-game model window' : v.remaining + ' team ' + (v.remaining === 1 ? 'game' : 'games') + ' left') + '</span><span class="pp-tag' + tagClass(v.marketTag) + '">' + U.esc(v.marketTag) + '</span></div>' +
      peerBar(v) +
      '<div class="pp-card-foot"><span>' + U.esc(v.futureUpside == null ? '—' : delta(v.futureUpside, 0) + '% value path') + '</span><button class="mini-btn" data-save="' + p.id + '" title="Shortlist">' + U.icon('star', 12) + '</button></div>' +
      '</div></article>';
  };

  P.feature = function (x, lens) {
    var p = x.p, v = x.v, t = KD.team(p.t), lg = KD.league(p.l);
    var pct = v.valuePct == null ? null : Math.round(v.valuePct);
    return '<article class="pp-feature" data-reveal>' +
      '<a class="pp-feature-media" href="#/player/' + p.id + '">' +
      '<span class="pp-feature-label">' + U.esc((P.lenses[lens] || P.lenses.performance).label) + ' leader</span>' +
      UI.photo(p, 'face') +
      '<span class="pp-feature-club">' + UI.teamBadge(p.t, 34) + '<b>' + U.esc(teamShort(t)) + '</b></span>' +
      '</a>' +
      '<div class="pp-feature-body">' +
      '<div class="pp-feature-eye">Projection lab · ' + U.esc(lg.name) + '</div>' +
      '<div class="pp-feature-name"><h3>' + U.esc(p.n) + '</h3><span class="pp-nat">' + U.esc(p.nat || '—') + '</span></div>' +
      '<p class="pp-feature-meta">' + U.esc(posLabel(p)) + ' · ' + p.age + ' years · ' + Math.round(v.projMin) + ' projected minutes across ' + (v.offSeason ? 'an 8-game model window' : v.remaining + ' team ' + (v.remaining === 1 ? 'game' : 'games')) + '</p>' +
      '<div class="pp-feature-score"><div><b>' + Math.round(v.projKs) + '</b><span>PROJECTED KESTREL</span></div><em class="' + (v.projKs >= p.ks ? 'pp-up' : 'pp-down') + '">' + delta(v.projKs - p.ks) + '</em></div>' +
      '<div class="pp-feature-grid">' +
      '<div><b>' + v.projG.toFixed(1) + 'G</b><span>projected goals</span></div>' +
      '<div><b>' + v.projA.toFixed(1) + 'A</b><span>projected assists</span></div>' +
      '<div><b>' + (v.futureValue == null ? '—' : U.money(v.futureValue)) + '</b><span>12-mo value</span></div>' +
      '<div><b>' + (pct == null ? '—' : 'Top ' + Math.max(1, 100 - pct) + '%') + '</b><span>value peer rank</span></div>' +
      '</div>' +
      '<div class="pp-feature-note"><span class="pp-tag' + tagClass(v.marketTag) + '">' + U.esc(v.marketTag) + '</span>' +
      '<span>' + (v.lift >= 0 ? 'Finishing ' + Math.abs(v.lift).toFixed(2) + ' below expected — regression supports the projection.' : 'Finishing ' + Math.abs(v.lift).toFixed(2) + ' above expected — the model regresses it back.') + '</span></div>' +
      '<div class="pp-feature-actions"><a class="btn btn-brand btn-sm" href="#/player/' + p.id + '">Open profile ' + U.icon('arrowUpRight', 13) + '</a><button class="btn btn-sm" data-save="' + p.id + '">' + U.icon('star', 13) + ' Shortlist</button><span class="pp-confidence">Model confidence <b>' + Math.round(v.confidence) + '%</b></span></div>' +
      '</div></article>';
  };

  function query(base, opts) {
    var q = new URLSearchParams();
    q.set('view', base);
    if (opts.league) q.set('league', opts.league);
    if (opts.lens) q.set('lens', opts.lens);
    if (opts.pos) q.set('pos', opts.pos);
    if (opts.ageMax) q.set('ageMax', opts.ageMax);
    if (opts.minMin && Number(opts.minMin) !== 400) q.set('minMin', opts.minMin);
    return '#/predictions?' + q.toString();
  }

  P.lensCounts = function (opts) {
    var out = {};
    Object.keys(P.lenses).forEach(function (k) { out[k] = P.list(Object.assign({}, opts, { lens: k })).length; });
    return out;
  };

  P.playerLab = function (opts) {
    var lens = P.lenses[opts.lens] ? opts.lens : 'performance';
    var list = P.list(opts);
    var scopeCount = KD.players.filter(function (p) {
      if (opts.league && p.l !== Number(opts.league)) return false;
      if (opts.pos && p.g !== opts.pos) return false;
      if (opts.ageMax && p.age > Number(opts.ageMax)) return false;
      return (p.min || 0) >= Number(opts.minMin || 400);
    }).length;
    var projected = list.map(function (x) { return x.v; });
    var med = median(projected.map(function (v) { return v.projKs; }));
    var under = list.filter(function (x) { return x.v.valuePct != null && x.v.valuePct <= 25; }).length;
    var avgConf = projected.length ? mean(projected.map(function (v) { return v.confidence; })) : 0;
    var counts = P.lensCounts(opts);
    var lensLinks = Object.keys(P.lenses).map(function (k) {
      return '<a class="pp-lens' + (k === lens ? ' active' : '') + '" href="' + query('players', Object.assign({}, opts, { lens: k })) + '"><span>' + P.lenses[k].label + '<small>' + P.lenses[k].short + '</small></span><em>' + U.num(counts[k] || 0) + '</em></a>';
    }).join('');
    var leagues = KD.leagues.slice().sort(function (a, b) { return a.name.localeCompare(b.name); });
    var html = '<div class="shell pp-shell">' +
      '<div class="pp-lab-head" data-reveal><div><div class="eyebrow">Player projections · regression lab</div><h2>Project the next window,<br>not the last one.</h2><p class="sub">Minutes, xG/xA, finishing regression and peer valuation combine into a rest-of-season outlook. Every card is a signal, not a guarantee.</p></div>' +
      '<div class="pp-scope"><span class="chip"><span class="dot"></span>' + U.num(scopeCount) + ' players in scope</span><span class="pp-model-note">Kestrel projection model</span></div></div>' +
      '<div class="pp-toolbar" data-reveal>' +
      '<div class="pp-lenses">' + lensLinks + '</div>' +
      '<div class="pp-filters">' +
      '<label>Competition<select id="ppLeague"><option value="0">All competitions</option>' + leagues.map(function (l) { return '<option value="' + l.id + '"' + (Number(opts.league) === l.id ? ' selected' : '') + '>' + U.esc(l.name) + '</option>'; }).join('') + '</select></label>' +
      '<label>Position<select id="ppPos"><option value="">All roles</option>' + ['GK', 'DEF', 'MID', 'FWD'].map(function (g) { return '<option value="' + g + '"' + (opts.pos === g ? ' selected' : '') + '>' + ({ GK: 'Goalkeepers', DEF: 'Defenders', MID: 'Midfielders', FWD: 'Forwards' })[g] + '</option>'; }).join('') + '</select></label>' +
      '<label>Max age<select id="ppAge"><option value="0">Any age</option>' + [21, 23, 25, 27, 30].map(function (a) { return '<option value="' + a + '"' + (Number(opts.ageMax) === a ? ' selected' : '') + '>≤ ' + a + '</option>'; }).join('') + '</select></label>' +
      '<label>Minutes<select id="ppMin"><option value="400"' + (Number(opts.minMin || 400) === 400 ? ' selected' : '') + '>400+</option><option value="600"' + (Number(opts.minMin || 400) === 600 ? ' selected' : '') + '>600+</option><option value="900"' + (Number(opts.minMin || 400) === 900 ? ' selected' : '') + '>900+</option><option value="1200"' + (Number(opts.minMin || 400) === 1200 ? ' selected' : '') + '>1,200+</option></select></label>' +
      '</div></div>' +
      '<div class="pp-kpis" data-reveal>' +
      '<div><b>' + U.num(scopeCount) + '</b><span>Players modelled</span></div>' +
      '<div><b>' + Math.round(med) + '</b><span>Median projected score</span></div>' +
      '<div><b>' + U.num(under) + '</b><span>Below peer value</span></div>' +
      '<div><b>' + Math.round(avgConf) + '%</b><span>Average confidence</span></div>' +
      '</div>';
    if (!list.length) {
      html += '<div class="pp-empty"><h3>No players match this brief.</h3><p>Widen the competition, position, age or minutes filter.</p></div>';
    } else {
      html += P.feature(list[0], lens);
      html += '<div class="pp-section-head"><div><div class="eyebrow">' + P.lenses[lens].label + ' board</div><h2>' + (lens === 'value' ? 'Value paths with room to run' : lens === 'regression' ? 'Due a correction' : lens === 'breakout' ? 'The next breakout cohort' : 'The players the model likes next') + '</h2></div><span class="badge">' + list.length + ' ranked</span></div>';
      html += '<div class="pp-grid">' + list.slice(1, 10).map(function (x, i) { return P.card(x, i + 2, { i: i }); }).join('') + '</div>';
    }
    html += '<div class="pp-model-foot"><b>How to read it.</b> Projected goals and assists blend actual output with xG/xA and regress finishing toward expectation. Projected minutes use remaining fixtures and availability. The 12-month value is an age-and-production scenario, while “peer” compares the player with same-position players within two age years. Where a competition has no fixtures left in the current window, the model projects an eight-match off-season window. Derived model — not a guarantee or transfer advice.</div>';
    html += '</div>';
    return { html: html, mount: function (root) { P.mountPlayers(root, opts); } };
  };

  P.mountPlayers = function (root, opts) {
    function go(key, value) {
      var next = Object.assign({}, opts);
      next[key] = value;
      location.hash = query('players', next);
    }
    var map = [['#ppLeague', 'league'], ['#ppPos', 'pos'], ['#ppAge', 'ageMax'], ['#ppMin', 'minMin']];
    map.forEach(function (m) {
      var el = U.$(m[0], root);
      if (el) el.addEventListener('change', function () { go(m[1], el.value); });
    });
  };

  P.outlook = function (lg) {
    if (!lg) return null;
    var rows = P.tableFor(lg).map(function (r) { return Object.assign({}, r); });
    if (!rows.length) return null;
    var fix = KD.fixturesByLeague[lg.id] || [];
    var remBy = {};
    fix.forEach(function (f) {
      if (f.fin || f.d < KD.today) return;
      remBy[f.h] = (remBy[f.h] || 0) + 1;
      remBy[f.a] = (remBy[f.a] || 0) + 1;
    });
    var avgPpg = mean(rows.map(function (r) { return r.ppg || 0; }));
    rows.forEach(function (r, i) {
      r.currentRank = i + 1;
      r.rem = remBy[r.id] || 0;
      var ppg = r.pl ? r.pts / r.pl : 0;
      var adj = avgPpg + (ppg - avgPpg) * .84;
      r.projPts = r.pts + adj * r.rem;
      r.strength = r.projPts + (r.gd || 0) * .12 + (KD.team(r.id).ks || 50) * .055;
    });
    rows.sort(function (a, b) { return b.strength - a.strength; });
    var max = rows[0].strength;
    var exps = rows.map(function (r) { return Math.exp((r.strength - max) / 9); });
    var total = exps.reduce(function (s, x) { return s + x; }, 0) || 1;
    var cut4 = rows.length > 4 ? (rows[3].strength + rows[4].strength) / 2 : rows[Math.min(3, rows.length - 1)].strength;
    var cutRel = rows.length > 4 ? (rows[rows.length - 4].strength + rows[rows.length - 5].strength) / 2 : rows[Math.max(0, rows.length - 4)].strength;
    rows.forEach(function (r, i) {
      r.projRank = i + 1;
      r.move = r.currentRank - r.projRank;
      r.titlePct = Math.round((Math.exp((r.strength - max) / 9) / total) * 100);
      r.top4Pct = rows.length > 4 ? Math.round(clamp(100 / (1 + Math.exp(-(r.strength - cut4) / 4.5)), 2, 96)) : 100;
      r.relPct = rows.length > 4 ? Math.round(clamp(100 / (1 + Math.exp((r.strength - cutRel) / 4.5)), 2, 97)) : 0;
    });
    return { lg: lg, rows: rows, n: rows.length, clubs: KD.teams.filter(function (t) { return t.l === lg.id; }).length, favorite: rows[0], bottom: rows[rows.length - 1] };
  };

  function moveIcon(n) {
    if (n > 0) return '<span class="pp-move up">▲' + n + '</span>';
    if (n < 0) return '<span class="pp-move down">▼' + Math.abs(n) + '</span>';
    return '<span class="pp-move flat">—</span>';
  }

  P.compCard = function (o) {
    var lg = o.lg, fav = o.favorite, bot = o.bottom;
    var topNames = o.rows.slice(0, 4).map(function (r) { return teamShort(r.team); }).join(' · ');
    return '<a class="pp-comp-card" href="#/predictions?view=competitions&league=' + lg.id + '" data-reveal>' +
      '<div class="pp-comp-top"><span class="pp-comp-logo">' + UI.leagueBadge(lg.id, 28) + '</span><div><b>' + U.esc(lg.name) + '</b><span>' + U.esc(lg.cc || '—') + ' · ' + o.clubs + ' clubs</span></div><em>' + U.esc(lg.season || '2026/27') + '</em></div>' +
      '<div class="pp-comp-fav"><span class="pp-comp-crest">' + UI.teamBadge(fav.team.id, 34) + '</span><div><span>MODEL FAVOURITE</span><b>' + U.esc(teamShort(fav.team)) + '</b></div><strong>' + fav.titlePct + '%</strong></div>' +
      '<div class="pp-comp-stats"><div><b>' + Math.round(fav.projPts) + '</b><span>projected pts</span></div><div><b>' + fav.top4Pct + '%</b><span>top four</span></div><div><b>' + bot.relPct + '%</b><span>bottom risk</span></div></div>' +
      '<div class="pp-comp-foot"><span>Top four: ' + U.esc(topNames) + '</span><span>Risk: ' + U.esc(teamShort(bot.team)) + '</span></div>' +
      '</a>';
  };

  P.competitionTable = function (o) {
    return '<div class="pp-table-wrap"><table class="pp-table"><thead><tr><th>#</th><th>Club</th><th>P</th><th>Pts</th><th>Proj.</th><th>Title</th><th>Top 4</th><th>Releg.</th><th>Move</th></tr></thead><tbody>' +
      o.rows.map(function (r) {
        var cls = r.projRank <= 4 ? ' is-top' : r.relPct >= 55 ? ' is-rel' : '';
        return '<tr class="' + cls + '"><td>' + r.projRank + '</td><td><span class="pp-table-team">' + UI.teamBadge(r.team.id, 22) + '<a href="#/team/' + r.id + '">' + U.esc(r.team.name) + '</a></span></td><td>' + r.pl + '</td><td>' + r.pts + '</td><td><b>' + Math.round(r.projPts) + '</b></td><td>' + r.titlePct + '%</td><td>' + r.top4Pct + '%</td><td>' + r.relPct + '%</td><td>' + moveIcon(r.move) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  };

  P.competitionLab = function (opts) {
    var selected = Number(opts.league || 0);
    var leagues = KD.leagues.slice().sort(function (a, b) { return a.name.localeCompare(b.name); });
    var all = [];
    leagues.forEach(function (lg) { var o = P.outlook(lg); if (o) all.push(o); });
    var current = selected ? all.find(function (o) { return o.lg.id === selected; }) : null;
    var html = '<div class="shell pp-shell">' +
      '<div class="pp-lab-head" data-reveal><div><div class="eyebrow">Competition outlook · projected tables</div><h2>The run-in,<br>priced by the model.</h2><p class="sub">Every competition gets a projected finish, title probability, top-four read and relegation risk. Built from current points, remaining fixtures, goal difference and squad strength.</p></div>' +
      '<div class="pp-scope"><span class="chip"><span class="dot"></span>' + all.length + ' competitions</span><span class="pp-model-note">Kestrel competition model</span></div></div>' +
      '<div class="pp-toolbar pp-toolbar-comp" data-reveal><label>Competition<select id="pcLeague"><option value="0">All competitions</option>' + leagues.map(function (l) { return '<option value="' + l.id + '"' + (selected === l.id ? ' selected' : '') + '>' + U.esc(l.name) + '</option>'; }).join('') + '</select></label><span class="pp-model-note">Softmax title odds · logistic top-four and drop risk</span></div>';
    if (current) {
      var fav = current.favorite, bot = current.bottom;
      html += '<div class="pp-comp-kpis" data-reveal><div><b>' + U.esc(teamShort(fav.team)) + '</b><span>Projected champion</span></div><div><b>' + fav.titlePct + '%</b><span>Title probability</span></div><div><b>' + Math.round(fav.projPts) + '</b><span>Projected points</span></div><div><b>' + U.esc(teamShort(bot.team)) + ' · ' + bot.relPct + '%</b><span>Drop risk</span></div></div>';
      html += '<div class="pp-section-head"><div><div class="eyebrow">Projected final table</div><h2>' + U.esc(current.lg.name) + '</h2></div><a class="link-more" href="#/predictions?view=competitions">All competitions ' + U.icon('arrowUpRight', 13) + '</a></div>';
      html += '<div class="pp-table-wrap" data-reveal>' + P.competitionTable(current) + '</div>';
      html += '<div class="pp-section-head" style="margin-top:34px"><div><div class="eyebrow">Rest of the board</div><h2>Other competitions</h2></div></div>';
      html += '<div class="pp-comp-grid">' + all.filter(function (o) { return o.lg.id !== selected; }).slice(0, 6).map(P.compCard).join('') + '</div>';
    } else {
      html += '<div class="pp-comp-grid">' + all.map(P.compCard).join('') + '</div>';
      html += '<div class="pp-model-foot"><b>How to read it.</b> Projected points blend current points per game with the remaining fixture count and regress toward the competition average. Title odds use a softmax on projected strength; top-four and drop risk use a logistic cut-off. These are directional probabilities, not certainties.</div>';
    }
    html += '</div>';
    return { html: html, mount: function (root) {
      var sel = U.$('#pcLeague', root);
      if (sel) sel.addEventListener('change', function () {
        location.hash = '#/predictions?view=competitions' + (sel.value !== '0' ? '&league=' + sel.value : '');
      });
    } };
  };

  P.tabs = function (view, league) {
    function href(v) { return '#/predictions?view=' + v + (league ? '&league=' + league : ''); }
    return '<div class="pred-tabs" data-reveal>' +
      '<a class="pred-tab' + (view === 'players' ? ' active' : '') + '" href="' + href('players') + '">Player projections</a>' +
      '<a class="pred-tab' + (view === 'competitions' ? ' active' : '') + '" href="' + href('competitions') + '">Competition outlook</a>' +
      '<a class="pred-tab' + (view === 'matches' ? ' active' : '') + '" href="' + href('matches') + '">Match board</a>' +
      '</div>';
  };

  P.page = function (ctx, view) {
    var league = Number(ctx.q.get('league') || 0);
    var opts = {
      league: league, lens: ctx.q.get('lens') || 'performance', pos: ctx.q.get('pos') || '',
      ageMax: Number(ctx.q.get('ageMax') || 0), minMin: Number(ctx.q.get('minMin') || 400)
    };
    var isPlayers = view === 'players';
    var title = isPlayers ? 'Player projections' : 'Competition outlook';
    var sub = isPlayers ? 'Project performance, market value and regression signals across every competition and every position.' : 'Projected final tables, title probabilities and relegation risk for every Kestrel competition.';
    var body = isPlayers ? P.playerLab(opts) : P.competitionLab(opts);
    var html = '<div class="page-head"><div class="shell">' +
      '<div class="crumb"><a href="#/">Kestrel</a><span style="opacity:.5">/</span><span>Predictions</span><span style="opacity:.5">/</span><span>' + title + '</span></div>' +
      '<div class="head-row"><div><h1>' + (isPlayers ? 'The projection lab.' : 'The run-in board.') + '</h1><p class="sub">' + sub + '</p></div></div>' +
      P.tabs(view, league) +
      '</div></div>' + body.html;
    return { title: title, html: html, mount: body.mount };
  };

})(window);
