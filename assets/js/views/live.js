/* ==========================================================================
   KESTREL — Live Centre
   ========================================================================== */
(function (global) {
  'use strict';
  var U = global.KIT, KD = global.KD, UI = global.KUI, LV = global.KLV;
  var KV = global.KV = global.KV || {};
  var filterLeague = 0;

  function crumb(items) {
    return '<div class="crumb">' + items.map(function (it, i) {
      return (i ? '<span style="opacity:.5">/</span>' : '') + (it.href ? '<a href="' + it.href + '">' + it.label + '</a>' : '<span>' + it.label + '</span>');
    }).join('') + '</div>';
  }
  function local(id) { return KD.teamById[id] || null; }
  function league(m) { return KD.leagueById[m.l] || null; }
  function teamName(m, side) { var t = side === 'h' ? m.h : m.a; var lt = local(t.id); return lt ? lt.short : t.name; }
  function teamFull(m, side) { var t = side === 'h' ? m.h : m.a; var lt = local(t.id); return lt ? lt.name : t.name; }
  function crest(m, side) {
    var t = side === 'h' ? m.h : m.a;
    var lt = local(t.id);
    if (lt) return UI.teamBadge(lt.id, 42, 'live-crest');
    return '<img class="live-crest" src="' + U.esc(t.logo || '') + '" alt="" loading="lazy">';
  }
  function team(m, side) {
    var t = side === 'h' ? m.h : m.a;
    var lt = local(t.id);
    var body = crest(m, side) + '<span>' + U.esc(teamName(m, side)) + '</span>';
    return lt ? '<a class="live-team" href="#/team/' + lt.id + '">' + body + '</a>' : '<span class="live-team">' + body + '</span>';
  }
  function kick(m) {
    if (m.state === 'live') return m.minute || 'LIVE';
    if (m.state === 'ft') return 'FT';
    if (m.ts) return new Date(m.ts).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    return '—';
  }
  function score(m) {
    if (m.state === 'sched') return '<div class="live-kick">' + kick(m) + '</div>';
    return '<div class="live-scoreline"><b>' + (m.h.score == null ? 0 : m.h.score) + '</b><i>:</i><b>' + (m.a.score == null ? 0 : m.a.score) + '</b></div>';
  }
  function predict(m) {
    if (!local(m.h.id) || !local(m.a.id)) return null;
    try { return KD.predict(m.h.id, m.a.id, m.l); } catch (e) { return null; }
  }
  function card(m, i) {
    var lg = league(m);
    var name = lg ? lg.short : m.ln;
    var live = m.state === 'live', ft = m.state === 'ft';
    var p = predict(m);
    var status = live ? 'live' : ft ? 'ft' : 'sched';
    var prob = p && (live || ft || m.state === 'sched') ? '<div class="live-prob"><i class="h" style="width:' + (p.p1 * 100).toFixed(1) + '%"></i><i class="d" style="width:' + (p.px * 100).toFixed(1) + '%"></i><i class="a" style="width:' + (p.p2 * 100).toFixed(1) + '%"></i></div>' : '';
    return '<article class="live-card ' + status + '" data-match="' + m.id + '" data-reveal style="--i:' + (i % 4) + '">' +
      '<div class="live-card-top"><span class="live-lg">' + (lg && lg.logo ? '<img src="' + lg.logo + '" alt="" loading="lazy">' : '') + U.esc(name) + '</span>' +
      '<span class="live-state"><i></i>' + (live ? (m.minute || 'LIVE') : ft ? 'FULL TIME' : 'KICK-OFF') + '</span></div>' +
      '<div class="live-teams">' + team(m, 'h') + score(m) + team(m, 'a') + '</div>' +
      '<div class="live-card-foot"><span>' + (live ? (String(m.minute || '').toUpperCase() === 'HT' ? 'Half time' : 'In play') : ft ? 'Result confirmed' : (m.ts ? U.date(String(m.ts).slice(0, 10)) : '')) + '</span><span>' + (p ? '<b>' + Math.round(p.p1 * 100) + '%</b> home' : '') + '</span></div>' +
      prob + '</article>';
  }
  function empty(title, text) { return UI.empty(title, text); }
  function sectionHead(eyebrow, title, meta) {
    return '<div class="section-head"><div><div class="eyebrow">' + eyebrow + '</div><h2>' + title + '</h2></div>' + (meta || '') + '</div>';
  }

  function pick(m) {
    var p = predict(m);
    if (!p) return null;
    var best = p.p1 >= p.px && p.p1 >= p.p2 ? 'home' : p.p2 >= p.px ? 'away' : 'draw';
    var actual = m.h.score > m.a.score ? 'home' : m.h.score < m.a.score ? 'away' : 'draw';
    return { p: p, best: best, actual: actual, hit: best === actual };
  }

  function postCard(m, i) {
    var info = pick(m);
    var h = teamFull(m, 'h'), a = teamFull(m, 'a');
    var actual = m.h.score > m.a.score ? h + ' win' : m.h.score < m.a.score ? a + ' win' : 'Draw';
    var model = info ? (info.best === 'home' ? h : info.best === 'away' ? a : 'Draw') : '—';
    return '<button class="post-card" data-match="' + m.id + '" data-reveal style="--i:' + (i % 3) + '">' +
      '<div class="post-top"><span>' + U.esc((league(m) || {}).short || m.ln) + '</span><span>' + U.date(String(m.ts || '').slice(0, 10)) + '</span></div>' +
      '<div class="post-score"><span>' + U.esc(h) + '</span><b>' + m.h.score + ' – ' + m.a.score + '</b><span>' + U.esc(a) + '</span></div>' +
      '<div class="post-verdict"><span class="' + (!info ? 'no-call' : info.hit ? 'hit' : 'miss') + '">' + (!info ? 'No model line' : info.hit ? 'Model called it' : 'Model missed') + '</span><span>' + actual + '</span></div>' +
      '<div class="post-foot"><span>' + (info ? 'Model: ' + U.esc(model) : 'Outside modelled club set') + '</span><span>Open analysis ' + U.icon('arrowUpRight', 12) + '</span></div></button>';
  }

  function modal(m) {
    var lg = league(m), p = predict(m), info = pick(m);
    var h = teamFull(m, 'h'), a = teamFull(m, 'a');
    var state = m.state === 'live' ? 'Live · ' + (m.minute || '') : m.state === 'ft' ? 'Full time' : 'Upcoming';
    var table = lg ? KD.table(m.l) : [];
    var hr = table.find(function (r) { return r.id === m.h.id; });
    var ar = table.find(function (r) { return r.id === m.a.id; });
    var impact = '';
    if (m.state === 'ft' && hr && ar) {
      var hp = m.h.score > m.a.score ? 3 : m.h.score === m.a.score ? 1 : 0;
      var ap = m.a.score > m.h.score ? 3 : m.h.score === m.a.score ? 1 : 0;
      impact = '<div class="post-impact"><div><span>' + U.esc(h) + '</span><b>' + hr.pts + ' → ' + (hr.pts + hp) + '</b></div><div><span>' + U.esc(a) + '</span><b>' + ar.pts + ' → ' + (ar.pts + ap) + '</b></div><small>Projected table impact. Standings refresh on the next data sync.</small></div>';
    }
    var probs = p ? '<div class="modal-probs"><div><span>Home</span><b>' + Math.round(p.p1 * 100) + '%</b></div><div><span>Draw</span><b>' + Math.round(p.px * 100) + '%</b></div><div><span>Away</span><b>' + Math.round(p.p2 * 100) + '%</b></div></div>' : '';
    U.modal('<div class="modal-head"><div><div class="eyebrow">' + U.esc(lg ? lg.name : m.ln) + ' · ' + state + '</div>' +
      '<h2 style="font-size:28px;letter-spacing:-.05em;margin-top:6px">' + U.esc(h) + ' <span style="color:var(--brand)">' + (m.h.score == null ? '–' : m.h.score) + ' – ' + (m.a.score == null ? '–' : m.a.score) + '</span> ' + U.esc(a) + '</h2></div>' +
      '<button class="icon-btn" data-close aria-label="Close">✕</button></div>' +
      '<div class="post-modal-grid"><div><div class="eyebrow">Kestrel model</div>' + (probs || '<p class="sub" style="margin-top:10px">This fixture sits outside the modelled club set.</p>') +
      (info ? '<p class="sub" style="margin-top:16px">The model favoured <b style="color:var(--text)">' + U.esc(info.best === 'home' ? h : info.best === 'away' ? a : 'a draw') + '</b>. ' + (m.state === 'ft' ? (info.hit ? 'The result validated the read.' : 'The result went against the read.') : 'Live probabilities will settle as the match progresses.') + '</p>' : '') +
      '</div><div><div class="eyebrow">Match state</div><div class="post-state-list"><div><span>Status</span><b>' + state + '</b></div><div><span>Competition</span><b>' + U.esc(lg ? lg.name : m.ln) + '</b></div><div><span>Kick-off</span><b>' + (m.ts ? new Date(m.ts).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—') + '</b></div></div>' + impact + '</div></div>' +
      '<div class="modal-actions"><a class="btn btn-brand" href="#/predictions?league=' + (lg ? lg.id : '') + '">Open prediction lab</a><button class="btn" data-close>Close</button></div>');
    U.$$('#modal-root [data-close]').forEach(function (b) { b.addEventListener('click', U.closeModal); });
  }

  KV.live = function () {
    var html = '<div class="page-head live-head"><div class="shell">' +
      crumb([{ label: 'Kestrel', href: '#/' }, { label: 'Live centre' }]) +
      '<div class="head-row"><div><div class="live-eyebrow"><span class="live-dot"></span> Live matchday</div>' +
      '<h1>Every kick.<br>As it happens.</h1><p class="sub">A live layer over the scouting index: scores, clock and model probabilities for every match in your competitions, with a post-match read the moment the whistle goes.</p></div>' +
      '<div class="live-side"><div class="live-updated"><span class="live-dot"></span><b id="liveUpdated">Connecting…</b><small id="liveSource">FotMob public feed · 20s refresh</small></div>' +
      '<button class="btn" id="liveRefresh">' + U.icon('refresh', 14) + ' Refresh</button></div></div>' +
      '<div class="live-stats" id="liveStats"></div></div></div>' +
      '<div class="shell" style="padding-top:28px">' +
      '<div id="liveNow"></div>' +
      '<div class="grid g2" style="margin-top:34px"><div id="liveUpcoming"></div><div id="liveResults"></div></div>' +
      '<div class="section" style="padding-top:42px" id="livePostSection">' + sectionHead('After the whistle', 'Post-match intelligence', '<span class="badge">Model review</span>') + '<div class="grid g3" id="livePost"></div></div>' +
      '<div class="live-footnote">' + U.icon('info', 14) + ' Live scores update from a public match feed. Finished matches move into results automatically; advanced player metrics refresh with the nightly pipeline.</div>' +
      '</div>';

    return {
      title: 'Live centre', html: html,
      mount: function (root) {
        var mounted = true;
        function paint() {
          if (!mounted || !root.isConnected) return;
          var updated = U.$('#liveUpdated', root);
          if (updated) updated.textContent = LV.lastAt ? 'Updated ' + LV.ago() : (LV.error ? 'Reconnecting…' : 'Connecting…');
          var src = U.$('#liveSource', root);
          if (src) src.textContent = LV.error ? 'Feed unavailable · retrying' : 'FotMob public feed · 20s refresh';
          var stats = U.$('#liveStats', root);
          if (stats) {
            var live = LV.live(), ft = LV.finished(), sched = LV.scheduled();
            stats.innerHTML = '<div class="live-stat"><b>' + live.length + '</b><span>Live now</span></div>' +
              '<div class="live-stat"><b>' + ft.length + '</b><span>Results today</span></div>' +
              '<div class="live-stat"><b>' + sched.length + '</b><span>Still to kick off</span></div>' +
              '<div class="live-stat"><b>' + (LV.data ? LV.data.counts.matches : 0) + '</b><span>Matches in feed</span></div>';
          }
          var now = U.$('#liveNow', root);
          if (now) {
            var live = LV.live();
            var world = false;
            if (!live.length) { live = (LV.data ? LV.data.matches : []).filter(function (m) { return m.state === 'live'; }).slice(0, 8); world = true; }
            now.innerHTML = sectionHead('In play', world ? 'Live elsewhere' : 'Live now', '<span class="badge live-badge"><span class="live-dot"></span>' + (LV.data ? LV.data.counts.live : 0) + ' in feed</span>') +
              (live.length ? '<div class="live-grid">' + live.slice(0, 12).map(card).join('') + '</div>' : empty('No live matches right now', 'The feed is connected. The next kick-off will appear here automatically.'));
          }
          var up = U.$('#liveUpcoming', root);
          if (up) {
            var sched = LV.scheduled().slice(0, 8);
            up.innerHTML = '<div class="card" data-reveal><div class="card-head"><h3>Later today</h3><span class="badge">' + LV.scheduled().length + '</span></div><div style="padding:10px 12px">' +
              (sched.length ? sched.map(function (m, i) { return card(m, i); }).join('') : empty('No further kick-offs', 'Today’s schedule is complete.')) + '</div></div>';
          }
          var res = U.$('#liveResults', root);
          if (res) {
            var ft = LV.finished().slice(-8).reverse();
            res.innerHTML = '<div class="card" data-reveal style="--i:1"><div class="card-head"><h3>Full time</h3><span class="badge">' + LV.finished().length + '</span></div><div class="post-list">' +
              (ft.length ? ft.map(function (m, i) { return '<button class="post-row" data-match="' + m.id + '"><span>' + U.esc((league(m) || {}).short || m.ln) + '</span><b>' + U.esc(teamName(m, 'h')) + ' ' + m.h.score + '–' + m.a.score + ' ' + U.esc(teamName(m, 'a')) + '</b><em>' + U.icon('arrowUpRight', 12) + '</em></button>'; }).join('') : empty('No results yet', 'Finished matches will land here.')) + '</div></div>';
          }
          var post = U.$('#livePost', root);
          if (post) {
            var done = LV.finished().slice(-3).reverse();
            post.innerHTML = done.length ? done.map(postCard).join('') : '<div class="empty">The post-match read appears after full time.</div>';
          }
          if (global.KM && global.KM.reveal) global.KM.reveal(root);
        }
        paint();
        var refresh = U.$('#liveRefresh', root);
        if (refresh) refresh.addEventListener('click', function () { refresh.disabled = true; refresh.innerHTML = 'Refreshing…'; LV.refresh(true).then(function () { refresh.disabled = false; refresh.innerHTML = U.icon('refresh', 14) + ' Refresh'; paint(); }); });
        root.addEventListener('click', function (e) {
          var el = e.target.closest('[data-match]');
          if (!el) return;
          var id = Number(el.getAttribute('data-match'));
          var m = (LV.data && LV.data.matches || []).find(function (x) { return x.id === id; });
          if (m) modal(m);
        });
        var onLive = function () { paint(); };
        global.addEventListener('kestrel:live', onLive);
        LV.refresh(true).then(paint);
        setTimeout(paint, 1600);
      }
    };
  };
})(window);