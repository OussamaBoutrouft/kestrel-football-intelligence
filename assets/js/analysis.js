/* ==========================================================================
   KESTREL - phase intelligence, role fingerprint and scout read
   Percentile-based, cohort-relative. Built only from season event fields.
   ========================================================================== */
(function (global) {
  'use strict';
  var U = global.KIT, KD = global.KD;
  var VIZ = global.KVIZ = global.KVIZ || {};

  function tt(key, vars, fallback) { return U.t ? U.t(key, vars, fallback) : (fallback || key); }
  function esc(v) { return U.esc(v == null ? '' : v); }
  function num(v) { v = Number(v); return isFinite(v) ? v : 0; }
  function st(p) { return (p && p.st) || {}; }
  function raw(p, key) { var s = st(p); return s[key] == null || s[key] === '' ? null : Number(s[key]); }
  function vals(pool, key) {
    var out = [];
    (pool || []).forEach(function (p) { var v = raw(p, key); if (v != null && isFinite(v)) out.push(v); });
    return out;
  }
  function rank(value, list) {
    if (value == null || !isFinite(value) || !list.length) return 50;
    var less = 0, equal = 0;
    list.forEach(function (v) { if (v < value) less++; else if (v === value) equal++; });
    return Math.round(((less + equal * 0.5) / list.length) * 100);
  }
  function clamp(v) { return Math.max(0, Math.min(100, Math.round(v))); }
  function isGK(p) { return /GK/i.test(String((p && (p.pos || p.g)) || '')); }
  function band(score) {
    if (score >= 85) return 'elite';
    if (score >= 65) return 'above';
    if (score >= 45) return 'average';
    if (score >= 30) return 'below';
    return 'weak';
  }
  function tone(score) {
    if (score >= 65) return 'brand';
    if (score >= 45) return 'gold';
    return 'coral';
  }
  function toneVar(score) {
    var t = tone(score);
    return t === 'brand' ? 'var(--brand)' : t === 'gold' ? 'var(--gold)' : 'var(--coral)';
  }
  function weighted(map, parts) {
    var total = 0, wsum = 0;
    parts.forEach(function (part) {
      var m = map[part[0]];
      if (!m) return;
      total += m.score * part[1];
      wsum += part[1];
    });
    return wsum ? clamp(total / wsum) : 50;
  }
  function partsScore(p, pool, parts) {
    var total = 0, wsum = 0;
    parts.forEach(function (part) {
      var list = vals(pool, part[0]);
      var value = raw(p, part[0]);
      if (value == null || !list.length) return;
      total += rank(value, list) * part[1];
      wsum += part[1];
    });
    return wsum ? clamp(total / wsum) : 50;
  }

  var OUTFIELD = [
    { key: 'finishing', short: 'FIN', parts: [['g90', 0.55], ['xg90', 0.45]], raw: function (p) { return num(st(p).g90).toFixed(2) + ' G/90'; } },
    { key: 'creation', short: 'CRE', parts: [['chances', 0.4], ['xa90', 0.35], ['a90', 0.25]], raw: function (p) { return num(st(p).xa90).toFixed(2) + ' xA/90'; } },
    { key: 'progression', short: 'PRO', parts: [['prog', 0.7], ['dr90', 0.3]], raw: function (p) { return num(st(p).prog).toFixed(2) + ' /90'; } },
    { key: 'retention', short: 'RET', parts: [['passPct', 0.6], ['pass90', 0.4]], raw: function (p) { return num(st(p).passPct).toFixed(1) + '%'; } },
    { key: 'pressing', short: 'PRS', parts: [['defAct', 0.4], ['tk90', 0.3], ['int90', 0.3]], raw: function (p) { return num(st(p).defAct).toFixed(2) + ' /90'; } },
    { key: 'duels', short: 'DUE', parts: [['duel', 0.55], ['aer90', 0.45]], raw: function (p) { return num(st(p).duel).toFixed(1) + '%'; } },
    { key: 'recovery', short: 'REC', parts: [['rec90', 0.7], ['int90', 0.3]], raw: function (p) { return num(st(p).rec90).toFixed(2) + ' /90'; } },
    { key: 'transition', short: 'TRA', parts: [['rec90', 0.3], ['prog', 0.3], ['dr90', 0.2], ['sh90', 0.2]], raw: function (p) { return num(st(p).rec90).toFixed(2) + ' /90'; } },
    { key: 'output', short: 'OUT', parts: [['g90', 0.3], ['a90', 0.2], ['xg90', 0.3], ['xa90', 0.2]], raw: function (p) { return (num(st(p).g90) + num(st(p).a90)).toFixed(2) + ' G+A/90'; } }
  ];

  var KEEPER = [
    { key: 'shotStopping', short: 'SAV', parts: [['savepct', 0.75], ['cs', 0.25]], raw: function (p) { return num(st(p).savepct).toFixed(1) + '%'; } },
    { key: 'distribution', short: 'DIS', parts: [['passPct', 0.5], ['pass90', 0.3], ['prog', 0.2]], raw: function (p) { return num(st(p).passPct).toFixed(1) + '%'; } },
    { key: 'command', short: 'CMD', parts: [['aer90', 0.5], ['clr90', 0.3], ['defAct', 0.2]], raw: function (p) { return num(st(p).aer90).toFixed(2) + ' /90'; } },
    { key: 'sweeping', short: 'SWP', parts: [['rec90', 0.6], ['defAct', 0.4]], raw: function (p) { return num(st(p).rec90).toFixed(2) + ' /90'; } },
    { key: 'buildUp', short: 'BLD', parts: [['pass90', 0.4], ['passPct', 0.35], ['prog', 0.25]], raw: function (p) { return num(st(p).pass90).toFixed(1) + ' /90'; } },
    { key: 'pressure', short: 'PRS', parts: [['savepct', 0.6], ['cs', 0.4]], raw: function (p) { return num(st(p).savepct).toFixed(1) + '%'; } },
    { key: 'aerial', short: 'AER', parts: [['aer90', 0.7], ['duel', 0.3]], raw: function (p) { return num(st(p).aer90).toFixed(2) + ' /90'; } },
    { key: 'output', short: 'OUT', parts: [['savepct', 0.5], ['cs', 0.5]], raw: function (p) { return num(st(p).savepct).toFixed(1) + '%'; } }
  ];

  function metricSet(p, pool) {
    var defs = isGK(p) ? KEEPER : OUTFIELD;
    return defs.map(function (d) {
      var score = partsScore(p, pool, d.parts);
      return { key: d.key, short: d.short, label: tt('metric.' + d.key), score: score, raw: d.raw(p), band: band(score), tone: tone(score), color: toneVar(score) };
    });
  }
  function byKey(metrics) { var out = {}; metrics.forEach(function (m) { out[m.key] = m; }); return out; }

  function phaseWeights(p) {
    if (isGK(p)) return {
      in: [['distribution', 0.5], ['buildUp', 0.5]],
      out: [['shotStopping', 0.5], ['command', 0.3], ['aerial', 0.2]],
      trans: [['sweeping', 0.55], ['distribution', 0.25], ['command', 0.2]]
    };
    var group = String(p.g || 'MID').toUpperCase();
    if (group === 'DEF') return {
      in: [['retention', 0.35], ['progression', 0.35], ['creation', 0.18], ['finishing', 0.12]],
      out: [['pressing', 0.4], ['duels', 0.3], ['recovery', 0.3]],
      trans: [['transition', 0.55], ['recovery', 0.2], ['output', 0.15], ['progression', 0.1]]
    };
    if (group === 'FWD') return {
      in: [['finishing', 0.38], ['creation', 0.3], ['progression', 0.2], ['retention', 0.12]],
      out: [['pressing', 0.4], ['duels', 0.3], ['recovery', 0.3]],
      trans: [['transition', 0.55], ['recovery', 0.15], ['output', 0.2], ['progression', 0.1]]
    };
    return {
      in: [['creation', 0.3], ['progression', 0.3], ['retention', 0.25], ['finishing', 0.15]],
      out: [['pressing', 0.4], ['duels', 0.3], ['recovery', 0.3]],
      trans: [['transition', 0.55], ['recovery', 0.2], ['output', 0.15], ['progression', 0.1]]
    };
  }
  function phaseScores(p, metrics) {
    var map = byKey(metrics);
    var w = phaseWeights(p);
    var inp = weighted(map, w.in);
    var out = weighted(map, w.out);
    var tra = weighted(map, w.trans);
    var impact = clamp(inp * 0.36 + out * 0.34 + tra * 0.3);
    return { in: inp, out: out, trans: tra, impact: impact };
  }

  function archetype(p, metrics, phase) {
    if (isGK(p)) {
      var top = metrics.slice().sort(function (a, b) { return b.score - a.score; })[0];
      var k = top ? top.key : '';
      if (k === 'shotStopping' || k === 'pressure') return 'shotStopper';
      if (k === 'distribution' || k === 'buildUp') return 'distributor';
      if (k === 'command' || k === 'aerial') return 'commander';
      if (k === 'sweeping') return 'sweeper';
      return 'balanced';
    }
    if (phase.in >= 70 && phase.out >= 70) return 'complete';
    if (phase.in >= 70 && phase.trans >= 65) return 'progressiveCreator';
    if (phase.out >= 70 && phase.trans >= 65) return 'transitionDestroyer';
    if (phase.in >= 70) return 'possessionSpecialist';
    if (phase.out >= 70) return 'defensiveAnchor';
    if (phase.trans >= 65) return 'transitionThreat';
    return 'balanced';
  }

  function barColumns(items) {
    return '<div class="kx-columns" data-kx-cols>' + items.map(function (it, i) {
      var v = clamp(it.value);
      return '<div class="kx-col" style="--kx:' + v + ';--kx-delay:' + (i * 55) + 'ms;--kx-c:' + it.color + '">' +
        '<div class="kx-col-val"><b>' + v + '</b><small>/100</small></div>' +
        '<div class="kx-col-track"><i></i></div>' +
        '<div class="kx-col-label" title="' + esc(it.label) + '"><span class="kx-full">' + esc(it.label) + '</span><span class="kx-short">' + esc(it.short || it.label) + '</span></div>' +
        '<div class="kx-col-raw">' + esc(it.raw || '') + '</div>' +
      '</div>';
    }).join('') + '</div>';
  }

  function radarModel(p, pool) {
    var keys = isGK(p)
      ? ['shotStopping', 'distribution', 'command', 'sweeping', 'buildUp', 'pressure', 'aerial', 'output']
      : ['finishing', 'creation', 'progression', 'retention', 'pressing', 'duels', 'recovery', 'transition'];
    var metrics = metricSet(p, pool);
    var map = byKey(metrics);
    var picked = keys.map(function (k) { return map[k]; }).filter(Boolean);
    return {
      metrics: picked,
      axes: picked.map(function (m) { return m.short; }),
      values: picked.map(function (m) { return m.score; }),
      median: picked.map(function () { return 50; })
    };
  }

  function radarCard(p, pool) {
    var model = radarModel(p, pool);
    var team = KD.team(p.t);
    return '<div class="card kx-radar-card" data-reveal style="--i:1">' +
      '<div class="card-head kx-card-head"><div><h3>' + esc(tt('profile.shapeTitle')) + '</h3>' +
      '<p class="kx-sub">' + esc(tt('profile.shapeSub')) + '</p></div>' +
      '<span class="badge">' + model.metrics.length + ' ' + esc(tt('profile.axes')) + '</span></div>' +
      '<div class="kx-radar-wrap"><canvas id="radar"></canvas>' +
      '<div class="kx-radar-core-note">' + esc(team.short || team.name) + '</div></div>' +
      '<div class="kx-radar-legend">' +
      '<span><i class="is-brand"></i>' + esc(p.n) + '</span>' +
      '<span><i class="is-muted"></i>' + esc(tt('profile.medianLegend')) + '</span>' +
      '<span class="kx-legend-model">' + esc(tt('profile.phaseModel')) + '</span>' +
      '</div></div>';
  }

  function phaseCard(key, labelKey, descKey, score, components, metricMap) {
    var top = components.map(function (c) { return metricMap[c[0]]; }).filter(Boolean).sort(function (a, b) { return b.score - a.score; }).slice(0, 2);
    var a = top[0] ? top[0].label : '';
    var b = top[1] ? top[1].label : '';
    var desc = tt(descKey, { a: a, b: b });
    var color = tone(score);
    return '<article class="kx-phase-card is-' + color + '">' +
      '<div class="kx-phase-top"><span><i></i>' + esc(tt(labelKey)) + '</span><b>' + score + '</b></div>' +
      '<div class="kx-phase-track"><i style="width:' + score + '%"></i></div>' +
      '<p>' + esc(desc) + '</p>' +
      '<div class="kx-phase-tags">' + top.map(function (m) { return '<span>' + esc(m.label) + ' <b>' + m.score + '</b></span>'; }).join('') + '</div>' +
    '</article>';
  }

  function scoutRead(p, metrics, phase) {
    var sorted = metrics.slice().sort(function (a, b) { return b.score - a.score; });
    var strengths = sorted.filter(function (m) { return m.score >= 55; }).slice(0, 3);
    if (!strengths.length) strengths = sorted.slice(0, 3);
    var watch = sorted.slice().reverse().filter(function (m) { return m.score < 42; }).slice(0, 2);
    var archKey = archetype(p, metrics, phase);
    var archLabel = tt('arch.' + archKey);
    var lead = tt('profile.archetypeLine', { arch: archLabel, pos: p.pos });
    var strengthHtml = strengths.map(function (m) {
      return '<li><span class="kx-read-ic is-up">&#8593;</span><div><b>' + esc(m.label) + '</b><span>' + m.score + ' ' + esc(tt('profile.percentileRank')) + ' &middot; ' + esc(m.raw) + '</span></div></li>';
    }).join('');
    var watchHtml = watch.length ? watch.map(function (m) {
      return '<li><span class="kx-read-ic is-down">&#8595;</span><div><b>' + esc(m.label) + '</b><span>' + m.score + ' ' + esc(tt('profile.percentileRank')) + ' &middot; ' + esc(m.raw) + '</span></div></li>';
    }).join('') : '<li class="kx-watch-none"><span class="kx-read-ic">&#8226;</span><div><b>' + esc(tt('profile.noWatch')) + '</b></div></li>';
    return '<div class="card kx-read-card" data-reveal>' +
      '<div class="card-head kx-card-head"><div><h3>' + esc(tt('profile.scoutRead')) + '</h3><p class="kx-sub">' + esc(tt('profile.scoutReadSub')) + '</p></div><span class="badge">' + esc(tt('profile.archetype')) + '</span></div>' +
      '<div class="kx-read-body"><div class="kx-read-lead"><span>' + esc(tt('profile.archetype')) + '</span><b>' + esc(archLabel) + '</b><p>' + esc(lead) + '</p></div>' +
      '<div class="kx-read-cols"><div><h4>' + esc(tt('profile.strengths')) + '</h4><ul>' + strengthHtml + '</ul></div>' +
      '<div><h4>' + esc(tt('profile.watchouts')) + '</h4><ul>' + watchHtml + '</ul></div></div></div></div>';
  }

  function phaseSection(p) {
    var pool = VIZ.playerCohort ? VIZ.playerCohort(p) : [p];
    var lg = KD.league(p.l);
    var metrics = metricSet(p, pool);
    var map = byKey(metrics);
    var phase = phaseScores(p, metrics);
    var w = phaseWeights(p);
    var cards = phaseCard('in', 'profile.inPossession', 'profile.phaseInDesc', phase.in, w.in, map) +
      phaseCard('out', 'profile.outPossession', 'profile.phaseOutDesc', phase.out, w.out, map) +
      phaseCard('trans', 'profile.transition', 'profile.phaseTransDesc', phase.trans, w.trans, map);
    var fingerprint = metrics.slice().sort(function (a, b) { return b.score - a.score; }).map(function (m) {
      return { label: m.label, short: m.short, value: m.score, raw: m.raw, color: m.color };
    });
    var balance = [
      { label: tt('profile.inPossession'), short: 'IN', value: phase.in, raw: tt('profile.' + band(phase.in)), color: 'var(--brand)' },
      { label: tt('profile.outPossession'), short: 'OUT', value: phase.out, raw: tt('profile.' + band(phase.out)), color: 'var(--sky)' },
      { label: tt('profile.transition'), short: 'TRA', value: phase.trans, raw: tt('profile.' + band(phase.trans)), color: 'var(--gold)' },
      { label: tt('profile.overall'), short: 'OVR', value: phase.impact, raw: tt('profile.' + band(phase.impact)), color: 'var(--brand-2)' }
    ];
    return '<section class="kx-section" data-kx-phase>' +
      '<div class="kx-section-head" data-reveal><div><div class="eyebrow">' + esc(tt('profile.phaseEyebrow')) + '</div>' +
      '<h2>' + esc(tt('profile.phaseTitle')) + '</h2>' +
      '<p>' + esc(tt('profile.phaseSub', { n: pool.length, pos: p.pos, league: lg.short })) + '</p></div>' +
      '<span class="kx-model-badge"><i></i>' + esc(tt('profile.modelBadge')) + '</span></div>' +
      '<div class="kx-phase-grid" data-reveal>' + cards + '</div>' +
      '<div class="kx-analysis-grid">' +
      '<div class="card kx-bars-card" data-reveal><div class="card-head kx-card-head"><div><h3>' + esc(tt('profile.roleFingerprint')) + '</h3><p class="kx-sub">' + esc(tt('profile.roleFingerprintSub')) + '</p></div><span class="badge">' + pool.length + ' ' + esc(tt('profile.peers')) + '</span></div>' +
      '<div class="kx-bars-body">' + barColumns(fingerprint) + '</div></div>' +
      '<div class="card kx-bars-card" data-reveal><div class="card-head kx-card-head"><div><h3>' + esc(tt('profile.phaseBalance')) + '</h3><p class="kx-sub">' + esc(tt('profile.phaseBalanceSub')) + '</p></div><span class="badge">' + esc(tt('profile.phaseModel')) + '</span></div>' +
      '<div class="kx-bars-body">' + barColumns(balance) + '</div></div>' +
      '</div>' +
      '<div class="kx-read-grid">' + scoutRead(p, metrics, phase) +
      '<div class="card kx-method-card" data-reveal><div class="card-head kx-card-head"><div><h3>' + esc(tt('profile.howToRead')) + '</h3><p class="kx-sub">' + esc(tt('profile.phaseModel')) + '</p></div><span class="badge">' + pool.length + ' ' + esc(tt('profile.peers')) + '</span></div>' +
      '<div class="kx-method-body"><p>' + esc(tt('profile.howToReadSub')) + '</p>' +
      '<div class="kx-method-chips"><span>xG</span><span>xA</span><span>passes</span><span>progression</span><span>duels</span><span>recoveries</span></div>' +
      '<div class="kx-method-foot"><span>' + esc(tt('profile.derivedNote')) + '</span><span>' + esc(tt('profile.minutesNote', { n: U.num(p.min || 0), apps: p.ap || 0 })) + '</span></div></div></div>' +
      '</div></section>';
  }

  function mountRadar(root, p, pool) {
    var canvas = U.$('#radar', root);
    if (!canvas || !global.KChart) return;
    var model = radarModel(p, pool || (VIZ.playerCohort ? VIZ.playerCohort(p) : [p]));
    var team = KD.team(p.t);
    global.KChart.radar(canvas, {
      axes: model.axes,
      series: [
        { values: model.values, color: 'brand', fill: true, width: 2.2 },
        { values: model.median, color: 'muted', fill: false, dashed: true, width: 1.1 }
      ],
      max: 100,
      style: 'crest',
      showValues: true,
      centerLogo: team.logo || U.avatar(team.name, team.id),
      centerLogoSize: 74,
      centerLogoText: team.short || team.name || 'K'
    });
  }

  function mountPhase(root) {
    var groups = U.$$('[data-kx-cols]', root);
    if (!groups.length) return;
    var reduced = global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches;
    groups.forEach(function (group) {
      group.scrollLeft = 0;
      if (reduced) { group.classList.add('is-in'); return; }
      setTimeout(function () { group.classList.add('is-in'); }, 90);
    });
  }

  VIZ.metricSet = metricSet;
  VIZ.phaseScores = phaseScores;
  VIZ.radarModel = radarModel;
  VIZ.radarCard = radarCard;
  VIZ.phaseSection = phaseSection;
  VIZ.mountRadar = mountRadar;
  VIZ.mountPhase = mountPhase;
})(window);
