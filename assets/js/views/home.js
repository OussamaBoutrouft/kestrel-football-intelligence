/* ==========================================================================
   KESTREL — Home
   ========================================================================== */
(function (global) {
  'use strict';
  var U = global.KIT, KD = global.KD, UI = global.KUI;
  var KV = global.KV = global.KV || {};

  function pickSpotlight() {
    var seen = {};
    var out = [];
    var pool = KD.players.filter(function (p) { return p.min >= 600; });
    var a = pool.filter(function (p) { return p.val >= 20 && p.age <= 28; })
      .sort(function (x, y) { return y.ks - x.ks; })[0];
    var b = pool.filter(function (p) { return p.age <= 21 && p.val >= 5; })
      .sort(function (x, y) { return y.pot - x.pot || y.ks - x.ks; })[0];
    var c = pool.filter(function (p) { return p.age <= 24 && p.val >= 8; })
      .sort(function (x, y) { return y.ks - x.ks; })
      .filter(function (p) { return (!a || p.id !== a.id) && (!b || p.id !== b.id); })[0];
    [a, b, c].forEach(function (p) {
      if (p && !seen[p.id]) { seen[p.id] = 1; out.push(p); }
    });
    if (out.length < 3) {
      KD.ranked.slice(0, 3).forEach(function (p) { if (!seen[p.id]) { seen[p.id] = 1; out.push(p); } });
    }
    return out.slice(0, 3);
  }

  KV.home = function () {
    var feat = pickSpotlight();
    var top = KD.players.filter(function (p) { return p.min >= 600 && p.val >= 15; })
      .sort(function (a, b) { return b.ks - a.ks; }).slice(0, 4);
    var u21 = KD.players.filter(function (p) { return p.age <= 21 && p.min >= 350; })
      .sort(function (a, b) { return b.pot - a.pot || b.ks - a.ks; }).slice(0, 6);
    var gaps = KD.valueGaps.filter(function (p) { return p.min >= 450; }).slice(0, 6);
    var next = KD.upcoming.slice(0, 3);
    var picks = KD.upcoming.slice(0, 90).map(function (f) { return { f: f, p: KD.predict(f.h, f.a, f.l) }; })
      .filter(function (x) { return x.p; }).sort(function (a, b) { return b.p.conf - a.p.conf; }).slice(0, 4);
    var leagues = KD.leagues.slice().sort(function (a, b) { return b.teams.length - a.teams.length; }).slice(0, 10);

    var finished = KD.recent;
    var goals = finished.reduce(function (s, f) { return s + (f.hg || 0) + (f.ag || 0); }, 0);
    var avgGoals = finished.length ? goals / finished.length : 0;
    var mins = KD.players.reduce(function (s, p) { return s + (p.min || 0); }, 0);
    var u21share = Math.round(KD.players.filter(function (p) { return p.age <= 21; }).length / KD.players.length * 100);
    var regulars = KD.players.filter(function (p) { return p.min >= 900; }).length;

    var ticker = KD.upcoming.slice(0, 14).map(function (f) {
      var h = KD.team(f.h), a = KD.team(f.a);
      return '<a class="ticker-item" href="#/predictions">' +
        UI.teamBadge(h.id, 18) + '<span>' + U.esc(h.short) + '</span>' +
        '<span class="score">' + (f.fin ? f.hg + '–' + f.ag : 'v') + '</span>' +
        '<span>' + U.esc(a.short) + '</span>' + UI.teamBadge(a.id, 18) +
        '<span class="time">' + U.date(f.d) + '</span></a>';
    }).join('');

    var s0 = feat[0];
    var html = '';

    /* ---------------- hero ---------------- */
    html += '<section class="hero"><div class="shell"><div class="hero-inner">' +
      '<div class="hero-copy">' +
      '<div class="eyebrow">Season ' + U.esc(KD.leagues[0] ? KD.leagues[0].season : '2026/27') + ' · ' + KD.leagues.length + ' competitions</div>' +
      '<h1 class="hero-title">The next edge is <em>already</em><br>on the pitch.</h1>' +
      '<p class="hero-sub">Kestrel compresses ' + U.num(KD.players.length) + ' professional players into one decision surface — percentile scouting, model valuation and match probabilities, without the noise.</p>' +
      '<div class="hero-actions">' +
      '<a class="btn btn-brand btn-lg" href="#/players">Start scouting ' + U.icon('arrow', 16) + '</a>' +
      '<a class="btn btn-ghost btn-lg" href="#/account" id="homeDemoBtn">' + U.icon('zap', 16) + ' Try 7-day demo</a>' +
      '<a class="btn btn-ghost btn-lg" href="#/discover">' + U.icon('target', 16) + ' Discovery lab</a>' +
      '</div>' +
      '<div class="hero-stats">' +
      '<div class="hero-stat"><b><span data-count="' + KD.players.length + '">0</span></b><span>Players</span></div>' +
      '<div class="hero-stat"><b><span data-count="' + KD.leagues.length + '">0</span></b><span>Competitions</span></div>' +
      '<div class="hero-stat"><b><span data-count="' + KD.teams.length + '">0</span></b><span>Clubs</span></div>' +
      '<div class="hero-stat"><b><span data-count="' + (mins / 1e6).toFixed(2) + '" data-dec="2">0</span>m</b><span>Minutes logged</span></div>' +
      '</div></div>' +

      '<div class="hero-stage" id="stage">' +
      '<div class="stage-glow"></div>' +
      '<div class="stage-rings"><span></span><span></span><span></span></div>' +
      '<div class="stage-photo" id="stagePhotoWrap"><img id="stagePhoto" src="' + KD.photo(s0) + '" alt="' + U.esc(s0.n) + '" onerror="this.onerror=null;this.src=\'' + U.avatar(s0.n, s0.t) + '\'"></div>' +
      '<div class="stage-fade"></div>' +
      '<div class="stage-info">' +
      '<span class="eyebrow no-rule" id="stageKicker">Spotlight</span>' +
      '<div class="stage-name-row"><div class="name" id="stageName">' + U.esc(s0.n) + '</div><span class="stage-mobile-score" id="stageScoreMobile">' + s0.ks + '</span></div>' +
      '<div class="meta" id="stageMeta">' + UI.teamBadge(s0.t, 18) + '<span>' + U.esc(KD.team(s0.t).name) + '</span><span>·</span><span>' + s0.pos + '</span><span>·</span><span>' + s0.age + 'y</span></div>' +
      '</div>' +
      '<div class="stage-chip a"><div class="k">Kestrel score</div><div class="v" id="chipKs">' + s0.ks + '</div></div>' +
      '<div class="stage-chip b"><div class="k">xG + xA / 90</div><div class="v" id="chipXg">' + ((s0.st.xg90 || 0) + (s0.st.xa90 || 0)).toFixed(2) + '</div></div>' +
      '<div class="stage-chip c"><div class="k">Model value</div><div class="v" id="chipVal">' + U.money(s0.kv) + '</div></div>' +
      '<a class="stage-cta" id="stageLink" href="#/player/' + s0.id + '">Open profile ' + U.icon('arrow', 13) + '</a>' +
      '<div class="stage-dots" id="stageDots">' + feat.map(function (p, i) {
        return '<button class="' + (i === 0 ? 'on' : '') + '" data-spot="' + i + '" aria-label="' + U.esc(p.n) + '"></button>';
      }).join('') + '</div>' +
      '</div>' +
      '</div></div>' +
      '<div class="ticker"><div class="ticker-track" id="tickerTrack">' + ticker + '</div></div>' +
      '</section>';

    /* ---------------- numbers ---------------- */
    html += '<section class="section"><div class="shell">' +
      '<div class="kpi-grid" data-reveal>' +
      UI.kpi('Goals in the dataset', U.num(goals), 'Across ' + U.num(finished.length) + ' finished matches') +
      UI.kpi('Goals per match', avgGoals.toFixed(2), 'League scoring environment') +
      UI.kpi('Regulars · 900+ min', U.num(regulars), Math.round(regulars / KD.players.length * 100) + '% of the database') +
      UI.kpi('Under-21 share', u21share + '%', U.num(KD.players.filter(function (p) { return p.age <= 21; }).length) + ' players born 2005 or later') +
      '</div>' +
      '</div></section>' +
      '<div class="shell" id="homeLiveSlot">' + UI.liveBand(KD.fixtures.filter(function (f) { return f.live; })) + '</div>';

    /* ---------------- matchday ---------------- */
    html += '<section class="section"><div class="shell">' +
      UI.sectionHead({
        eyebrow: 'Matchday model', title: 'The fixtures, with a probability attached.',
        sub: 'Independent Poisson goals calibrated on league scoring rates and each side’s attack and defence. Every match in the database is modelled.',
        link: '#/predictions', linkText: 'All predictions'
      }) +
      '<div class="split">' +
      '<div class="grid" style="gap:14px">' + next.map(function (f, i) { return UI.matchCard(f, { i: i }); }).join('') + '</div>' +
      '<div class="card card-pad" data-reveal style="--i:2">' +
      '<div class="eyebrow" style="margin-bottom:14px">Highest confidence</div>' +
      '<div class="confidence-list">' + picks.map(function (x) {
        var h = KD.team(x.f.h), a = KD.team(x.f.a);
        return '<a class="conf-row" href="#/predictions">' +
          '<div class="conf-teams"><span>' + U.esc(h.short) + '</span><i>vs</i><span>' + U.esc(a.short) + '</span></div>' +
          '<div class="conf-bar"><i style="width:' + x.p.conf + '%"></i></div>' +
          '<div class="conf-meta"><span>' + U.date(x.f.d) + '</span><b>' + x.p.conf + '%</b></div></a>';
      }).join('') + '</div>' +
      '<a class="link-more" href="#/predictions" style="margin-top:18px">Open model board ' + U.icon('arrowUpRight', 13) + '</a>' +
      '</div></div></div></section>';

    /* ---------------- top of the class ---------------- */
    html += '<section class="section"><div class="shell">' +
      UI.sectionHead({
        eyebrow: 'Top of the class', title: 'The players the model keeps coming back to.',
        sub: 'Weighted per-90 output, percentile-ranked inside each position group, adjusted for minutes played.',
        link: '#/players?sort=ks', linkText: 'Full ranking'
      }) +
      '<div class="grid g4">' + top.map(function (p, i) { return UI.pcard(p, { i: i }); }).join('') + '</div>' +
      '</div></section>';

    /* ---------------- breakout + value ---------------- */
    html += '<section class="section"><div class="shell"><div class="split">' +
      '<div class="card" data-reveal><div class="card-head"><div><div class="eyebrow">Breakout radar</div><h3 style="margin-top:5px">Under-21, highest ceiling</h3></div><a class="link-more" href="#/players?ageMax=21&sort=pot">View ' + U.icon('arrowUpRight', 12) + '</a></div>' +
      '<div style="padding:8px 10px 10px">' + u21.map(function (p, i) { return UI.prow(p, i + 1, 'pot'); }).join('') + '</div></div>' +
      '<div class="card" data-reveal style="--i:1"><div class="card-head"><div><div class="eyebrow">Market inefficiency</div><h3 style="margin-top:5px">Biggest value surplus</h3></div><a class="link-more" href="#/players?sort=surplus">View ' + U.icon('arrowUpRight', 12) + '</a></div>' +
      '<div style="padding:8px 10px 10px">' + gaps.map(function (p, i) { return UI.prow(p, i + 1, 'val'); }).join('') + '</div></div>' +
      '</div></div></section>';

    /* ---------------- competitions ---------------- */
    html += '<section class="section"><div class="shell">' +
      UI.sectionHead({
        eyebrow: 'Competition index', title: 'Every league, translated into the same language.',
        sub: 'Standings, squads, fixtures and percentile profiles for ' + KD.teams.length + ' clubs.',
        link: '#/competitions', linkText: 'All competitions'
      }) +
      '<div class="grid g5">' + leagues.map(function (l) {
        var leader = KD.table(l.id)[0];
        return '<a class="ltile" href="#/league/' + l.id + '" data-reveal>' + (l.logo ? '<img src="' + l.logo + '" alt="" loading="lazy">' : '') +
          '<div><div class="nm">' + U.esc(l.short) + '</div><div class="cc">' + l.cc + ' · ' + l.teams.length + ' clubs' + (leader ? ' · ' + U.esc(KD.team(leader.id).short) : '') + '</div></div>' +
          U.icon('arrowUpRight', 14) + '</a>';
      }).join('') + '</div>' +
      '</div></section>';

    /* ---------------- copilot cta ---------------- */
    html += '<section class="section"><div class="shell"><div class="cta-band spot" data-reveal>' +
      '<div class="cta-copy"><div class="eyebrow">Scout copilot</div>' +
      '<h2>Ask a question. Get a shortlist.</h2>' +
      '<p>“Left-footed centre-backs under 23, strong in the air, playing in the top five leagues.” Kestrel parses it into filters and returns the players.</p></div>' +
      '<form class="cta-form" id="homeCopilot">' +
      '<input class="input" name="q" placeholder="Describe the player profile you need…" aria-label="Scout query">' +
      '<button class="btn btn-brand" type="submit">' + U.icon('spark', 16) + ' Run query</button>' +
      '</form>' +
      '</div></div></section>';

    return {
      title: 'Football Intelligence',
      html: html,
      mount: function (root) {
        global.KM.marquee(U.$('#tickerTrack', root));

        /* spotlight rotation */
        var idx = 0, timer = null;
        var photo = U.$('#stagePhoto', root);
        var wrap = U.$('#stagePhotoWrap', root);
        function apply(i) {
          var p = feat[i];
          if (!p || !photo || !document.body.contains(photo)) { stop(); return; }
          idx = i;
          if (photo) {
            photo.style.opacity = '0';
            photo.style.transform = 'translateY(16px) scale(.98)';
          }
          setTimeout(function () {
            if (!photo || !photo.isConnected) return;
            var src = KD.photo(p);
            var pre = new Image();
            function show() {
              if (!photo || !photo.isConnected) return;
              photo.src = src;
              photo.alt = p.n;
              photo.style.opacity = '1';
              photo.style.transform = '';
              U.$('#stageName', root).textContent = p.n;
              var scoreMobile = U.$('#stageScoreMobile', root);
              if (scoreMobile) scoreMobile.textContent = p.ks;
            U.$('#stageMeta', root).innerHTML = UI.teamBadge(p.t, 18) + '<span>' + U.esc(KD.team(p.t).name) + '</span><span>·</span><span>' + p.pos + '</span><span>·</span><span>' + p.age + 'y</span>';
            U.$('#chipKs', root).textContent = p.ks;
            U.$('#chipXg', root).textContent = ((p.st.xg90 || 0) + (p.st.xa90 || 0)).toFixed(2);
            U.$('#chipVal', root).textContent = U.money(p.kv);
              U.$('#stageLink', root).setAttribute('href', '#/player/' + p.id);
              U.$$('#stageDots button', root).forEach(function (b, k) { b.classList.toggle('on', k === i); });
            }
            pre.onload = show;
            pre.onerror = function () { src = U.avatar(p.n, p.t); show(); };
            pre.src = src;
          }, 180);
        }
        function nextSpot() { apply((idx + 1) % feat.length); }
        function start() { stop(); if (feat.length > 1) timer = setInterval(nextSpot, 7000); }
        function stop() { if (timer) clearInterval(timer); timer = null; }
        U.$$('#stageDots button', root).forEach(function (b) {
          b.addEventListener('click', function () { apply(Number(b.getAttribute('data-spot'))); start(); });
        });
        var stage = U.$('#stage', root);
        if (stage) {
          stage.addEventListener('mouseenter', stop);
          stage.addEventListener('mouseleave', start);
        }
        start();

        function paintLive() {
          var slot = U.$('#homeLiveSlot', root);
          if (!slot || !document.body.contains(slot)) return;
          slot.innerHTML = UI.liveBand(KD.fixtures.filter(function (f) { return f.live; }));
        }
        global.addEventListener('kestrel:live', paintLive);

        var homeDemoBtn = U.$('#homeDemoBtn', root);
        if (homeDemoBtn) homeDemoBtn.addEventListener('click', function (e) {
          e.preventDefault();
          if (!global.KB || !KB.startDemo) { location.hash = '#/account'; return; }
          function begin() {
            if (KB.sub().active) { location.hash = '#/players'; return; }
            if (KB.state && KB.state.user && KB.state.user.demoUsed) {
              U.toast('The 7-day demo has already been used. Choose a plan.');
              location.hash = '#/account';
              return;
            }
            homeDemoBtn.disabled = true; homeDemoBtn.textContent = 'Opening…';
            KB.startDemo().then(function () {
              U.toast('Demo active — 7 days free');
              location.hash = '#/players';
            }).catch(function (err) {
              homeDemoBtn.disabled = false; homeDemoBtn.textContent = 'Try 7-day demo';
              if (/already has access/i.test(err.message)) { location.hash = '#/players'; return; }
              U.toast(err.message || 'Could not start the demo', 'error');
            });
          }
          if (KB.ready) { begin(); return; }
          homeDemoBtn.disabled = true; homeDemoBtn.textContent = 'Checking…';
          KB.init().then(begin).catch(function (err) {
            homeDemoBtn.disabled = false; homeDemoBtn.textContent = 'Try 7-day demo';
            U.toast(err.message || 'Could not start the demo', 'error');
          });
        });

        function paintHomeDemo() {
          if (!homeDemoBtn) return;
          var s = KB.sub();
          var u = KB.state && KB.state.user;
          homeDemoBtn.hidden = !!(s.active || (u && u.demoUsed));
        }
        if (KB.ready) paintHomeDemo();
        else KB.init().then(paintHomeDemo).catch(function () {});

        var form = U.$('#homeCopilot', root);
        if (form) form.addEventListener('submit', function (e) {
          e.preventDefault();
          var q = form.querySelector('input').value.trim();
          location.hash = '/copilot' + (q ? '?q=' + encodeURIComponent(q) : '');
        });
      }
    };
  };
})(window);
