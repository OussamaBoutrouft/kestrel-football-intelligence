/* ==========================================================================
   KESTREL — AI Scout
   Deterministic, explainable shortlist inference from a natural-language brief
   ========================================================================== */
(function (global) {
  'use strict';
  var U = global.KIT, KD = global.KD, UI = global.KUI, KV = global.KV = global.KV || {};
  var state = { brief: '', filters: null, results: [], ran: false };
  var EX = [
    'Left-footed U21 winger with high xA, under €25m, Ligue 1 or Eredivisie',
    'Ball-winning midfielder, 23 or younger, Premier League, press resistant',
    'Moroccan league striker with aerial presence and a value gap',
    'Right-footed centre-back, elite passing, under €15m'
  ];
  var TRAITS = [
    { keys: ['press', 'pressing', 'counter-press', 'ball magnet'], pct: ['pr', 'da'], label: 'Pressing' },
    { keys: ['creative', 'chance', 'xa', 'assist', 'playmak'], pct: ['xa', 'pa'], label: 'Chance creation' },
    { keys: ['goal', 'finish', 'score', 'poacher', 'striker'], pct: ['go', 'xg'], label: 'Finishing' },
    { keys: ['aerial', 'header', 'height', 'physical'], pct: ['ae', 'du'], label: 'Aerial' },
    { keys: ['pace', 'drib', '1v1', 'carry', 'winger'], pct: ['dr', 'du'], label: 'Dribbling' },
    { keys: ['defend', 'tackle', 'ball-winning', 'intercept', 'destroyer'], pct: ['tk', 'it', 'rc'], label: 'Defending' },
    { keys: ['pass', 'build-up', 'progressive', 'metronome', 'distribut'], pct: ['pa', 'pp'], label: 'Passing' },
    { keys: ['duel', 'win'], pct: ['du', 'tk'], label: 'Duels' }
  ];
  var LEAGUE_HINTS = {
    'premier league': 47, 'epl': 47, 'english premier': 47, 'la liga': 87, 'laliga': 87,
    'serie a': 55, 'bundesliga': 54, 'ligue 1': 53, 'eredivisie': 57, 'liga portugal': 61,
    'primeira liga': 61, 'championship': 48, 'botola': 530, 'morocco': 530, 'moroccan': 530,
    'mls': 130, 'major league soccer': 130, 'argentina': 112, 'liga mx': 230, 'mexico': 230,
    'poland': 196, 'ekstraklasa': 196, 'greece': 135, 'super league greece': 135,
    'switzerland': 69, 'swiss': 69, 'croatia': 252, 'qatar': 535, 'stars league': 535
  };

  function crumb() { return '<div class="crumb"><a href="#/">Kestrel</a><span style="opacity:.5">/</span><span>AI Scout</span></div>'; }
  function median(a) { a = a.slice().sort(function (x, y) { return x - y; }); return a.length ? a[Math.floor(a.length / 2)] : 0; }
  function val(v) { return v == null ? '—' : v >= 1 ? '€' + v.toFixed(0) + 'm' : '€' + Math.round(v * 1000) + 'k'; }

  function parseBrief(text) {
    var t = ' ' + String(text || '').toLowerCase().replace(/[–—]/g, '-') + ' ';
    var f = { text: text, ageMax: null, pos: null, foot: null, budget: null, leagues: [], traits: [], minMin: 180, valueGap: false, raw: [] };
    var m;
    if ((m = t.match(/\bu\s?-?(\d{2})\b/))) f.ageMax = Number(m[1]);
    else if ((m = t.match(/(?:under|younger than|below|max(?:imum)? age|aged?)\s+(\d{2})\b/))) f.ageMax = Number(m[1]);
    else if ((m = t.match(/\b(\d{2})\s*(?:or younger|and under|or under)\b/))) f.ageMax = Number(m[1]);
    if (f.ageMax) f.raw.push('U' + f.ageMax);
    if (/goalkeeper|goalie|\bgk\b|keeper/.test(t)) f.pos = 'GK';
    else if (/centre-back|center-back|centre back|center back|\bcb\b|full-back|fullback|left-back|right-back|defender|wing-back/.test(t)) f.pos = 'DEF';
    else if (/midfielder|playmaker|engine|\bcm\b|\bdm\b|\bcam\b|mezzala|pivot/.test(t)) f.pos = 'MID';
    else if (/winger|forward|striker|attacker|poacher|\bst\b|\brw\b|\blw\b|false nine/.test(t)) f.pos = 'FWD';
    if (f.pos) f.raw.push({ GK: 'Goalkeeper', DEF: 'Defender', MID: 'Midfielder', FWD: 'Forward' }[f.pos]);
    if (/left[- ]footed|left foot/.test(t)) f.foot = 'Left';
    else if (/right[- ]footed|right foot/.test(t)) f.foot = 'Right';
    if (f.foot) f.raw.push(f.foot + '-footed');
    if ((m = t.match(/€\s*(\d+(?:[.,]\d+)?)\s*(m|million|k)?/))) f.budget = Number(m[1].replace(',', '.')) * (m[2] === 'k' ? 0.001 : 1);
    else if ((m = t.match(/(?:under|below|max|budget(?: of)?|up to)\s*(\d+(?:[.,]\d+)?)\s*(m|million|k)\b/))) f.budget = Number(m[1].replace(',', '.')) * (m[3] === 'k' ? 0.001 : 1);
    if (f.budget) f.raw.push('≤ ' + val(f.budget));
    var used = {};
    Object.keys(LEAGUE_HINTS).forEach(function (k) {
      if (t.indexOf(k) > -1 && !used[LEAGUE_HINTS[k]]) {
        if (k === 'premier league' && t.indexOf('russian') > -1) return;
        f.leagues.push(LEAGUE_HINTS[k]); used[LEAGUE_HINTS[k]] = 1;
        var lg = KD.league(LEAGUE_HINTS[k]); if (lg) f.raw.push(lg.short);
      }
    });
    TRAITS.forEach(function (tr) { if (tr.keys.some(function (k) { return t.indexOf(k) > -1; })) f.traits.push(tr); });
    if (!f.traits.length) {
      var def = f.pos === 'DEF' ? ['Aerial', 'Defending'] : f.pos === 'MID' ? ['Passing', 'Chance creation'] : f.pos === 'GK' ? ['Passing'] : ['Finishing', 'Chance creation'];
      f.traits = TRAITS.filter(function (tr) { return def.indexOf(tr.label) > -1; });
    }
    if (/value|surplus|undervalued|bargain|cheap|inefficien/.test(t)) { f.valueGap = true; f.raw.push('Value gap'); }
    f.traits.forEach(function (tr) { f.raw.push(tr.label); });
    f.raw = f.raw.filter(function (x, i, a) { return a.indexOf(x) === i; });
    return f;
  }

  var CENT = null, CENT_G = null;
  function centroids() {
    if (CENT) return CENT;
    CENT = {}; CENT_G = {};
    KD.players.forEach(function (p) {
      if (p.min < 300) return;
      var c = CENT[p.arch] || (CENT[p.arch] = { n: 0, v: {} });
      c.n++;
      (CENT_G[p.arch] || (CENT_G[p.arch] = {}))[p.g] = 1;
      Object.keys(p.pct || {}).forEach(function (k) { c.v[k] = (c.v[k] || 0) + p.pct[k]; });
    });
    Object.keys(CENT).forEach(function (k) { Object.keys(CENT[k].v).forEach(function (q) { CENT[k].v[q] /= CENT[k].n; }); });
    return CENT;
  }
  function cosine(a, b) {
    var d = 0, na = 0, nb = 0;
    Object.keys(a).forEach(function (k) { var x = a[k] || 0, y = b[k] || 0; d += x * y; na += x * x; });
    Object.keys(b).forEach(function (k) { nb += (b[k] || 0) * (b[k] || 0); });
    return d / (Math.sqrt(na) * Math.sqrt(nb) || 1);
  }
  function typeOf(p) {
    var c = centroids(), best = null;
    Object.keys(c).forEach(function (k) {
      if (CENT_G && CENT_G[k] && !CENT_G[k][p.g]) return;
      var s = cosine(p.pct || {}, c[k].v);
      if (!best || s > best.s) best = { arch: k, s: s };
    });
    return best || { arch: p.arch, s: .6 };
  }
  function traitAvg(p, trs) {
    var vals = [];
    trs.forEach(function (tr) { tr.pct.forEach(function (k) { vals.push(p.pct[k] || 0); }); });
    return vals.length ? vals.reduce(function (a, b) { return a + b; }, 0) / vals.length : 50;
  }
  function fit(p, f) {
    var tr = traitAvg(p, f.traits);
    var valueScore = p.surplus == null ? 50 : Math.max(0, Math.min(100, 52 + p.surplus * 2.6));
    var ageScore = f.ageMax ? (p.age <= f.ageMax ? 100 : Math.max(0, 100 - (p.age - f.ageMax) * 28)) : 72;
    var lgScore = f.leagues.length ? (f.leagues.indexOf(p.l) > -1 ? 100 : 0) : 64;
    var total = p.ks * 0.44 + p.pot * 0.15 + tr * 0.19 + valueScore * 0.1 + ageScore * 0.07 + lgScore * 0.05;
    return Math.round(Math.max(0, Math.min(99, total)));
  }
  function why(p, f) {
    var out = [];
    var keys = [];
    f.traits.forEach(function (tr) { keys = keys.concat(tr.pct); });
    keys = keys.filter(function (x, i, a) { return a.indexOf(x) === i; });
    var best = keys.map(function (k) { return { k: k, v: p.pct[k] || 0 }; }).sort(function (a, b) { return b.v - a.v; })[0];
    var NAMES = { go: 'goals', xg: 'xG', as: 'assists', xa: 'xA', pa: 'progressive passing', pp: 'press resistance', dr: 'dribbling', du: 'duel volume', ae: 'aerial wins', tk: 'tackles', it: 'interceptions', rc: 'recoveries', pr: 'pressing', da: 'ball-dominance' };
    if (best) out.push(NAMES[best.k] + ' — ' + best.v + 'th percentile');
    if (p.surplus > 3) out.push(val(p.surplus) + ' below modelled value');
    if (p.age <= 21) out.push('U21 profile with ' + p.pot + ' potential');
    if (f.foot && p.foot === f.foot) out.push(f.foot + '-footed fit');
    if (!out.length) out.push(p.arch + ' profile');
    return out.slice(0, 3);
  }

  function run() {
    var f = parseBrief(state.brief);
    state.filters = f;
    var pool = KD.players.filter(function (p) {
      if (p.min < f.minMin) return false;
      if (f.pos && p.g !== f.pos) return false;
      if (f.foot && p.foot !== f.foot) return false;
      if (f.ageMax && p.age > f.ageMax) return false;
      if (f.budget && p.val != null && p.val > f.budget) return false;
      if (f.leagues.length && f.leagues.indexOf(p.l) === -1) return false;
      return true;
    });
    var relaxed = false;
    if (pool.length < 1 && f.ageMax) {
      relaxed = true;
      pool = KD.players.filter(function (p) {
        if (p.min < f.minMin) return false;
        if (f.pos && p.g !== f.pos) return false;
        if (f.foot && p.foot !== f.foot) return false;
        if (p.age > f.ageMax + 3) return false;
        if (f.budget && p.val != null && p.val > f.budget * 1.25) return false;
        if (f.leagues.length && f.leagues.indexOf(p.l) === -1) return false;
        return true;
      });
    }
    var scored = pool.map(function (p) { return { p: p, fit: fit(p, f), why: why(p, f) }; })
      .sort(function (a, b) { return b.fit - a.fit || b.p.ks - a.p.ks; });
    state.results = scored.slice(0, 12);
    state.relaxed = relaxed;
    state.ran = true;
    paint();
    var grid = U.$('#aiResults');
    if (grid && global.innerWidth > 760 && grid.getBoundingClientRect().top > global.innerHeight * 0.82) {
      setTimeout(function () { grid.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 90);
    }
  }

  function card(r, i) {
    var p = r.p, t = KD.team(p.t), type = typeOf(p);
    var saved = UI.isSaved(p.id);
    return '<article class="ai-card" data-reveal style="--i:' + (i % 4) + '">' +
      '<div class="ai-card-top"><img src="' + KD.photo(p) + '" alt="" loading="lazy"><div class="ai-card-id"><span class="ai-rank">#' + (i + 1) + '</span><h3><a href="#/player/' + p.id + '">' + U.esc(p.n) + '</a></h3><p>' + U.esc(t ? t.name : '') + ' · ' + p.age + ' · ' + U.esc(p.pos) + '</p></div>' +
      '<div class="ai-fit"><b>' + r.fit + '</b><span>fit</span></div></div>' +
      '<div class="ai-type"><span>' + U.esc(type.arch) + '</span><em>' + Math.round(Math.max(55, Math.min(96, type.s * 100))) + '% profile match</em></div>' +
      '<div class="ai-why">' + r.why.map(function (w) { return '<span>' + U.icon('spark', 11) + U.esc(w) + '</span>'; }).join('') + '</div>' +
      '<div class="ai-metrics"><div><b>' + p.ks + '</b><span>Score</span></div><div><b>' + p.pot + '</b><span>Pot.</span></div><div><b>' + val(p.val) + '</b><span>Value</span></div><div><b class="' + (p.surplus > 0 ? 'up' : '') + '">' + (p.surplus > 0 ? '+' : '') + val(p.surplus) + '</b><span>Surplus</span></div></div>' +
      '<div class="ai-actions"><a class="btn btn-sm" href="#/player/' + p.id + '">Open profile ' + U.icon('arrow', 12) + '</a><button class="mini-btn ' + (saved ? 'on' : '') + '" data-ai-save="' + p.id + '" title="Shortlist">' + U.icon('star', 13) + '</button><button class="mini-btn" data-ai-cmp="' + p.id + '" title="Compare">' + U.icon('layers', 13) + '</button></div></article>';
  }

  function memo() {
    var top = state.results.slice(0, 3);
    if (!top.length) return 'No shortlist to summarise.';
    var lines = ['KESTREL SCOUTING MEMO', 'Generated ' + new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }), '', 'BRIEF', state.brief.trim(), '', 'PRIORITIES'];
    top.forEach(function (r, i) {
      var p = r.p, t = KD.team(p.t);
      lines.push((i + 1) + '. ' + p.n + ' — ' + p.age + ', ' + (t ? t.name : '') + ' (' + (KD.league(p.l) || {}).short + ')');
      lines.push('   Type: ' + p.arch + ' · Fit ' + r.fit + '/100 · Score ' + p.ks + ' · Value ' + val(p.val));
      lines.push('   Read: ' + r.why.join('; ') + '.');
    });
    lines.push('', 'METHOD', 'Deterministic weighted model on Kestrel Score, potential, trait percentiles, market surplus and brief constraints. No external LLM. Verify before committing.');
    return lines.join('\n');
  }

  function paint() {
    var parsed = U.$('#aiParsed'), res = U.$('#aiResults'), mem = U.$('#aiMemo'), note = U.$('#aiNote'), open = U.$('#aiOpenAll');
    var f = state.filters || parseBrief(state.brief);
    if (parsed) parsed.innerHTML = state.ran ? '<span class="ai-lab">Interpreted</span>' + f.raw.map(function (x) { return '<span class="filter-pill">' + U.esc(x) + '</span>'; }).join('') + '<span class="ai-sample">' + U.num(state.results.length) + ' shortlisted</span>' : '<span class="ai-sample">Describe a profile, or pick a starting brief.</span>';
    if (note) note.textContent = state.relaxed ? 'No exact matches at that age — the age band was widened by three years to keep the shortlist useful.' : (state.ran ? 'Ranked by composite fit. Every score decomposes into the signals shown on each card.' : '');
    if (!res) return;
    if (!state.ran) { res.innerHTML = '<div class="ai-empty"><div class="eyebrow">Ready</div><h3>One brief. A ranked shortlist.</h3><p>Write the player you need — role, age, foot, budget, competition, style. The model translates it into constraints and ranks the database by fit, not by reputation.</p></div>'; return; }
    res.innerHTML = state.results.length ? state.results.map(card).join('') : '<div class="empty">No players fit that brief. Try widening the budget or the age band.</div>';
    if (global.KM) global.KM.reveal(res);
    if (mem) mem.textContent = memo();
    if (open) open.href = '#/players?sort=ks' + (state.results.length ? '&ids=' + state.results.slice(0, 24).map(function (r) { return r.p.id; }).join(',') : '');
  }

  KV.ai = function (ctx) {
    var q = ctx.q;
    state.brief = q.get('q') || '';
    var html = '<div class="page-head ai-head"><div class="shell">' + crumb() +
      '<div class="ai-intro"><div><div class="eyebrow">AI-assisted scouting</div><h1>Describe the player.<br>Meet the shortlist.</h1></div><p class="lab-lede">A local, explainable inference layer over 15,000+ profiles. Tell it the role, the budget, the style — it translates the brief into constraints, ranks the market and shows its reasoning.</p></div>' +
      '<div class="ai-brief-card"><div class="ai-brief-head"><span class="eyebrow no-rule">Scouting brief</span><span class="badge">Deterministic · no black box</span></div>' +
      '<textarea id="aiBrief" rows="4" placeholder="e.g. Left-footed U21 winger with high xA, under €25m, Ligue 1 or Eredivisie">' + U.esc(state.brief) + '</textarea>' +
      '<div class="ai-examples">' + EX.map(function (x) { return '<button data-ex="' + U.esc(x) + '">' + U.esc(x) + '</button>'; }).join('') + '</div>' +
      '<div class="ai-brief-actions"><button class="btn btn-brand" id="aiRun">' + U.icon('spark', 15) + ' Build shortlist</button><button class="btn" id="aiLucky">Surprise me</button><span id="aiParsed" class="ai-parsed"></span></div></div>' +
      '<p class="ai-note" id="aiNote"></p></div></div>' +
      '<div class="shell ai-body"><div class="section-head"><div><div class="eyebrow">Ranked output</div><h2>Best fits, with reasons.</h2></div><a class="btn btn-sm" id="aiOpenAll" href="#/players?sort=ks">Open all in database ' + U.icon('arrowUpRight', 13) + '</a></div>' +
      '<div class="ai-grid" id="aiResults"></div>' +
      '<div class="ai-memo-wrap"><div class="ai-memo-head"><div><div class="eyebrow">Scout memo</div><h3>Ready to paste into the report.</h3></div><button class="btn btn-sm" id="aiCopy">' + U.icon('copy', 13) + ' Copy memo</button></div><pre id="aiMemo">Run a brief to generate a memo.</pre></div>' +
      '<div class="ai-method"><div><div class="eyebrow">How it reads</div><h3>Transparent by construction.</h3></div><p>The model scores <b>Kestrel Score</b> (44%), <b>potential</b> (15%), <b>trait percentiles</b> (19%), <b>market surplus</b> (10%), <b>age fit</b> (7%) and <b>competition fit</b> (5%). Type identification compares each player’s percentile vector to learned archetype centroids. Every weight is visible; nothing is generated by an external model.</p></div>' +
      '</div>';

    return {
      title: 'AI Scout', html: html,
      mount: function () {
        var ta = U.$('#aiBrief');
        function runFromInput() { state.brief = ta ? ta.value : ''; if (!state.brief.trim()) { U.toast('Write a brief first', 'partial'); return; } run(); }
        U.$('#aiRun').addEventListener('click', runFromInput);
        if (ta) ta.addEventListener('keydown', function (e) { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') runFromInput(); });
        U.$$('[data-ex]').forEach(function (b) { b.addEventListener('click', function () { if (ta) ta.value = b.getAttribute('data-ex'); state.brief = ta.value; run(); }); });
        U.$('#aiLucky').addEventListener('click', function () { EX[Math.floor(Math.random() * EX.length)] && (function (x) { if (ta) ta.value = x; state.brief = x; run(); })(EX[Math.floor(Math.random() * EX.length)]); });
        var copy = U.$('#aiCopy'); if (copy) copy.addEventListener('click', function () { var text = memo(); if (navigator.clipboard) navigator.clipboard.writeText(text).then(function () { U.toast('Memo copied'); }, function () { U.toast('Copy failed', 'error'); }); });
        var results = U.$('#aiResults');
        if (results) results.addEventListener('click', function (e) {
          var save = e.target.closest('[data-ai-save]');
          if (save) { UI.addTo(Number(save.getAttribute('data-ai-save'))); save.classList.toggle('on'); return; }
          var cmp = e.target.closest('[data-ai-cmp]');
          if (cmp) { UI.toggleCompare(Number(cmp.getAttribute('data-ai-cmp'))); cmp.classList.toggle('on'); }
        });
        paint();
        if (state.brief.trim()) run();
      }
    };
  };
})(window);