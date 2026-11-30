/* ==========================================================================
   KESTREL — Intelligence Lab
   ========================================================================== */
(function (global) {
  'use strict';
  var U = global.KIT, KD = global.KD, UI = global.KUI, C = global.KChart;
  var KV = global.KV = global.KV || {};
  var GROUPS = [
    { k: 'GK', color: 'gold', label: 'Goalkeepers' },
    { k: 'DEF', color: 'sky', label: 'Defenders' },
    { k: 'MID', color: 'brand', label: 'Midfielders' },
    { k: 'FWD', color: 'coral', label: 'Forwards' }
  ];

  function crumb() {
    return '<div class="crumb"><a href="#/">Kestrel</a><span style="opacity:.5">/</span><span>Intelligence lab</span></div>';
  }
  function options(list, active) {
    return list.map(function (o) { return '<option value="' + o[0] + '"' + (String(o[0]) === String(active) ? ' selected' : '') + '>' + U.esc(o[1]) + '</option>'; }).join('');
  }
  function median(arr) {
    if (!arr.length) return 0;
    var s = arr.slice().sort(function (a, b) { return a - b; });
    var m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }
  function fresh(id) {
    var old = U.$('#' + id);
    if (!old) return null;
    var c = document.createElement('canvas');
    c.id = id; c.className = old.className;
    old.replaceWith(c);
    return c;
  }
  function fmtVal(v) { return v >= 1 ? '€' + (v / 1).toFixed(0) + 'm' : '€' + Math.round(v * 1000) + 'k'; }

  KV.analytics = function (ctx) {
    var q = ctx.q;
    var state = {
      league: Number(q.get('league')) || 0,
      pos: q.get('pos') || '',
      x: q.get('x') || 'age',
      y: q.get('y') || 'ks'
    };
    var html = '<div class="page-head lab-head"><div class="shell">' + crumb() +
      '<div class="lab-intro"><div><div class="eyebrow">Intelligence lab</div><h1>See the shape<br>of the game.</h1></div>' +
      '<p class="lab-lede">The database is the surface. This is the instrument panel: scouting quadrants, age curves, league benchmarks, archetype maps and forward-looking match probabilities — all drawn from the same model.</p></div>' +
      '<div class="lab-controls"><label><span>Competition</span><select id="anLeague">' + options([[0, 'All competitions']].concat(KD.leagues.map(function (l) { return [l.id, l.name]; })), state.league) + '</select></label>' +
      '<label><span>Position</span><select id="anPos">' + options([['', 'All positions'], ['GK', 'Goalkeepers'], ['DEF', 'Defenders'], ['MID', 'Midfielders'], ['FWD', 'Forwards']], state.pos) + '</select></label>' +
      '<label><span>X axis</span><select id="anX">' + options([['age', 'Age'], ['val', 'Market value'], ['min', 'Minutes'], ['pot', 'Potential']], state.x) + '</select></label>' +
      '<label><span>Y axis</span><select id="anY">' + options([['ks', 'Kestrel Score'], ['surplus', 'Value surplus'], ['rating', 'Rating'], ['pot', 'Potential']], state.y) + '</select></label>' +
      '<button class="btn btn-sm" id="anReset">Reset</button></div>' +
      '<div class="lab-kpis" id="anKpis"></div></div></div>' +
      '<div class="shell lab-body">' +
      '<div class="lab-grid">' +
      '<section class="card lab-card lab-wide" data-reveal><div class="card-head"><div><div class="eyebrow">Scouting quadrant</div><h3 id="anScatterTitle">Score vs age</h3></div><span class="badge" id="anSample">—</span></div>' +
      '<div class="scatter-wrap"><canvas id="anScatter" height="360"></canvas><div class="quad q1" id="q1"></div><div class="quad q2" id="q2"></div><div class="quad q3" id="q3"></div><div class="quad q4" id="q4"></div><div class="chart-tip" id="anTip"></div></div>' +
      '<div class="legend lab-legend" id="anLegend"></div>' +
      '<p class="lab-note" id="anRead"></p></section>' +
      '<section class="card lab-card" data-reveal style="--i:1"><div class="card-head"><div><div class="eyebrow">Age curve</div><h3>When players peak</h3></div><span class="badge">Avg score</span></div><canvas id="anAge" height="260"></canvas><p class="lab-note">Average Kestrel Score by age in the current filter. The curve is descriptive, not a projection.</p></section>' +
      '<section class="card lab-card" data-reveal style="--i:2"><div class="card-head"><div><div class="eyebrow">League benchmark</div><h3>Depth of talent</h3></div><span class="badge">Top 10</span></div><canvas id="anLeagues" height="300"></canvas><p class="lab-note">Average score of players with at least 450 minutes. A proxy for the strength of the competition’s modelled pool.</p></section>' +
      '<section class="card lab-card" data-reveal style="--i:3"><div class="card-head"><div><div class="eyebrow">Archetype map</div><h3>Where profiles cluster</h3></div><span class="badge">Avg score</span></div><canvas id="anArch" height="300"></canvas><p class="lab-note">Average Kestrel Score by playing archetype and position group. Blank cells mean too few minutes to compare.</p></section>' +
      '<section class="card lab-card lab-wide" data-reveal style="--i:4"><div class="card-head"><div><div class="eyebrow">Forward probability</div><h3>Next fixtures, modelled</h3></div><span class="badge">1 · X · 2</span></div><canvas id="anPred" height="300"></canvas><p class="lab-note">Poisson match model on current team strength. Percentages are independent probabilities; they are not a betting recommendation.</p></section>' +
      '</div>' +
      '<section class="section" style="padding-top:46px"><div class="section-head"><div><div class="eyebrow">Value board</div><h2>Surplus, not noise.</h2></div><a class="btn btn-sm" id="anOpen" href="#/players?sort=surplus">Open database ' + U.icon('arrowUpRight', 13) + '</a></div><div class="card lab-table" id="anTable"></div></section>' +
      '<p class="lab-disclaimer">' + U.icon('info', 14) + ' Advanced per-90 inputs are model estimates where public feeds do not publish them. Treat the lab as a decision aid, not a verdict.</p>' +
      '</div>';

    function players() {
      return KD.players.filter(function (p) {
        if (state.league && p.l !== state.league) return false;
        if (state.pos && p.g !== state.pos) return false;
        return p.min >= 180;
      });
    }
    function xy(p) {
      function val(k) {
        if (k === 'age') return p.age;
        if (k === 'val') return p.val == null ? 0 : p.val;
        if (k === 'min') return p.min || 0;
        if (k === 'pot') return p.pot || p.ks;
        if (k === 'surplus') return p.surplus || 0;
        if (k === 'rating') return p.rating || 6.6;
        return p.ks;
      }
      return { x: val(state.x), y: val(state.y) };
    }
    function axisLabel(k) {
      return { age: 'Age', val: 'Market value (€m)', min: 'Minutes', pot: 'Potential', ks: 'Kestrel Score', surplus: 'Value surplus (€m)', rating: 'Average rating' }[k] || k;
    }

    function paint() {
      var ps = players();
      var pts = ps.map(function (p) { var o = xy(p); return { x: o.x, y: o.y, g: p.g, p: p, label: p.n }; });
      var kp = U.$('#anKpis');
      if (kp) {
        var avgAge = ps.reduce(function (a, p) { return a + p.age; }, 0) / (ps.length || 1);
        var avgKs = ps.reduce(function (a, p) { return a + p.ks; }, 0) / (ps.length || 1);
        var total = ps.reduce(function (a, p) { return a + (p.val || 0); }, 0);
        var totalFmt = total >= 1000 ? '€' + (total / 1000).toFixed(1) + 'bn' : '€' + U.num(Math.round(total)) + 'm';
        kp.innerHTML = '<div class="lab-kpi"><b>' + U.num(ps.length) + '</b><span>Players in sample</span></div>' +
          '<div class="lab-kpi"><b>' + avgAge.toFixed(1) + '</b><span>Average age</span></div>' +
          '<div class="lab-kpi"><b>' + avgKs.toFixed(1) + '</b><span>Average Kestrel Score</span></div>' +
          '<div class="lab-kpi"><b>' + totalFmt + '</b><span>Modelled value</span></div>';
      }
      var sample = U.$('#anSample'); if (sample) sample.textContent = U.num(ps.length) + ' players';
      var title = U.$('#anScatterTitle'); if (title) title.textContent = axisLabel(state.y) + ' vs ' + axisLabel(state.x).replace(' (€m)', '');
      var legend = U.$('#anLegend');
      if (legend) legend.innerHTML = GROUPS.map(function (g) { return '<span><i style="background:var(--' + (g.color === 'brand' ? 'brand' : g.color) + ')"></i>' + g.label + '</span>'; }).join('');
      var canvas = fresh('anScatter');
      if (canvas && pts.length) {
        C.scatter(canvas, {
          points: pts, xKey: state.x, yKey: state.y, groups: GROUPS.map(function (g) { return { key: g.k, color: g.color }; }),
          xLabel: axisLabel(state.x), yLabel: axisLabel(state.y),
          xFmt: state.x === 'val' ? function (v) { return '€' + v.toFixed(0) + 'm'; } : function (v) { return Math.round(v); },
          yFmt: state.y === 'surplus' ? function (v) { return '€' + v.toFixed(0) + 'm'; } : function (v) { return Math.round(v); },
          onHover: function (h, ev) {
            var tip = U.$('#anTip'); if (!tip) return;
            if (!h) { tip.classList.remove('on'); return; }
            var p = h.p;
            tip.innerHTML = '<b>' + U.esc(p.n) + '</b><span>' + U.esc((KD.team(p.t) || {}).name || '') + ' · ' + p.age + ' · ' + p.pos + '</span><em>' + p.ks + ' score · ' + fmtVal(p.val) + '</em>';
            var wrap = canvas.parentElement.getBoundingClientRect();
            tip.style.left = Math.min(wrap.width - 210, Math.max(8, ev.clientX - wrap.left + 10)) + 'px';
            tip.style.top = Math.max(8, ev.clientY - wrap.top - 58) + 'px';
            tip.classList.add('on');
          },
          onClick: function (h) { if (h && h.p) location.hash = '#/player/' + h.p.id; }
        });
      }
      var q1 = U.$('#q1'), q2 = U.$('#q2'), q3 = U.$('#q3'), q4 = U.$('#q4');
      var quadLabels = state.x === 'age' ? ['Prodigies', 'Peak performers', 'Development', 'Depth'] : state.x === 'val' ? ['Undervalued', 'Premium', 'Monitor', 'Priced in'] : ['Low exposure', 'High output', 'Low output', 'High exposure'];
      if (q1) q1.textContent = quadLabels[0]; if (q2) q2.textContent = quadLabels[1]; if (q3) q3.textContent = quadLabels[2]; if (q4) q4.textContent = quadLabels[3];
      var read = U.$('#anRead');
      if (read) read.textContent = pts.length ? 'Quadrants split at the sample median: ' + axisLabel(state.x) + ' ' + median(pts.map(function (p) { return p.x; })).toFixed(1) + ', ' + axisLabel(state.y) + ' ' + median(pts.map(function (p) { return p.y; })).toFixed(1) + '. Hover for a profile; click to open it.' : 'No players match this filter.';

      var ages = [], byAge = {};
      ps.forEach(function (p) { byAge[p.age] = byAge[p.age] || []; byAge[p.age].push(p.ks); });
      for (var a = 16; a <= 38; a++) { ages.push(a); }
      var ageData = ages.map(function (a) { var v = byAge[a] || []; return v.length ? v.reduce(function (x, y) { return x + y; }, 0) / v.length : 0; });
      var ac = fresh('anAge');
      if (ac) C.line(ac, { labels: ages.map(function (a) { return a; }), series: [{ data: ageData, color: 'brand', label: 'Average score' }], yFmt: function (v) { return Math.round(v); } });

      var lgStats = KD.leagues.map(function (l) {
        var arr = KD.players.filter(function (p) { return p.l === l.id && p.min >= 450; });
        return { label: l.short, value: arr.length ? arr.reduce(function (x, p) { return x + p.ks; }, 0) / arr.length : 0, n: arr.length };
      }).filter(function (x) { return x.n >= 8; }).sort(function (a, b) { return b.value - a.value; }).slice(0, 10);
      var lc = fresh('anLeagues');
      if (lc) C.bars(lc, { data: lgStats.map(function (x) { return { label: x.label, value: x.value, color: 'brand' }; }), fmt: function (v) { return v.toFixed(1); }, labelWidth: 92 });

      var archCount = {};
      ps.forEach(function (p) { archCount[p.arch] = (archCount[p.arch] || 0) + 1; });
      var archs = Object.keys(archCount).sort(function (a, b) { return archCount[b] - archCount[a]; }).slice(0, 7);
      var hc = fresh('anArch');
      if (hc) {
        var values = archs.map(function (ar) {
          return GROUPS.map(function (g) {
            var arr = ps.filter(function (p) { return p.arch === ar && p.g === g.k; });
            return arr.length ? Math.round(arr.reduce(function (x, p) { return x + p.ks; }, 0) / arr.length) : 0;
          });
        });
        C.heatmap(hc, { rows: archs, cols: GROUPS.map(function (g) { return g.k; }), values: values });
      }

      var fx = KD.upcoming.filter(function (f) { return !state.league || f.l === state.league; }).slice(0, 6);
      var pc = fresh('anPred');
      if (pc) {
        var preds = fx.map(function (f) { return { f: f, p: KD.predict(f.h, f.a, f.l) }; }).filter(function (x) { return x.p; });
        var vals = preds.map(function (x) {
          return [Math.round(x.p.p1 * 100), Math.round(x.p.px * 100), Math.round(x.p.p2 * 100)];
        });
        C.heatmap(pc, { rows: preds.map(function (x) { var h = KD.team(x.f.h), a = KD.team(x.f.a); return (h ? h.short : '') + ' v ' + (a ? a.short : ''); }), cols: ['1', 'X', '2'], values: vals });
      }

      var gaps = ps.filter(function (p) { return p.val != null && p.surplus > 0; }).sort(function (a, b) { return b.surplus - a.surplus; }).slice(0, 8);
      var table = U.$('#anTable');
      if (table) table.innerHTML = '<div class="lab-table-head"><span>Player</span><span>Club</span><span>Age</span><span>Score</span><span>Market value</span><span>Surplus</span></div>' +
        gaps.map(function (p) {
          var t = KD.team(p.t);
          return '<a class="lab-row" href="#/player/' + p.id + '"><span class="lr-p"><img src="' + KD.photo(p) + '" alt="" loading="lazy"><b>' + U.esc(p.n) + '</b><small>' + U.esc(p.pos) + '</small></span><span>' + U.esc(t ? t.name : '—') + '</span><span>' + p.age + '</span><span><b>' + p.ks + '</b></span><span>' + fmtVal(p.val) + '</span><span class="up">+' + fmtVal(p.surplus) + '</span></a>';
        }).join('') + (gaps.length ? '' : '<div class="empty">No positive surplus in this filter.</div>');
      var open = U.$('#anOpen');
      if (open) open.href = '#/players?sort=surplus' + (state.league ? '&league=' + state.league : '') + (state.pos ? '&pos=' + state.pos : '');
    }

    return {
      title: 'Intelligence Lab', html: html,
      mount: function (root) {
        function onChange() {
          state.league = Number(U.$('#anLeague').value) || 0;
          state.pos = U.$('#anPos').value;
          state.x = U.$('#anX').value;
          state.y = U.$('#anY').value;
          paint();
        }
        ['anLeague', 'anPos', 'anX', 'anY'].forEach(function (id) { var el = U.$('#' + id); if (el) el.addEventListener('change', onChange); });
        var reset = U.$('#anReset'); if (reset) reset.addEventListener('click', function () { location.hash = '#/analytics'; });
        requestAnimationFrame(paint);
        setTimeout(paint, 120);
      }
    };
  };
})(window);