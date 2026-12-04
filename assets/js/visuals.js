/* ==========================================================================
   KESTREL — advanced visual intelligence
   Overlap · landscape · scorecard · spread · head to head
   ========================================================================== */
(function (global) {
  'use strict';
  var U = global.KIT, KD = global.KD, UI = global.KUI;
  var VIZ = global.KVIZ = {};
  var clubCache = {};
  var clubCacheVersion = null;

  var CLUB_METRICS = [
    { k: 'gpg', label: 'Goals / match', short: 'G/M', d: 2, title: 'League goals scored per match' },
    { k: 'xgf', label: 'xG / match', short: 'xG/M', d: 2, title: 'Expected goals created per match' },
    { k: 'chances', label: 'Chances / match', short: 'CH/M', d: 1, title: 'Chances created per match' },
    { k: 'shots', label: 'Shots / match', short: 'SH/M', d: 1, title: 'Shots taken per match' },
    { k: 'passes', label: 'Passes / match', short: 'PAS/M', d: 0, title: 'Passes attempted per match' },
    { k: 'defAct', label: 'Def actions / match', short: 'DEF/M', d: 1, title: 'Tackles, interceptions and clearances per match' },
    { k: 'rating', label: 'Rating', short: 'RTG', d: 2, title: 'Minute-weighted average match rating' }
  ];

  var P_METRICS = [
    { k: 'goals', label: 'Goals / 90', short: 'Goals', d: 2 },
    { k: 'xg', label: 'xG / 90', short: 'xG', d: 2 },
    { k: 'chances', label: 'Chances created / 90', short: 'Chances', d: 2 },
    { k: 'shots', label: 'Shots / 90', short: 'Shots', d: 2 },
    { k: 'aer', label: 'Aerials won / 90', short: 'Aerials', d: 2 },
    { k: 'dribbles', label: 'Dribbles / 90', short: 'Dribbles', d: 2 },
    { k: 'passes', label: 'Passes / 90', short: 'Passes', d: 1 },
    { k: 'defAct', label: 'Def actions / 90', short: 'Def actions', d: 2 },
    { k: 'recoveries', label: 'Recoveries / 90', short: 'Recoveries', d: 2 },
    { k: 'xa', label: 'xA / 90', short: 'xA', d: 2 }
  ];

  var SCORE_KEYS = ['goals', 'xg', 'chances', 'shots', 'aer', 'dribbles', 'passes'];
  var H2H_KEYS = ['goals', 'xg', 'chances', 'dribbles', 'aer', 'passes', 'recoveries'];
  var SPREAD_KEYS = ['chances', 'xg', 'dribbles', 'passes'];

  var GK_METRICS = [
    { k: 'savepct', label: 'Save %', short: 'SV%', d: 1 },
    { k: 'csPct', label: 'Clean sheet %', short: 'CS%', d: 0 },
    { k: 'passPct', label: 'Pass %', short: 'PAS%', d: 1 },
    { k: 'passes', label: 'Passes / 90', short: 'Passes', d: 1 },
    { k: 'recoveries', label: 'Recoveries / 90', short: 'Recoveries', d: 2 },
    { k: 'aer', label: 'Aerials / 90', short: 'Aerials', d: 2 },
    { k: 'defAct', label: 'Def actions / 90', short: 'Def actions', d: 2 }
  ];
  var GK_SCORE_KEYS = ['savepct', 'csPct', 'passPct', 'passes', 'recoveries', 'aer', 'defAct'];
  var GK_H2H_KEYS = ['savepct', 'csPct', 'passPct', 'passes', 'recoveries', 'aer', 'defAct'];
  var GK_SPREAD_KEYS = ['savepct', 'csPct', 'passPct', 'recoveries'];
  function isGK(p) { return !!(p && (p.g === 'GK' || p.pos === 'GK')); }
  function metricsFor(p) { return isGK(p) ? GK_METRICS : P_METRICS; }
  function scoreKeysFor(p) { return isGK(p) ? GK_SCORE_KEYS : SCORE_KEYS; }
  function h2hKeysFor(a, b) { return isGK(a) && isGK(b) ? GK_H2H_KEYS : H2H_KEYS; }
  function spreadKeysFor(p) { return isGK(p) ? GK_SPREAD_KEYS : SPREAD_KEYS; }

  function esc(v) { return U.esc(v == null ? '' : String(v)); }
  function num(v) { return Number(v || 0); }
  function fmt(v, d) { return v == null || isNaN(v) ? '—' : Number(v).toFixed(d == null ? 2 : d); }
  function groupWord(g) {
  return g === 'FWD' ? 'forwards' : g === 'MID' ? 'midfielders' : g === 'DEF' ? 'defenders' : 'goalkeepers';
}

function lastName(name) {
    var bits = String(name || '').trim().split(/\s+/);
    return bits.length > 1 ? bits[bits.length - 1] : bits[0] || '—';
  }
  function safeColor(c) { return /^#[0-9a-fA-F]{3,8}$/.test(c || '') ? c : 'var(--line-strong)'; }
  function meta(list, key) {
    for (var i = 0; i < list.length; i++) if (list[i].k === key) return list[i];
    return list[0];
  }
  function valueOf(p, key) {
    var st = p.st || {};
    var min = Math.max(1, p.min || 0);
    if (key === 'savepct') return num(st.savepct);
    if (key === 'csPct') return p.ap ? num(st.cs) / p.ap * 100 : 0;
    if (key === 'passPct') return num(st.passPct);
    if (key === 'goals') return num(st.g90);
    if (key === 'xg') return num(st.xg90);
    if (key === 'xa') return num(st.xa90);
    if (key === 'chances') return num(st.chances) / min * 90;
    if (key === 'shots') return num(st.sh90);
    if (key === 'aer') return num(st.aer90);
    if (key === 'dribbles') return num(st.dr90);
    if (key === 'passes') return num(st.pass90);
    if (key === 'defAct') return num(st.defAct) || (num(st.tk90) + num(st.int90) + num(st.clr90));
    if (key === 'recoveries') return num(st.rec90);
    return 0;
  }
  function heatLevel(rank, n) {
    if (n <= 1) return 4;
    var pct = (1 - rank / (n - 1)) * 100;
    return Math.max(0, Math.min(4, Math.floor(pct / 20.0001)));
  }
  function topPct(rank, n) {
    if (n <= 1) return 1;
    return Math.max(1, Math.round((rank + 1) / n * 100));
  }

  /* ---------- club model ---------- */
  VIZ.clubRows = function (leagueId) {
    var version = (KD.meta && KD.meta.v) || '1';
    if (clubCacheVersion !== version) { clubCache = {}; clubCacheVersion = version; }
    if (clubCache[leagueId]) return clubCache[leagueId];
    var rows = KD.table(leagueId).map(function (r) {
      var team = KD.team(r.id);
      var ps = KD.playersByTeam[r.id] || [];
      var pl = Math.max(1, r.pl || 0);
      var mins = 0, xg = 0, chances = 0, shots = 0, passes = 0, def = 0, rating = 0;
      ps.forEach(function (p) {
        var m = Math.max(0, p.min || 0);
        var n90 = m / 90;
        var st = p.st || {};
        mins += m;
        xg += num(st.xg90) * n90;
        chances += num(st.chances);
        shots += num(st.sh90) * n90;
        passes += num(st.pass90) * n90;
        def += (num(st.defAct) || (num(st.tk90) + num(st.int90) + num(st.clr90))) * n90;
        rating += num(p.rating) * m;
      });
      return {
        id: r.id, team: team, row: r,
        metrics: {
          gpg: num(r.gf) / pl,
          xgf: xg / pl,
          chances: chances / pl,
          shots: shots / pl,
          passes: passes / pl,
          defAct: def / pl,
          rating: mins ? rating / mins : 0
        },
        ranks: {}
      };
    });
    CLUB_METRICS.forEach(function (m) {
      rows.slice().sort(function (a, b) { return b.metrics[m.k] - a.metrics[m.k]; }).forEach(function (r, i) { r.ranks[m.k] = i; });
    });
    rows.sort(function (a, b) { return b.metrics.gpg - a.metrics.gpg || b.row.pts - a.row.pts; });
    clubCache[leagueId] = rows;
    return rows;
  };

  function clubTip(r) {
    var parts = CLUB_METRICS.slice(0, 6).map(function (m) {
      return m.short + ' ' + fmt(r.metrics[m.k], m.d);
    });
    return '<span class="kv-tip"><b>' + esc(r.team.name) + '</b><span>' + parts.join(' · ') + '</span><span class="kv-tip-sub">' + r.row.pts + ' pts · ' + r.row.pl + ' played</span></span>';
  }

  function clubScorecard(lg, rows, opts) {
    opts = opts || {};
    var n = rows.length;
    var highlight = opts.highlight || 0;
    var head = CLUB_METRICS.map(function (m) {
      return '<th class="c" title="' + esc(m.title) + '">' + m.short + '</th>';
    }).join('');
    var body = rows.map(function (r, i) {
      var on = Number(r.id) === Number(highlight);
      var cells = CLUB_METRICS.map(function (m) {
        var rank = r.ranks[m.k];
        var level = heatLevel(rank, n);
        return '<td class="c"><span class="kv-heat kv-heat-' + level + '" title="' + esc(m.label + ': ' + fmt(r.metrics[m.k], m.d) + ' · #' + (rank + 1) + ' of ' + n) + '">' + fmt(r.metrics[m.k], m.d) + '</span></td>';
      }).join('');
      return '<tr class="' + (on ? 'kv-row-on' : '') + '">' +
        '<td class="c kv-sc-rank">' + (i + 1) + '</td>' +
        '<td><a class="kv-sc-name" href="#/team/' + r.id + '">' + UI.teamBadge(r.id, 26, 'kv-crest') + '<span><b>' + esc(r.team.name) + '</b><small>' + (on ? '<i class="kv-you-pill">This club</i>' : esc(lg.short) + ' · ' + r.row.w + 'W') + '</small></span></a></td>' +
        cells + '</tr>';
    }).join('');
    return '<div class="card kv-card kv-score-card" data-reveal id="kvClubScorecard">' +
      '<div class="card-head kv-card-head"><div><h3>' + (opts.title || 'Club scorecard.') + '</h3><p class="kv-card-sub">Per-match output, shaded by rank inside the competition. One heat scale, seven decisions.</p></div><span class="badge">' + n + ' clubs</span></div>' +
      '<div class="kv-mobile-hint">Swipe across all seven measures <span>→</span></div>' +
      '<div class="kv-score-scroll"><table class="kv-score-table"><thead><tr><th class="c kv-sc-rank">#</th><th>Club</th>' + head + '</tr></thead><tbody>' + body + '</tbody></table></div>' +
      '<div class="kv-chart-foot"><span>Goals, xG, chances, shots, passes and defensive actions are per league match. Rating is minute-weighted.</span><span class="mono">' + esc(lg.season) + '</span></div>' +
    '</div>';
  }

  /* ---------- overlap ---------- */
  function vennMarkup(lg, rows) {
    var n = rows.length;
    var qn = Math.max(1, Math.ceil(n * 0.25));
    var keys = ['gpg', 'xgf', 'chances'];
    var sets = keys.map(function (k) {
      return rows.filter(function (r) { return r.ranks[k] < qn; });
    });
    var members = {};
    sets.forEach(function (set, si) {
      set.forEach(function (r) { members[r.id] = (members[r.id] || 0) | (1 << si); });
    });
    var triple = rows.filter(function (r) { return members[r.id] === 7; });
    var slots = {
      7: [[370, 305], [325, 320], [415, 320], [300, 285], [440, 285]],
      3: [[340, 98], [420, 98], [380, 145], [315, 75], [445, 75]],
      5: [[264, 280], [220, 314], [243, 370], [295, 372], [204, 362]],
      6: [[496, 280], [540, 314], [517, 370], [465, 372], [556, 362]],
      1: [[210, 120], [150, 180], [118, 245], [130, 310], [165, 370]],
      2: [[550, 120], [610, 180], [642, 245], [630, 310], [595, 370]],
      4: [[300, 472], [380, 505], [460, 472], [262, 474], [498, 474]]
    };
    var grouped = {};
    rows.forEach(function (r) {
      var mask = members[r.id] || 0;
      if (!mask) return;
      if (!grouped[mask]) grouped[mask] = [];
      grouped[mask].push(r);
    });
    var nodes = '';
    var idx = 0;
    Object.keys(grouped).forEach(function (mask) {
      var group = grouped[mask];
      var slot = slots[mask] || slots[1];
      if (Number(mask) === 7) {
        slot = group.length === 1 ? [[370, 302]] : group.length === 2 ? [[325, 308], [415, 308]] : [[290, 308], [380, 308], [470, 308], [330, 338], [410, 338]];
      }
      group.sort(function (a, b) { return (b.ranks.gpg + b.ranks.chances + b.ranks.defAct) - (a.ranks.gpg + a.ranks.chances + a.ranks.defAct); });
      group.forEach(function (r, i) {
        var xy = slot[i % slot.length];
        var core = Number(mask) === 7;
        var mini = core && i > 2;
        nodes += '<a class="kv-node' + (core ? ' is-core' : '') + (mini ? ' is-mini' : '') + '" href="#/team/' + r.id + '" style="left:' + (xy[0] / 760 * 100).toFixed(2) + '%;top:' + (xy[1] / 600 * 100).toFixed(2) + '%;--i:' + idx + '" aria-label="' + esc(r.team.name) + '">' +
          '<span class="kv-node-crest">' + UI.teamBadge(r.id, core ? 34 : 31, 'kv-crest') + '</span>' +
          '<span class="kv-node-name">' + esc(r.team.short) + '</span>' + clubTip(r) + '</a>';
        idx++;
      });
    });
    var headline;
    if (triple.length === 1) headline = 'Only ' + esc(triple[0].team.short) + ' is top quartile for all three.';
    else if (triple.length === 2) headline = esc(triple[0].team.short) + ' and ' + esc(triple[1].team.short) + ' own the centre.';
    else if (triple.length > 2) headline = esc(triple[0].team.short) + ' and ' + (triple.length - 1) + ' others own the centre.';
    else headline = 'No club owns all three. The edge is shared.';
    var sub = 'Goals, expected goals and chance creation. The centre is reserved for the clubs that clear the top quartile on all three attacking measures.';
    var labels = [
      'GOALS / MATCH',
      'xG / MATCH',
      'CHANCES / MATCH'
    ];
    var arcPaths = [
      'M 122 128 A 205 205 0 0 1 336 28',
      'M 424 28 A 205 205 0 0 1 638 128',
      'M 277 538 A 205 205 0 0 0 483 538'
    ];
    var colors = ['is-a', 'is-b', 'is-c'];
    var setNames = ['Goals / match', 'xG / match', 'Chances / match'];
    var legend = setNames.map(function (name, i) {
      return '<span class="kv-key"><i class="' + colors[i] + '"></i>' + name + '<b>' + sets[i].length + '</b></span>';
    }).join('');
    return '<div class="card kv-card kv-venn-card" data-reveal>' +
      '<div class="kv-venn-head"><div><div class="eyebrow no-rule">Overlap · ' + esc(lg.short) + ' ' + esc(lg.season) + '</div>' +
      '<h3>' + headline + '</h3><p>' + sub + '</p></div>' +
      '<div class="kv-venn-meta"><b>' + n + '</b><span>clubs measured</span><small>Top quartile · ' + qn + ' per measure</small></div></div>' +
      '<div class="kv-venn-legend">' + legend + '<span class="kv-key is-core-key"><i class="is-core"></i>All three<b>' + triple.length + '</b></span></div>' +
      '<div class="kv-mobile-hint">Swipe to explore the overlap <span>→</span></div>' +
      '<div class="kv-venn-scroll"><div class="kv-venn">' +
        '<svg class="kv-venn-svg" viewBox="0 0 760 600" role="img" aria-label="Three-circle overlap of top-quartile clubs in ' + esc(lg.name) + '">' +
          '<circle class="kv-circle is-a" cx="300" cy="230" r="190"></circle>' +
          '<circle class="kv-circle is-b" cx="460" cy="230" r="190"></circle>' +
          '<circle class="kv-circle is-c" cx="380" cy="360" r="190"></circle>' +
          '<path id="kvArcA" d="' + arcPaths[0] + '" fill="none"></path>' +
          '<path id="kvArcB" d="' + arcPaths[1] + '" fill="none"></path>' +
          '<path id="kvArcC" d="' + arcPaths[2] + '" fill="none"></path>' +
          ['a', 'b', 'c'].map(function (k, i) {
            return '<text class="kv-arc-label is-' + k + '"><textPath href="#kvArc' + k.toUpperCase() + '" startOffset="50%" text-anchor="middle">' + labels[i] + '</textPath></text>';
          }).join('') +
        '</svg>' +
        '<div class="kv-venn-layer">' + nodes + '</div>' +
      '</div></div>' +
      '<div class="kv-chart-foot"><span>Each crest appears once, inside every set it qualifies for. Cut: top ' + Math.round(qn / n * 100) + '% of the league on that measure.</span><span class="mono">' + esc(lg.cc) + ' · ' + esc(lg.season) + '</span></div>' +
    '</div>';
  }

  /* ---------- club landscape ---------- */
  function scatterPositions(rows, xKey, yKey) {
    var xs = rows.map(function (r) { return r.metrics[xKey]; });
    var ys = rows.map(function (r) { return r.metrics[yKey]; });
    var xMin = Math.min.apply(null, xs), xMax = Math.max.apply(null, xs);
    var yMin = Math.min.apply(null, ys), yMax = Math.max.apply(null, ys);
    var xPad = (xMax - xMin || 1) * 0.1, yPad = (yMax - yMin || 1) * 0.12;
    xMin = Math.max(0, xMin - xPad); xMax += xPad; yMin = Math.max(0, yMin - yPad); yMax += yPad;
    var pts = rows.map(function (r) {
      var px = 82 + ((r.metrics[xKey] - xMin) / (xMax - xMin || 1)) * 672;
      var py = 344 - ((r.metrics[yKey] - yMin) / (yMax - yMin || 1)) * 292;
      return { r: r, x: px, y: py };
    });
    for (var pass = 0; pass < 5; pass++) {
      for (var i = 0; i < pts.length; i++) for (var j = i + 1; j < pts.length; j++) {
        var a = pts[i], b = pts[j];
        var dx = b.x - a.x, dy = b.y - a.y;
        var d = Math.sqrt(dx * dx + dy * dy) || 0.1;
        if (d < 44) {
          var push = (44 - d) / 2;
          dx /= d; dy /= d;
          a.x -= dx * push; a.y -= dy * push;
          b.x += dx * push; b.y += dy * push;
        }
      }
      pts.forEach(function (p) { p.x = U.clamp(p.x, 78, 754); p.y = U.clamp(p.y, 40, 352); });
    }
    return { pts: pts, xMin: xMin, xMax: xMax, yMin: yMin, yMax: yMax, xKey: xKey, yKey: yKey };
  }

  function landscape(lg, rows, opts) {
    opts = opts || {};
    var model = scatterPositions(rows, 'chances', 'defAct');
    var xMeta = meta(CLUB_METRICS, 'chances'), yMeta = meta(CLUB_METRICS, 'defAct');
    var n = rows.length;
    var qn = Math.max(1, Math.ceil(n * 0.25));
    var xCut = rows.slice().sort(function (a, b) { return b.metrics.chances - a.metrics.chances; })[qn - 1];
    var yCut = rows.slice().sort(function (a, b) { return b.metrics.defAct - a.metrics.defAct; })[qn - 1];
    var xPct = 82 + ((xCut.metrics.chances - model.xMin) / (model.xMax - model.xMin || 1)) * 672;
    var yPct = 344 - ((yCut.metrics.defAct - model.yMin) / (model.yMax - model.yMin || 1)) * 292;
    var xAvg = rows.reduce(function (s, r) { return s + r.metrics.chances; }, 0) / Math.max(1, n);
    var yAvg = rows.reduce(function (s, r) { return s + r.metrics.defAct; }, 0) / Math.max(1, n);
    var avgX = 82 + ((xAvg - model.xMin) / (model.xMax - model.xMin || 1)) * 672;
    var avgY = 344 - ((yAvg - model.yMin) / (model.yMax - model.yMin || 1)) * 292;
    var highlight = opts.highlight || 0;
    var maxX = rows.slice().sort(function (a, b) { return b.metrics.chances - a.metrics.chances; })[0];
    var maxY = rows.slice().sort(function (a, b) { return b.metrics.defAct - a.metrics.defAct; })[0];
    var marks = model.pts.map(function (pt, i) {
      var r = pt.r;
      var on = Number(r.id) === Number(highlight);
      var label = on || r.id === maxX.id || r.id === maxY.id;
      return '<a class="kv-mark' + (on ? ' is-active' : '') + '" href="#/team/' + r.id + '" style="left:' + (pt.x / 760 * 100).toFixed(2) + '%;top:' + (pt.y / 400 * 100).toFixed(2) + '%;--i:' + i + '" aria-label="' + esc(r.team.name) + '">' +
        '<span class="kv-mark-crest">' + UI.teamBadge(r.id, 36, 'kv-crest') + '</span>' +
        (label ? '<span class="kv-mark-name">' + esc(r.team.short) + '</span>' : '') + clubTip(r) + '</a>';
    }).join('');
    var xTicks = [0, 1, 2, 3, 4].map(function (i) {
      var v = model.xMin + (model.xMax - model.xMin) * i / 4;
      return '<span style="left:' + (82 + i * 168) + 'px">' + fmt(v, xMeta.d) + '</span>';
    }).join('');
    var yTicks = [0, 1, 2, 3, 4].map(function (i) {
      var v = model.yMax - (model.yMax - model.yMin) * i / 4;
      return '<span style="top:' + (52 + i * 73) + 'px">' + fmt(v, yMeta.d) + '</span>';
    }).join('');
    return '<div class="card kv-card kv-landscape-card" data-reveal>' +
      '<div class="card-head kv-card-head"><div><h3>' + (opts.title || 'The league, plotted.') + '</h3><p class="kv-card-sub">Every crest is a club. Creation on the horizontal, defensive volume on the vertical; the shaded corner is the top quartile on both.</p></div><span class="badge">' + n + ' clubs</span></div>' +
      '<div class="kv-mobile-hint">Swipe to explore the plot <span>→</span></div>' +
      '<div class="kv-plot-scroll"><div class="kv-plot">' +
        '<div class="kv-shade" style="left:' + (xPct / 760 * 100).toFixed(2) + '%;top:0;width:' + ((760 - xPct) / 760 * 100).toFixed(2) + '%;height:' + (yPct / 400 * 100).toFixed(2) + '%"><span>Top quartile</span></div>' +
        '<div class="kv-grid-line is-x" style="left:250px"></div>' +
        '<div class="kv-grid-line is-x" style="left:418px"></div>' +
        '<div class="kv-grid-line is-x" style="left:586px"></div>' +
        '<div class="kv-grid-line is-y" style="top:125px"></div>' +
        '<div class="kv-grid-line is-y" style="top:198px"></div>' +
        '<div class="kv-grid-line is-y" style="top:271px"></div>' +
        '<div class="kv-avg-line is-y" style="top:' + (avgY / 400 * 100).toFixed(2) + '%"><span>AVG ' + fmt(yAvg, 1) + '</span></div>' +
        '<div class="kv-avg-line is-x" style="left:' + (avgX / 760 * 100).toFixed(2) + '%"><span>AVG ' + fmt(xAvg, 1) + '</span></div>' +
        '<div class="kv-plot-ticks is-x">' + xTicks + '</div>' +
        '<div class="kv-plot-ticks is-y">' + yTicks + '</div>' +
        '<div class="kv-axis-title is-x">' + xMeta.label + '</div>' +
        '<div class="kv-axis-title is-y">' + yMeta.label + '</div>' +
        marks +
      '</div></div>' +
      '<div class="kv-chart-foot"><span>Axis range is padded to the league. Average lines are raw club means, not a model.</span><span class="mono">Top quartile shaded</span></div>' +
    '</div>';
  }

  function insightCard(lg, rows) {
    function top(k) { return rows.slice().sort(function (a, b) { return b.metrics[k] - a.metrics[k]; })[0]; }
    function mean(k) { return rows.reduce(function (s, r) { return s + r.metrics[k]; }, 0) / Math.max(1, rows.length); }
    var chance = top('chances'), press = top('defAct'), xg = top('xgf');
    return '<aside class="card kv-card kv-insight" data-reveal>' +
      '<div class="eyebrow no-rule">Three signals</div><h3>What the plot says.</h3>' +
      '<ol class="kv-insight-list">' +
        '<li><span class="kv-insight-num">01</span><div><small>Most chances created</small><b>' + esc(chance.team.short) + '</b></div><em>' + fmt(chance.metrics.chances, 1) + '</em></li>' +
        '<li><span class="kv-insight-num">02</span><div><small>Highest xG volume</small><b>' + esc(xg.team.short) + '</b></div><em>' + fmt(xg.metrics.xgf, 2) + '</em></li>' +
        '<li><span class="kv-insight-num">03</span><div><small>Most defensive actions</small><b>' + esc(press.team.short) + '</b></div><em>' + fmt(press.metrics.defAct, 1) + '</em></li>' +
      '</ol>' +
      '<p class="kv-insight-note">The top-right corner is rare: volume in both directions. The bottom-right is a pure creation side; the top-left wins the ball and converts pressure into territory.</p>' +
      '<div class="kv-insight-stats">' +
        '<div><span>Goals / match</span><b>' + fmt(mean('gpg'), 2) + '</b></div>' +
        '<div><span>Chances / match</span><b>' + fmt(mean('chances'), 1) + '</b></div>' +
        '<div><span>Def actions / match</span><b>' + fmt(mean('defAct'), 1) + '</b></div>' +
      '</div>' +
      '<a class="link-more" href="#/league/' + lg.id + '">Open full table ' + U.icon('arrowUpRight', 13) + '</a>' +
    '</aside>';
  }

  VIZ.leagueAnalysis = function (lg) {
    var rows = VIZ.clubRows(lg.id);
    return '<section class="kv-section kv-league-analysis" data-kv>' +
      '<div class="kv-section-head" data-reveal><div><div class="eyebrow">Analysis · ' + rows.length + ' clubs</div><h2>The shape of the league.</h2><p>A table sorts points. These views sort the qualities underneath them: what a club creates, what it gives up, and which crests keep appearing when the measures overlap.</p></div><span class="kv-section-mark">' + esc(lg.season) + '</span></div>' +
      vennMarkup(lg, rows) +
      '<div class="kv-analysis-grid">' + landscape(lg, rows) + insightCard(lg, rows) + '</div>' +
      clubScorecard(lg, rows) +
    '</section>';
  };

  /* ---------- player model ---------- */
  VIZ.playerCohort = function (p) {
    var group = p.g || p.pos;
    var leaguePool = (KD.playersByLeague[p.l] || []).filter(function (x) { return (x.g || x.pos) === group && x.min >= 200; });
    if (leaguePool.length < 8) {
      leaguePool = KD.players.filter(function (x) { return (x.g || x.pos) === group && x.min >= 200; });
    }
    if (!leaguePool.length) leaguePool = (KD.playersByLeague[p.l] || []).filter(function (x) { return (x.g || x.pos) === group; });
    if (leaguePool.indexOf(p) < 0) leaguePool = leaguePool.concat([p]);
    return leaguePool;
  };

  function rankMap(pool, key) {
    var map = {};
    pool.slice().sort(function (a, b) { return valueOf(b, key) - valueOf(a, key); }).forEach(function (p, i) { map[p.id] = i; });
    return map;
  }

  function playerScorecard(p, pool, lg) {
    var n = pool.length;
    var keys = scoreKeysFor(p);
    var metrics = metricsFor(p);
    var rankBy = {};
    keys.forEach(function (k) { rankBy[k] = rankMap(pool, k); });
    var order = pool.slice().sort(function (a, b) {
      return valueOf(b, keys[0]) - valueOf(a, keys[0]) || valueOf(b, keys[1]) - valueOf(a, keys[1]);
    });
    var rankOf = {};
    order.forEach(function (x, i) { rankOf[x.id] = i; });
    var list = order.slice(0, 10);
    if (list.indexOf(p) < 0) list = list.slice(0, 9).concat([p]);
    var head = keys.map(function (k) {
      var m = meta(metrics, k);
      return '<th class="c" title="' + esc(m.label) + '">' + m.short + '</th>';
    }).join('');
    var body = list.map(function (x) {
      var active = x.id === p.id;
      var cells = keys.map(function (k) {
        var rank = rankBy[k][x.id] == null ? n - 1 : rankBy[k][x.id];
        var level = heatLevel(rank, n);
        var m = meta(metrics, k);
        return '<td class="c"><span class="kv-heat kv-heat-' + level + '" title="' + esc(m.label + ': ' + fmt(valueOf(x, k), m.d) + ' · #' + (rank + 1) + ' of ' + n) + '">' + fmt(valueOf(x, k), m.d) + '</span></td>';
      }).join('');
      return '<tr class="' + (active ? 'kv-row-on' : '') + '">' +
        '<td class="c kv-sc-rank">' + ((rankOf[x.id] || 0) + 1) + '</td>' +
        '<td><a class="kv-sc-name" href="#/player/' + x.id + '">' +
          '<span class="kv-sc-avatar">' + UI.photo(x, '') + '</span>' +
          '<span><b>' + esc(x.n) + (active ? '<i class="kv-you-pill">You</i>' : '') + '</b><small>' + UI.teamBadge(x.t, 13, 'kv-mini-crest') + esc(KD.team(x.t).short) + ' · ' + esc(x.pos) + '</small></span>' +
        '</a></td>' + cells + '</tr>';
    }).join('');
    var foot = isGK(p) ? 'Save %, clean sheet %, pass %, passes, recoveries, aerials and defensive actions. Shade = percentile inside the cohort. Minimum 450 minutes, same position group, same competition.' : 'Shade = percentile inside the cohort. Minimum 450 minutes, same position group, same competition (global fallback when the league cohort is thin).';
    return '<div class="card kv-card kv-score-card" data-reveal id="kvScorecard">' +
      '<div class="card-head kv-card-head"><div><h3>The position, in seven columns.</h3><p class="kv-card-sub">Every qualified peer in ' + esc(lg.short) + ', ranked the same way. The active profile is pinned, even outside the top ten.</p></div><span class="badge">' + n + ' peers</span></div>' +
      '<div class="kv-mobile-hint">Swipe across all seven measures <span>→</span></div>' +
      '<div class="kv-score-scroll"><table class="kv-score-table"><thead><tr><th class="c kv-sc-rank">#</th><th>Player</th>' + head + '</tr></thead><tbody>' + body + '</tbody></table></div>' +
      '<div class="kv-chart-foot"><span>' + foot + '</span><span class="mono">' + esc(lg.short) + ' · ' + esc(p.pos) + '</span></div>' +
    '</div>';
  }

  function spreadPositions(p, pool, key) {
    var vals = pool.map(function (x) { return valueOf(x, key); });
    var max = Math.max.apply(null, vals);
    var min = Math.min.apply(null, vals);
    var lo = Math.max(0, min - (max - min || 1) * 0.08);
    var hi = max + (max - min || 1) * 0.08;
    var lanes = 10;
    var laneLast = [];
    var sorted = pool.slice().sort(function (a, b) { return valueOf(a, key) - valueOf(b, key); });
    var pts = sorted.map(function (x, i) {
      var px = 58 + ((valueOf(x, key) - lo) / (hi - lo || 1)) * 680;
      var lane = -1;
      for (var l = 0; l < lanes; l++) {
        if (laneLast[l] == null || px - laneLast[l] > 34) { lane = l; break; }
      }
      if (lane < 0) {
        lane = 0;
        for (var j = 1; j < lanes; j++) if ((laneLast[j] || 0) < (laneLast[lane] || 0)) lane = j;
      }
      laneLast[lane] = px;
      return { p: x, x: px, y: 55 + lane * 29, i: i };
    });
    return { pts: pts, min: lo, max: hi, rawMin: min, rawMax: max, key: key };
  }

  function playerNameTag(x) {
    return '<span class="kv-spread-name">' + esc(lastName(x.n)) + '</span>';
  }

  function spreadBody(p, pool, key) {
    var m = meta(metricsFor(p), key);
    var model = spreadPositions(p, pool, key);
    var n = pool.length;
    var qn = Math.max(1, Math.ceil(n * 0.25));
    var q75 = pool.slice().sort(function (a, b) { return valueOf(b, key) - valueOf(a, key); })[qn - 1];
    var q75x = 58 + ((valueOf(q75, key) - model.min) / (model.max - model.min || 1)) * 680;
    var avg = pool.reduce(function (s, x) { return s + valueOf(x, key); }, 0) / Math.max(1, n);
    var avgX = 58 + ((avg - model.min) / (model.max - model.min || 1)) * 680;
    var maxP = pool.slice().sort(function (a, b) { return valueOf(b, key) - valueOf(a, key); })[0];
    var marks = model.pts.map(function (pt) {
      var x = pt.p, active = x.id === p.id;
      var showName = active || x.id === maxP.id;
      return '<a class="kv-spread-marker' + (active ? ' is-active' : '') + '" href="#/player/' + x.id + '" style="left:' + (pt.x / 800 * 100).toFixed(2) + '%;top:' + (pt.y / 400 * 100).toFixed(2) + '%;--i:' + pt.i + '" aria-label="' + esc(x.n) + '">' +
        '<span class="kv-spread-face">' + UI.photo(x, '') + '</span>' +
        '<span class="kv-spread-club">' + UI.teamBadge(x.t, 14, 'kv-crest') + '</span>' +
        (showName ? playerNameTag(x) : '') +
        '<span class="kv-tip"><b>' + esc(x.n) + '</b><span>' + esc(KD.team(x.t).short) + ' · ' + esc(x.pos) + ' · ' + x.age + 'y</span><span class="kv-tip-sub">' + m.label + ' ' + fmt(valueOf(x, key), m.d) + ' · ' + x.min + ' min</span></span></a>';
    }).join('');
    var ticks = [0, 1, 2, 3, 4].map(function (i) {
      var v = model.min + (model.max - model.min) * i / 4;
      return '<span style="left:' + (58 + i * 170) + 'px">' + fmt(v, m.d) + '</span>';
    }).join('');
    var rug = model.pts.map(function (pt) {
      return '<i' + (pt.p.id === p.id ? ' class="is-active"' : '') + ' style="left:' + (pt.x / 800 * 100).toFixed(2) + '%"></i>';
    }).join('');
    return '<div class="kv-spread-body" data-kv-spread-body>' +
      '<div class="kv-spread-scroll"><div class="kv-spread-plot">' +
        '<div class="kv-spread-shade" style="left:' + (q75x / 800 * 100).toFixed(2) + '%;width:' + ((800 - q75x) / 800 * 100).toFixed(2) + '%"><span>Top quartile</span></div>' +
        '<div class="kv-spread-avg" style="left:' + (avgX / 800 * 100).toFixed(2) + '%"><span>AVG ' + fmt(avg, m.d) + '</span></div>' +
        '<div class="kv-spread-baseline"></div>' +
        '<div class="kv-spread-rug" aria-hidden="true">' + rug + '</div>' +
        marks +
        '<div class="kv-spread-ticks">' + ticks + '</div>' +
        '<div class="kv-spread-axis-title">' + m.label + '</div>' +
      '</div></div>' +
      '<div class="kv-chart-foot"><span>' + n + ' qualified ' + groupWord(p.g) + ' · every portrait is a peer with 450+ minutes. Crest = club. Hover or tap a marker for the profile.</span><span class="mono">Average ' + fmt(avg, m.d) + '</span></div>' +
    '</div>';
  }

  function spreadCard(p, pool, key) {
    var metrics = metricsFor(p);
    var keys = spreadKeysFor(p);
    var m = meta(metrics, key);
    var buttons = keys.map(function (k) {
      var b = meta(metrics, k);
      return '<button type="button" data-kv-metric="' + k + '"' + (k === key ? ' class="on" aria-pressed="true"' : ' aria-pressed="false"') + '>' + b.short + '</button>';
    }).join('');
    return '<div class="card kv-card kv-spread-card" data-reveal id="kvSpread">' +
      '<div class="card-head kv-card-head kv-spread-head"><div><h3>One measure. The whole position.</h3><p class="kv-card-sub">' + esc(p.n) + ' against the cohort, one metric at a time. The portrait ring is a player; the small crest is the club.</p></div>' +
      '<div class="kv-switch" role="group" aria-label="Spread measure">' + buttons + '</div></div>' +
      '<div class="kv-mobile-hint">Swipe across the cohort <span>→</span></div>' +
      spreadBody(p, pool, key) +
    '</div>';
  }

  function h2hMetricRow(a, b, pool, key, metrics) {
    var m = meta(metrics || P_METRICS, key);
    var av = valueOf(a, key), bv = valueOf(b, key);
    var vals = pool.map(function (x) { return valueOf(x, key); });
    var max = Math.max.apply(null, vals.concat([av, bv]));
    var avg = vals.reduce(function (s, v) { return s + v; }, 0) / Math.max(1, vals.length);
    function pos(v) { return U.clamp(3 + (v / (max || 1)) * 94, 3, 97); }
    var ap = pos(av), bp = pos(bv), avgp = pos(avg);
    var close = Math.abs(ap - bp) < 7;
    var ticks = '';
    var step = Math.max(1, Math.ceil(vals.length / 44));
    for (var i = 0; i < vals.length; i += step) {
      ticks += '<i class="kv-h2h-tick" style="left:' + pos(vals[i]).toFixed(2) + '%"></i>';
    }
    return '<div class="kv-h2h-row">' +
      '<div class="kv-h2h-label"><span>' + esc(m.label) + '</span><small>' + fmt(av, m.d) + ' · ' + fmt(bv, m.d) + '</small></div>' +
      '<div class="kv-h2h-track" style="--avg:' + avgp.toFixed(2) + '%">' + ticks +
        '<i class="kv-h2h-avg" title="Cohort average ' + fmt(avg, m.d) + '"></i>' +
        '<i class="kv-h2h-connector" style="left:' + Math.min(ap, bp).toFixed(2) + '%;width:' + Math.abs(ap - bp).toFixed(2) + '%"></i>' +
        '<div class="kv-h2h-pin is-a' + (close ? ' is-up' : '') + '" style="left:' + ap.toFixed(2) + '%;--club:' + safeColor(KD.team(a.t).color) + '"><span class="kv-h2h-value">' + fmt(av, m.d) + '</span><span class="kv-h2h-ava">' + UI.photo(a, '') + '</span></div>' +
        '<div class="kv-h2h-pin is-b' + (close ? ' is-down' : '') + '" style="left:' + bp.toFixed(2) + '%;--club:' + safeColor(KD.team(b.t).color) + '"><span class="kv-h2h-value">' + fmt(bv, m.d) + '</span><span class="kv-h2h-ava">' + UI.photo(b, '') + '</span></div>' +
      '</div></div>';
  }

  function h2hCard(a, b, opts) {
    opts = opts || {};
    var pool = VIZ.playerCohort(a);
    var keys = h2hKeysFor(a, b);
    var metrics = isGK(a) && isGK(b) ? GK_METRICS : P_METRICS;
    var lead = 0, trail = 0;
    keys.forEach(function (k) {
      var av = valueOf(a, k), bv = valueOf(b, k);
      if (av > bv) lead++; else if (bv > av) trail++;
    });
    var line = lead === trail ? esc(lastName(a.n)) + ' and ' + esc(lastName(b.n)) + ' split the seven measures.' : esc(lead > trail ? lastName(a.n) : lastName(b.n)) + ' leads on ' + Math.max(lead, trail) + ' of 7.';
    var options = '';
    if (opts.selectable) {
      options = '<label class="kv-h2h-pick"><span>Compare with</span><select id="kvH2HRival">' + (opts.rivals || []).map(function (r) {
        return '<option value="' + r.id + '"' + (r.id === b.id ? ' selected' : '') + '>' + esc(r.n) + ' · ' + esc(KD.team(r.t).short) + '</option>';
      }).join('') + '</select></label>';
    }
    var rows = keys.map(function (k) { return h2hMetricRow(a, b, pool, k, metrics); }).join('');
    return '<div class="card kv-card kv-h2h" data-reveal>' +
      '<div class="kv-h2h-top"><div><div class="eyebrow no-rule">Head to head</div><h3>' + line + '</h3><p>Seven measures, the full qualified cohort behind each tick. Right is better; the dashed line is the cohort average.</p></div>' +
      '<div class="kv-h2h-tools">' + options + (opts.showFull === false ? '' : '<a class="btn btn-sm" href="#/compare?ids=' + a.id + ',' + b.id + '">' + U.icon('layers', 14) + ' Full compare</a>') + '</div></div>' +
      '<div class="kv-h2h-profiles">' +
        '<a class="kv-h2h-person" href="#/player/' + a.id + '"><span class="kv-h2h-person-ava" style="--club:' + safeColor(KD.team(a.t).color) + '">' + UI.photo(a, '') + '</span><span><b>' + esc(a.n) + '</b><small>' + UI.teamBadge(a.t, 14, 'kv-mini-crest') + esc(KD.team(a.t).short) + ' · ' + esc(a.pos) + ' · ' + a.age + 'y</small></span></a>' +
        '<span class="kv-h2h-vs">VS</span>' +
        '<a class="kv-h2h-person is-right" href="#/player/' + b.id + '"><span><b>' + esc(b.n) + '</b><small>' + esc(KD.team(b.t).short) + ' · ' + esc(b.pos) + ' · ' + b.age + 'y' + UI.teamBadge(b.t, 14, 'kv-mini-crest') + '</small></span><span class="kv-h2h-person-ava" style="--club:' + safeColor(KD.team(b.t).color) + '">' + UI.photo(b, '') + '</span></a>' +
      '</div>' +
      '<div class="kv-h2h-rows">' + rows + '</div>' +
      '<div class="kv-chart-foot"><span>Each tick is one qualified ' + groupWord(a.g) + ' with 450+ minutes. Figures per 90 unless stated. Ties are not assigned to either profile.</span><span class="mono">' + esc(KD.league(a.l).short) + ' · ' + pool.length + ' peers</span></div>' +
    '</div>';
  }

  function rivalChoices(p, pool) {
    return pool.slice().sort(function (a, b) { return (b.ks || 0) - (a.ks || 0); }).filter(function (x) { return x.id !== p.id; }).slice(0, 10);
  }

  VIZ.playerDive = function (p) {
    var lg = KD.league(p.l);
    var pool = VIZ.playerCohort(p);
    var rivals = rivalChoices(p, pool);
    var rival = rivals[0] || pool.filter(function (x) { return x.id !== p.id; })[0];
    if (!rival) rival = p;
    return '<section class="kv-section kv-player-dive" data-kv>' +
      '<div class="kv-section-head" data-reveal><div><div class="eyebrow">Season intelligence · ' + esc(lg.short) + ' ' + esc(lg.season) + '</div><h2>Beyond the season totals.</h2><p>The profile in three dimensions: where the output ranks, how the whole position is distributed, and what happens when two players are read on the same seven measures.</p></div>' +
      '<div class="kv-jump"><button type="button" data-kv-jump="kvScorecard">Scorecard</button><button type="button" data-kv-jump="kvSpread">Spread</button><button type="button" data-kv-jump="kvH2H">Head to head</button></div></div>' +
      playerScorecard(p, pool, lg) +
      spreadCard(p, pool, isGK(p) ? 'savepct' : 'chances') +
      '<div id="kvH2H">' + h2hCard(p, rival, { selectable: true, rivals: rivals }) + '</div>' +
    '</section>';
  };

  VIZ.compareH2H = function (a, b) {
    if (!a || !b) return '';
    return '<div class="kv-compare-h2h">' + h2hCard(a, b, { selectable: false, showFull: false }) + '</div>';
  };

  /* ---------- interactions ---------- */
  function centerSpread(root) {
    var sc = U.$('.kv-spread-scroll', root);
    if (!sc || sc.scrollWidth <= sc.clientWidth + 2) return;
    var active = U.$('.kv-spread-marker.is-active', sc);
    if (!active) return;
    var left = active.offsetLeft + active.offsetWidth / 2 - sc.clientWidth / 2;
    sc.scrollLeft = U.clamp(left, 0, sc.scrollWidth - sc.clientWidth);
  }

  VIZ.mount = function (root, ctx) {
    if (!root || root.dataset.kvBound === '1') return;
    root.dataset.kvBound = '1';
    centerSpread(root);
    root.addEventListener('click', function (e) {
      var jump = e.target.closest('[data-kv-jump]');
      if (jump) {
        var el = U.$('#' + jump.getAttribute('data-kv-jump'), root);
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
      var btn = e.target.closest('[data-kv-metric]');
      if (!btn || !ctx || !ctx.player) return;
      var card = btn.closest('.kv-spread-card');
      if (!card) return;
      U.$$('[data-kv-metric]', card).forEach(function (b) {
        var on = b === btn;
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      var body = U.$('[data-kv-spread-body]', card);
      if (body) {
        body.outerHTML = spreadBody(ctx.player, ctx.pool, btn.getAttribute('data-kv-metric'));
        centerSpread(card);
      }
    });
    root.addEventListener('change', function (e) {
      if (e.target.id !== 'kvH2HRival' || !ctx || !ctx.player) return;
      var rival = KD.playerById[Number(e.target.value)];
      var host = U.$('#kvH2H', root);
      if (rival && host) host.innerHTML = h2hCard(ctx.player, rival, { selectable: true, rivals: ctx.rivals || [] });
    });
  };

})(window);