/* ==========================================================================
   KESTREL — Competitions, league, club, fixtures
   ========================================================================== */
(function (global) {
  'use strict';
  var U = global.KIT, KD = global.KD, UI = global.KUI, VIZ = global.KVIZ, LV = global.KLV;
  var KV = global.KV = global.KV || {};

  function crumb(items) {
    return '<div class="crumb">' + items.map(function (it, i) {
      return (i ? '<span style="opacity:.5">/</span>' : '') + (it.href ? '<a href="' + it.href + '">' + it.label + '</a>' : '<span>' + it.label + '</span>');
    }).join('') + '</div>';
  }

  function tabsMount(root, onChange) {
    var btns = U.$$('.tabs button', root);
    btns.forEach(function (b) {
      b.addEventListener('click', function () {
        btns.forEach(function (x) { x.classList.toggle('on', x === b); });
        var k = b.getAttribute('data-tab');
        U.$$('[data-panel]', root).forEach(function (p) { p.classList.toggle('hidden', p.getAttribute('data-panel') !== k); });
        if (onChange) onChange(k);
        global.KM.init(root);
      });
    });
  }

  /* ============================ competitions ============================ */
  KV.competitions = function () {
    var leagues = KD.leagues.slice().sort(function (a, b) { return a.name.localeCompare(b.name); });
    var html = '<div class="page-head"><div class="shell">' +
      crumb([{ label: 'Kestrel', href: '#/' }, { label: 'Competitions' }]) +
      '<div class="head-row"><div><h1>Every league.<br>One language.</h1>' +
      '<p class="sub">Every competition is indexed the same way: standings from real results, squads with portraits, per-90 profiles and a modelled match line. Where a public source is partial, the card says so.</p></div>' +
      '<div class="head-actions"><a class="btn" href="#/competitions/new">' + U.icon('grid', 15) + ' Competition workspace</a><a class="btn" href="#/fixtures">' + U.icon('clock', 15) + ' Fixture list</a><a class="btn btn-brand" href="#/players">' + U.icon('users', 15) + ' Player index</a></div></div>' +
      '</div></div>' +
      '<div class="shell" style="padding-top:24px">' +
      '<div class="kpi-grid" data-reveal>' +
      UI.kpi('Competitions', KD.leagues.length, 'Europe · Americas · Africa · Asia') +
      UI.kpi('Clubs', U.num(KD.teams.length), 'With full squad data') +
      UI.kpi('Players', U.num(KD.players.length), 'Portraits and profiles') +
      UI.kpi('Fixtures', U.num(KD.fixtures.length), LV && LV.lastAt ? 'Feed synced ' + LV.ago() : 'Results + upcoming') +
      '</div>' +
      '<div class="grid g3" style="margin-top:24px">' + leagues.map(function (l, i) {
        var tbl = KD.table(l.id);
        var leader = tbl.slice().sort(function (a, b) { return b.pts - a.pts || b.gd - a.gd || b.gf - a.gf; })[0];
        var pool = KD.playersByLeague[l.id] || [];
        var scorer = pool.slice().sort(function (a, b) { return b.gl - a.gl; })[0];
        return '<a class="lg-card" href="#/league/' + l.id + '" data-reveal style="--i:' + (i % 3) + '">' +
          '<div class="lg-card-top">' + (l.logo ? '<img class="lg-card-logo" src="' + l.logo + '" alt="" loading="lazy">' : '<span class="lg-card-logo"></span>') +
          '<div><h3>' + U.esc(l.name) + '</h3><div class="lg-card-sub">' + l.cc + ' · ' + l.season + '</div></div>' +
          '<span class="badge">' + (l.coverage === 'limited' ? 'Limited · ' : '') + l.teams.length + ' clubs</span></div>' +
          '<div class="lg-card-rows">' +
          (l.showcase ? '<div class="lg-row"><span>Players</span><b>' + U.num(pool.length) + ' <em>in sample</em></b></div>' : (leader ? '<div class="lg-row"><span>Leader</span><b>' + UI.teamBadge(leader.id, 18) + U.esc(KD.team(leader.id).short) + ' <em>' + leader.pts + ' pts</em></b></div>' : '')) +
          (scorer ? '<div class="lg-row"><span>Top scorer</span><b>' + U.esc(scorer.n) + ' <em>' + scorer.gl + '</em></b></div>' : '') +
          '<div class="lg-row"><span>' + (l.showcase ? 'Clubs' : 'Matches') + '</span><b>' + U.num(l.showcase ? l.teams.length : (KD.fixturesByLeague[l.id] || []).length) + '</b></div>' +
          '</div>' +
          '<div class="lg-card-foot">Open competition ' + U.icon('arrowUpRight', 14) + '</div></a>';
      }).join('') + '</div>' +
      '</div>';
    return { title: U.t('title.competitions'), html: html, mount: function () {} };
  };

  /* ============================ league ============================ */
  KV.league = function (ctx) {
    var id = Number(ctx.args[0]);
    var lg = KD.leagueById[id];
    if (!lg) return { title: 'Competition', html: '<div class="page-head"><div class="shell"><h1>Competition not found</h1><p class="sub"><a href="#/competitions">Back to competitions</a></p></div></div>' };
    var tbl = KD.table(id);
    var leader = tbl.slice().sort(function (a, b) { return b.pts - a.pts || b.gd - a.gd || b.gf - a.gf; })[0];
    var fixtures = KD.fixturesByLeague[id] || [];
    var upcoming = fixtures.filter(function (f) { return !f.fin && f.d >= KD.today; }).sort(function (a, b) { return a.d < b.d ? -1 : 1; });
    var results = fixtures.filter(function (f) { return f.fin; }).sort(function (a, b) { return a.d < b.d ? 1 : -1; });
    var pool = KD.playersByLeague[id] || [];
    var scorers = pool.slice().sort(function (a, b) { return b.gl - a.gl || b.as - a.as; }).slice(0, 6);
    var assists = pool.slice().sort(function (a, b) { return b.as - a.as || b.gl - a.gl; }).slice(0, 6);
    var ratings = pool.filter(function (p) { return p.min >= 300; }).sort(function (a, b) { return b.rating - a.rating; }).slice(0, 6);
    function clubIndex(t) { return Math.round((t.ks * t.squad + 75 * 2) / (t.squad + 2)); }
    var clubs = KD.teams.filter(function (t) { return t.l === id; }).sort(function (a, b) { return clubIndex(b) - clubIndex(a); });
    var finish = results.length;
    var topRated = pool.slice().sort(function (a, b) { return b.ks - a.ks; })[0];
    var showcaseGoals = pool.reduce(function (s, p) { return s + (p.gl || 0); }, 0);
    var showcaseAssists = pool.reduce(function (s, p) { return s + (p.as || 0); }, 0);
    var initialTab = ctx.q && ctx.q.get('tab') === 'analysis' ? 'analysis' : 'standings';
    var analysis = VIZ && clubs.length ? VIZ.leagueAnalysis(lg) : UI.empty('Analysis unavailable', 'This competition does not have enough club data yet.');

    var showcaseStandings = '<div class="card" data-reveal><div class="card-head"><div><h3>Global Watch club index</h3><p class="lg-card-sub">Clubs ranked by the average Kestrel score of their watchlist players.</p></div><span class="badge">Curated</span></div><div class="tbl-wrap"><table class="tbl"><thead><tr>' +
      '<th class="c" style="width:34px">#</th><th>Club</th><th class="c">Players</th><th class="c">Avg age</th><th class="c hide-sm">Squad value</th><th class="c">Kestrel*</th></tr></thead><tbody>' +
      clubs.map(function (t, i) {
        return '<tr><td class="c pos">' + (i + 1) + '</td>' +
          '<td><a class="team-cell" href="#/team/' + t.id + '">' + UI.teamBadge(t.id, 20) + '<span>' + U.esc(t.name) + '</span></a></td>' +
          '<td class="c num">' + t.squad + '</td><td class="c num">' + t.avgAge + '</td>' +
          '<td class="c num hide-sm">' + U.money(t.value) + '</td><td class="c num pts">' + clubIndex(t) + '</td></tr>';
      }).join('') + '</tbody></table></div><div class="legend"><span>Curated cross-border sample · season totals from public sources</span><span style="margin-left:auto;color:var(--muted-2)">*Sample-adjusted club index · not a league table</span></div></div>';

    var standings = lg.showcase ? showcaseStandings : '<div class="card" data-reveal><div class="tbl-wrap"><table class="tbl"><thead><tr>' +
      '<th class="c" style="width:34px">#</th><th>Club</th>' + (lg.groups && lg.groups.length ? '<th class="hide-sm">Group</th>' : '') + '<th class="c">P</th><th class="c">W</th><th class="c">D</th><th class="c">L</th>' +
      '<th class="c hide-sm">GF</th><th class="c hide-sm">GA</th><th class="c">GD</th><th class="c">Pts</th><th class="c hide-sm">Form</th></tr></thead><tbody>' +
      tbl.map(function (r, i) {
        var q = (lg.groups && lg.groups.length) ? '' : i < 4 ? 'q-cl' : i < 6 ? 'q-el' : (tbl.length - i <= 3 ? 'q-rel' : '');
        return '<tr class="' + q + '"><td class="c pos">' + (i + 1) + '</td>' +
          '<td><a class="team-cell" href="#/team/' + r.id + '">' + UI.teamBadge(r.id, 20) + '<span>' + U.esc(r.team.name) + '</span></a></td>' +
          (lg.groups && lg.groups.length ? '<td class="hide-sm">' + U.esc(r.group || '—') + '</td>' : '') +
          '<td class="c num">' + r.pl + '</td><td class="c num">' + r.w + '</td><td class="c num">' + r.d + '</td><td class="c num">' + r.l + '</td>' +
          '<td class="c num hide-sm">' + r.gf + '</td><td class="c num hide-sm">' + r.ga + '</td><td class="c num">' + (r.gd > 0 ? '+' + r.gd : r.gd) + '</td>' +
          '<td class="c num pts">' + r.pts + '</td><td class="c hide-sm"><span style="display:inline-flex;gap:3px">' + UI.formPills(r.form) + '</span></td></tr>';
      }).join('') + '</tbody></table></div>' +
      '<div class="legend">' + (lg.groups && lg.groups.length
        ? '<span>Two groups · group-first table</span><span style="margin-left:auto;color:var(--muted-2)">Limited Libyan coverage</span>'
        : '<span><i style="background:#2ad572"></i>Champions League</span><span><i style="background:#7fa8ff"></i>Continental places</span><span><i style="background:var(--coral)"></i>Relegation zone</span><span style="margin-left:auto;color:var(--muted-2)">Form: last five results, newest first</span>') + '</div></div>';

    var fx = '<div class="grid g2">' +
      '<div class="card" data-reveal><div class="card-head"><h3>Next fixtures</h3><span class="badge">' + upcoming.length + '</span></div><div style="padding:10px 12px">' +
      (upcoming.slice(0, 8).map(function (f) { return UI.matchCard(f, {}); }).join('') || UI.empty('No upcoming fixtures', 'The season has concluded for this competition.')) +
      '</div></div>' +
      '<div class="card" data-reveal style="--i:1"><div class="card-head"><h3>Latest results</h3><span class="badge">' + finish + '</span></div><div style="padding:10px 12px">' +
      (results.slice(0, 8).map(function (f) { return UI.matchCard(f, {}); }).join('') || UI.empty('No results yet', '')) +
      '</div></div></div>';

    var leaders = '<div class="grid g3">' +
      [['Goals', scorers, 'gl', 'G'], ['Assists', assists, 'as', 'A'], ['Rating', ratings, 'rating', 'Rating']].map(function (group, gi) {
        return '<div class="card" data-reveal style="--i:' + gi + '"><div class="card-head"><h3>' + group[0] + '</h3><span class="badge">Top 6</span></div>' +
          '<div style="padding:8px 10px 12px">' + group[1].map(function (p, i) {
            var v = group[2] === 'rating' ? p.rating.toFixed(2) : p[group[2]];
            return '<a class="prow" href="#/player/' + p.id + '"><span class="rank">' + (i + 1) + '</span>' + UI.photo(p, 'face') +
              '<div style="min-width:0"><div class="nm">' + U.esc(p.n) + '</div><div class="mt">' + U.esc(KD.team(p.t).short) + ' · ' + p.pos + '</div></div>' +
              '<div class="end"><b>' + v + '</b><span>' + group[3] + '</span></div></a>';
          }).join('') + '</div></div>';
      }).join('') + '</div>';

    var clubsHtml = '<div class="grid g4">' + clubs.map(function (t, i) {
      return '<a class="team-tile" href="#/team/' + t.id + '" data-reveal style="--i:' + (i % 4) + '">' +
        UI.teamBadge(t.id, 46, 'team-tile-logo') +
        '<div><div class="nm">' + U.esc(t.name) + '</div><div class="mt">' + t.squad + ' players · ' + t.avgAge + 'y avg</div></div>' +
        '<span class="team-tile-val">' + U.money(t.value) + '</span></a>';
    }).join('') + '</div>';

    var html = '<div class="page-head"><div class="shell">' +
      crumb([{ label: 'Kestrel', href: '#/' }, { label: 'Competitions', href: '#/competitions' }, { label: lg.short }]) +
      '<div class="lg-head"><div class="lg-emblem">' + (lg.logo ? '<img src="' + lg.logo + '" alt="">' : '') + '</div>' +
      '<div style="flex:1;min-width:240px"><h1 class="lg-title">' + U.esc(lg.name) + '</h1>' +
      '<div class="lg-meta"><span class="chip"><span class="dot"></span>' + lg.season + '</span><span>' + lg.cc + '</span><span>·</span><span>' + lg.teams.length + ' clubs</span><span>·</span><span>' + U.num(lg.showcase ? pool.length : fixtures.length) + (lg.showcase ? ' players' : ' fixtures') + '</span>' +
      (lg.coverage === 'limited' ? '<span class="badge" title="The public source publishes a partial Libyan dataset.">Limited coverage</span>' : '') + '</div></div>' +
      '<div class="head-actions"><a class="btn btn-sm" href="#/players?league=' + lg.id + '">' + U.icon('users', 14) + ' Players</a><a class="btn btn-brand btn-sm" href="#/predictions?league=' + lg.id + '">' + U.icon('target', 14) + ' Predict</a></div></div>' +
      '</div></div>' +
      '<div class="shell" style="padding-top:22px">' +
      '<div class="kpi-grid" data-reveal style="margin-bottom:22px">' +
      (lg.showcase
        ? UI.kpi('Top rated', topRated ? U.esc(topRated.n) : '—', topRated ? topRated.ks + ' Kestrel score · ' + U.esc(KD.team(topRated.t).short) : '')
        : UI.kpi('Leader', leader ? U.esc(KD.team(leader.id).short) : '—', leader ? leader.pts + ' points · ' + leader.w + ' wins' : '')) +
      (lg.showcase
        ? UI.kpi('Goals', U.num(showcaseGoals), pool.length + '-player watchlist sample')
        : UI.kpi('Goals scored', U.num(tbl.reduce(function (s, r) { return s + r.gf; }, 0)), 'League total, all clubs')) +
      (lg.showcase
        ? UI.kpi('Assists', U.num(showcaseAssists), 'Creative output in sample')
        : UI.kpi('Goals / match', finish ? (tbl.reduce(function (s, r) { return s + r.gf; }, 0) / Math.max(1, tbl.reduce(function (s, r) { return s + r.pl; }, 0) / 2)).toFixed(2) : '—', 'Scoring environment')) +
      UI.kpi('Squad value', U.money(clubs.reduce(function (s, t) { return s + (t.value || 0); }, 0)), 'Aggregated market value') +
      '</div>' +
      '<div id="lgLiveSlot" data-live-stamp><span id="lgLiveStamp">' + (LV && LV.lastAt ? LV.ago() : '') + '</span>' +
      UI.liveBand(fixtures.filter(function (f) { return f.live; }), LV ? LV.live() : []) + '</div>' +
      UI.tabs([{ k: 'standings', label: lg.showcase ? 'Club index' : 'Standings' }, { k: 'fixtures', label: 'Fixtures' }, { k: 'leaders', label: 'Leaders' }, { k: 'analysis', label: 'Analysis' }, { k: 'clubs', label: 'Clubs' }], initialTab, 'lgTabs') +
      '<div class="tab-panel' + (initialTab === 'standings' ? '' : ' hidden') + '" data-panel="standings">' + standings + '</div>' +
      '<div class="tab-panel' + (initialTab === 'fixtures' ? '' : ' hidden') + '" data-panel="fixtures">' + fx + '</div>' +
      '<div class="tab-panel' + (initialTab === 'leaders' ? '' : ' hidden') + '" data-panel="leaders">' + leaders + '</div>' +
      '<div class="tab-panel' + (initialTab === 'analysis' ? '' : ' hidden') + '" data-panel="analysis">' + analysis + '</div>' +
      '<div class="tab-panel' + (initialTab === 'clubs' ? '' : ' hidden') + '" data-panel="clubs">' + clubsHtml + '</div>' +
      '</div>';
    return { title: lg.name, html: html, mount: function (root) {
      tabsMount(root);
      if (VIZ) VIZ.mount(root, { league: lg.id });
      function paintLive() {
        var slot = U.$('#lgLiveSlot', root);
        if (!slot || !document.body.contains(slot)) return;
        var stamp = U.$('#lgLiveStamp', root);
        if (stamp && LV && LV.lastAt) stamp.textContent = LV.ago();
        /* Known fixtures get an identical overlay; playoff ties the standings
           feed does not ship are still live matches for this competition. */
        var known = {};
        (KD.fixturesByLeague[id] || []).forEach(function (f) { known[f.id] = 1; });
        var extra = (LV && LV.live) ? LV.live().filter(function (m) { return !known[m.id] && (m.l === lg.id || (m.h && (KD.teamById[m.h.id] || {}).l === lg.id) || (m.a && (KD.teamById[m.a.id] || {}).l === lg.id)); }) : [];
        slot.innerHTML = UI.liveBand((KD.fixturesByLeague[id] || []).filter(function (f) { return f.live; }), extra);
      }
      global.addEventListener('kestrel:live', paintLive);
    } };
  };

  /* ============================ team ============================ */
  KV.team = function (ctx) {
    var id = Number(ctx.args[0]);
    var t = KD.teamById[id];
    if (!t) return { title: 'Club', html: '<div class="page-head"><div class="shell"><h1>Club not found</h1><p class="sub"><a href="#/competitions">Back to competitions</a></p></div></div>' };
    var lg = KD.league(t.l);
    var squad = (KD.playersByTeam[id] || []).slice().sort(function (a, b) { return b.ks - a.ks; });
    var tbl = KD.table(t.l);
    var pos = tbl.findIndex(function (r) { return r.id === id; }) + 1;
    var fxs = KD.teamFixtures(id, 6);
    var stats = KD.teamStats(id);
    var form = KD.formByTeam[id] || '';

    var html = '<div class="page-head"><div class="shell">' +
      crumb([{ label: 'Kestrel', href: '#/' }, { label: 'Competitions', href: '#/competitions' }, { label: lg.short, href: '#/league/' + lg.id }, { label: t.short }]) +
      '<div class="lg-head"><div class="lg-emblem" style="width:92px;height:92px">' + UI.teamBadge(id, 66, '') + '</div>' +
      '<div style="flex:1;min-width:240px"><h1 class="lg-title">' + U.esc(t.name) + '</h1>' +
      '<div class="lg-meta"><a class="chip" href="#/league/' + lg.id + '">' + (lg.logo ? '<img src="' + lg.logo + '" style="width:14px;height:14px;object-fit:contain" alt="">' : '') + U.esc(lg.name) + '</a>' +
      '<span>' + (pos ? 'Position ' + pos + ' in the table' : '') + '</span><span>·</span><span>' + squad.length + ' players</span><span>·</span><span style="display:inline-flex;gap:3px">' + UI.formPills(form) + '</span></div></div>' +
      '<div class="head-actions"><a class="btn btn-sm" href="#/league/' + lg.id + '?tab=analysis" title="Open this club in the league landscape">' + U.icon('chart', 14) + ' League landscape</a><a class="btn btn-sm" href="#/players?team=' + id + '">Full squad</a><a class="btn btn-brand btn-sm" href="#/builder">Build XI</a></div></div>' +
      '</div></div>' +
      '<div class="shell" style="padding-top:22px">' +
      '<div class="kpi-grid" data-reveal style="margin-bottom:22px">' +
      UI.kpi('Table position', pos ? '#' + pos : '—', form ? 'Last five: ' + form.split('').join(' · ') : 'No results yet') +
      UI.kpi('Squad value', U.money(t.value), 'Market aggregation') +
      UI.kpi('Average age', t.avgAge + 'y', squad.length + ' registered players') +
      UI.kpi('League rank score', t.ks, 'Squad strength index') +
      '</div>' +
      '<div class="split">' +
      '<div class="card" data-reveal><div class="card-head"><h3>Squad</h3><span class="badge">' + squad.length + ' players</span></div><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Player</th><th class="c">Pos</th><th class="c">Age</th><th class="c">Min</th><th class="c">G</th><th class="c">A</th><th class="c">Rtg</th><th class="c">KS</th><th class="r">Value</th></tr></thead><tbody>' +
      squad.map(function (p) {
        return '<tr><td><a class="pt-cell" href="#/player/' + p.id + '">' + UI.photo(p, 'face') + '<div><div class="nm">' + U.esc(p.n) + '</div><div class="cl">' + p.pos + ' · ' + (p.foot || '—') + '</div></div></a></td>' +
          '<td class="c"><span class="badge">' + p.pos + '</span></td><td class="c num">' + p.age + '</td><td class="c num">' + U.num(p.min) + '</td>' +
          '<td class="c num">' + p.gl + '</td><td class="c num">' + p.as + '</td><td class="c num">' + (p.rating || '—') + '</td>' +
          '<td class="c"><span class="ks-pill ' + (p.ks >= 70 ? 'hi' : p.ks >= 58 ? 'mid' : '') + '">' + p.ks + '</span></td>' +
          '<td class="r num">' + U.money(p.val) + '</td></tr>';
      }).join('') + '</tbody></table></div></div>' +
      '<div style="display:flex;flex-direction:column;gap:var(--gap)">' +
      '<div class="card" data-reveal style="--i:1"><div class="card-head"><h3>Next up</h3></div><div style="padding:10px 12px">' +
      (fxs.next.length ? fxs.next.slice(0, 4).map(function (f) { return UI.matchCard(f, {}); }).join('') : '<div class="empty" style="padding:24px">Season complete</div>') +
      '</div></div>' +
      '<div class="card card-pad" data-reveal style="--i:2"><div class="eyebrow" style="margin-bottom:12px">Season shape</div>' +
      '<div class="xi-stat"><span>Goals for / against</span><b>' + stats.gf + ' / ' + stats.ga + '</b></div>' +
      '<div class="xi-stat"><span>BTTS</span><b>' + Math.round(stats.bttsPct) + '%</b></div>' +
      '<div class="xi-stat"><span>Over 2.5</span><b>' + Math.round(stats.over25Pct) + '%</b></div>' +
      '<div class="xi-stat"><span>Clean sheets</span><b>' + stats.cs + '</b></div>' +
      '<div class="xi-stat"><span>Avg goals / game</span><b>' + (stats.avgGf).toFixed(2) + '</b></div>' +
      '</div></div></div></div>';
    return { title: t.name, html: html, mount: function () {} };
  };

  /* ============================ fixtures ============================ */
  KV.fixtures = function (ctx) {
    var leagueFilter = Number(ctx.q.get('league') || 0);
    var list = KD.fixtures.filter(function (f) { return !f.fin && (f.live || f.d >= KD.today) && (!leagueFilter || f.l === leagueFilter); })
      .sort(function (a, b) { return (Date.parse(a.ts) || 0) - (Date.parse(b.ts) || 0); }).slice(0, 60);
    var results = KD.recent.filter(function (f) { return !leagueFilter || f.l === leagueFilter; }).slice(0, 24);
    var liveFx = KD.fixtures.filter(function (f) { return f.live && (!leagueFilter || f.l === leagueFilter); });
    var groups = {};
    list.forEach(function (f) { (groups[f.d] = groups[f.d] || []).push(f); });
    var days = Object.keys(groups).sort();

    var html = '<div class="page-head"><div class="shell">' +
      crumb([{ label: 'Kestrel', href: '#/' }, { label: 'Fixtures' }]) +
      '<div class="head-row"><div><h1>The fixture list,<br>with context.</h1><p class="sub">Matches in play and ahead, grouped by matchday, with the model’s read. Finished games keep their final score.</p></div>' +
      '<div class="head-actions"><select class="select" id="fxLeague" style="min-width:220px"><option value="0">All competitions</option>' +
      KD.leagues.map(function (l) { return '<option value="' + l.id + '"' + (l.id === leagueFilter ? ' selected' : '') + '>' + U.esc(l.name) + '</option>'; }).join('') +
      '</select></div></div></div></div>' +
      '<div class="shell" style="padding-top:26px">' +
      '<div id="fxLiveSlot">' + UI.liveBand(liveFx) + '</div>' +
      (days.length ? days.map(function (d) {
        return '<div class="fx-day" data-reveal><div class="fx-day-head"><span>' + U.date(d, { long: true }) + '</span><i></i><span class="badge">' + groups[d].length + (groups[d].length === 1 ? ' match' : ' matches') + '</span></div>' +
          '<div class="fx-rows">' + groups[d].map(function (f) {
            var pred = KD.predict(f.h, f.a, f.l);
            var h = KD.team(f.h), a = KD.team(f.a);
            var time = f.ts ? new Date(f.ts).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '—';
            var live = !!f.live;
            return '<div class="fx-row' + (live ? ' is-live' : '') + '" data-fx="' + f.id + '">' +
              '<div class="fx-time"><b class="' + (live ? 'fx-clock' : '') + '">' + (live ? U.esc(f.minute || 'LIVE') : time) + '</b><span>' + U.esc(KD.league(f.l).short) + '</span></div>' +
              '<a class="fx-team" href="#/team/' + h.id + '">' + U.esc(h.name) + UI.teamBadge(h.id, 22) + '</a>' +
              '<div class="fx-mid">' + (live ? '<b class="fx-score">' + (f.hg == null ? 0 : f.hg) + '<i>:</i>' + (f.ag == null ? 0 : f.ag) + '</b>' : U.icon('clock', 14)) + '</div>' +
              '<a class="fx-team away" href="#/team/' + a.id + '">' + UI.teamBadge(a.id, 22) + U.esc(a.name) + '</a>' +
              '<div class="fx-prob' + (live ? ' is-live' : '') + '">' + (live ? '<span class="live-pill">LIVE</span>' : (pred ? '<span class="h">' + Math.round(pred.p1 * 100) + '%</span><span class="d">' + Math.round(pred.px * 100) + '%</span><span class="a">' + Math.round(pred.p2 * 100) + '%</span>' : '')) + '</div>' +
              '</div>';
          }).join('') + '</div></div>';
      }).join('') : UI.empty('No fixtures', 'Try another competition.')) +
      '<div class="section" style="padding-top:44px"><div class="section-head"><div><div class="eyebrow">Recent</div><h2>Results</h2></div></div>' +
      '<div class="card"><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Date</th><th>Competition</th><th>Home</th><th class="c">Score</th><th>Away</th></tr></thead><tbody>' +
      results.map(function (f) {
        return '<tr><td class="num">' + U.date(f.d) + '</td><td>' + U.esc(KD.league(f.l).short) + '</td>' +
          '<td><a class="team-cell" href="#/team/' + f.h + '">' + UI.teamBadge(f.h, 18) + U.esc(KD.team(f.h).short) + '</a></td>' +
          '<td class="c num"><b>' + f.hg + ' – ' + f.ag + '</b></td>' +
          '<td><a class="team-cell" href="#/team/' + f.a + '">' + UI.teamBadge(f.a, 18) + U.esc(KD.team(f.a).short) + '</a></td></tr>';
      }).join('') + '</tbody></table></div></div></div>' +
      '</div>';
    return {
      title: 'Fixtures', html: html, mount: function (root) {
        var sel = U.$('#fxLeague', root);
        if (sel) sel.addEventListener('change', function () { location.hash = '/fixtures' + (sel.value !== '0' ? '?league=' + sel.value : ''); });
        function paintLive() {
          var slot = U.$('#fxLiveSlot', root);
          if (slot) slot.innerHTML = UI.liveBand(KD.fixtures.filter(function (f) { return f.live && (!leagueFilter || f.l === leagueFilter); }));
          U.$$('[data-fx]', root).forEach(function (row) {
            var f = KD.fixtureById[row.getAttribute('data-fx')];
            if (!f) return;
            var live = !!f.live, fin = !!f.fin;
            row.classList.toggle('is-live', live);
            row.classList.toggle('is-fin', fin);
            var clock = row.querySelector('.fx-time b');
            if (clock) {
              clock.textContent = live ? (f.minute || 'LIVE') : fin ? 'FT' : (f.ts ? new Date(f.ts).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '—');
              clock.classList.toggle('fx-clock', live);
            }
            var mid = row.querySelector('.fx-mid');
            if (mid) mid.innerHTML = (live || fin) ? '<b class="fx-score">' + (f.hg == null ? 0 : f.hg) + '<i>:</i>' + (f.ag == null ? 0 : f.ag) + '</b>' : U.icon('clock', 14);
            var pr = row.querySelector('.fx-prob');
            if (pr) pr.innerHTML = live ? '<span class="live-pill">LIVE</span>' : '';
          });
        }
        global.addEventListener('kestrel:live', paintLive);
      }
    };
  };
})(window);
