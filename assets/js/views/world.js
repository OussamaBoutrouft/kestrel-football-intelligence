/* ==========================================================================
   KESTREL — World coverage
   --------------------------------------------------------------------------
   Every competition Kestrel knows, live feed or public archive, on one map:
   where the football is happening today, which regions are covered, how many
   fixtures are live, upcoming or settled, and how scores keep themselves up
   to date without an operator.
   ========================================================================== */
(function (global) {
  'use strict';
  var U = global.KIT, KD = global.KD, UI = global.KUI, LV = global.KLV;
  var KV = global.KV = global.KV || {};

  var REGIONS = [
    { key: 'AFR', label: 'Africa', ccs: ['MAR', 'DZA', 'TUN', 'EGY', 'NGA', 'GHA', 'SEN', 'KEN', 'MWI', 'RWA', 'TZA', 'UGA', 'ZMB', 'ZWE', 'ZAF', 'COD', 'AFR', 'CIV', 'CMR', 'MLI', 'LBY', 'SUD', 'ETH', 'ANG', 'MOZ', 'BFA'] },
    { key: 'ASI', label: 'Asia & Pacific', ccs: ['JPN', 'CHN', 'KOR', 'KAZ', 'IND', 'THA', 'SGP', 'VIE', 'IDN', 'UZB', 'PHI', 'AUS', 'NZL', 'MYS', 'QAT', 'ARE', 'SAU', 'IRN', 'JOR', 'LBN', 'IRQ', 'ISR'] },
    { key: 'EUR', label: 'Europe', ccs: ['ENG', 'ESP', 'ITA', 'GER', 'FRA', 'POR', 'NED', 'BEL', 'TUR', 'POL', 'CRO', 'SRB', 'DEN', 'SWE', 'NOR', 'AUT', 'SUI', 'GRE', 'CZE', 'ROU', 'HUN', 'UKR', 'RUS', 'SVK', 'SVN', 'BGR', 'IRL', 'SCO', 'WAL', 'NIR', 'ISL', 'FIN'] },
    { key: 'AME', label: 'Americas', ccs: ['USA', 'CAN', 'MEX', 'BRA', 'ARG', 'COL', 'ECU', 'PAR', 'CHI', 'URU', 'PER', 'BOL', 'VEN', 'NCA', 'SAM', 'CRC', 'HON', 'GTM', 'SLV', 'PAN', 'NIC'] }
  ];

  function regionOf(cc) {
    for (var i = 0; i < REGIONS.length; i++) if (REGIONS[i].ccs.indexOf(cc) > -1) return REGIONS[i];
    return { key: 'OTH', label: 'Other', ccs: [] };
  }
  function crumb(items) {
    return '<div class="crumb">' + items.map(function (it, i) {
      return (i ? '<span style="opacity:.5">/</span>' : '') + (it.href ? '<a href="' + it.href + '">' + it.label + '</a>' : '<span>' + it.label + '</span>');
    }).join('') + '</div>';
  }
  function sectionHead(eyebrow, title, meta) {
    return '<div class="section-head"><div><div class="eyebrow">' + eyebrow + '</div><h2>' + title + '</h2></div>' + (meta || '') + '</div>';
  }
  function kick(ts) {
    if (!ts) return '—';
    var d = new Date(ts);
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }) + ' · ' + d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  }

  /* Competition index: live feed competitions plus archive competitions. */
  function competitions() {
    return KD.leagues.map(function (l) {
      var fixtures = KD.fixturesByLeague[l.id] || [];
      var today = KD.today;
      var upcoming = fixtures.filter(function (f) { return !f.fin && f.d && f.d >= today; });
      var results = fixtures.filter(function (f) { return f.fin; });
      var goals = results.reduce(function (a, f) { return a + (f.hg || 0) + (f.ag || 0); }, 0);
      return {
        id: l.id, name: l.name, short: l.short, cc: l.cc, region: regionOf(l.cc),
        src: l.src || 'fotmob',
        season: l.season || '',
        teams: (l.teams || []).length,
        fixtures: fixtures.length, results: results.length, upcoming: upcoming.length,
        goals: goals, avgGoals: results.length ? goals / results.length : null,
        next: upcoming.sort(function (a, b) { return a.d < b.d ? -1 : 1; })[0] || null,
        last: results.sort(function (a, b) { return a.d < b.d ? 1 : -1; })[0] || null
      };
    });
  }

  function coverageBar(list) {
    var live = list.filter(function (c) { return c.src !== 'openfootball'; }).length;
    var archive = list.length - live;
    return '<div class="wc-bar"><i style="width:' + (list.length ? (live / list.length * 100) : 0) + '%"></i></div>' +
      '<div class="wc-legend"><span><i class="dot live"></i>' + live + ' live feeds</span><span><i class="dot archive"></i>' + archive + ' archives</span></div>';
  }

  function competitionRow(c, i) {
    var badge = c.src === 'openfootball' ? '<span class="wc-tag">archive</span>' : '<span class="wc-tag live">live</span>';
    var nextTxt = c.next ? (KD.teamById[c.next.h] ? KD.teamById[c.next.h].short : '') + ' v ' + (KD.teamById[c.next.a] ? KD.teamById[c.next.a].short : '') + ' · ' + kick(c.next.ts) : 'Season complete';
    return '<a class="wc-row" href="#/league/' + c.id + '" data-reveal style="--i:' + (i % 6) + '">' +
      '<span class="wc-name"><b>' + U.esc(c.name) + '</b><small>' + U.esc(c.cc || '') + ' · ' + U.esc(c.season || '') + '</small></span>' +
      badge +
      '<span class="wc-num"><b>' + c.teams + '</b><small>clubs</small></span>' +
      '<span class="wc-num"><b>' + c.fixtures + '</b><small>fixtures</small></span>' +
      '<span class="wc-num"><b>' + c.upcoming + '</b><small>to play</small></span>' +
      '<span class="wc-num"><b>' + (c.avgGoals == null ? '—' : c.avgGoals.toFixed(2)) + '</b><small>goals/game</small></span>' +
      '<span class="wc-next">' + U.esc(nextTxt) + '</span>' +
      '</a>';
  }

  KV.world = function () {
    var list = competitions();
    var live = LV && LV.data ? LV.data : { matches: [], counts: {} };
    var matches = live.matches || [];
    var byRegion = {};
    REGIONS.concat([{ key: 'OTH', label: 'Other', ccs: [] }]).forEach(function (r) { byRegion[r.key] = []; });
    list.forEach(function (c) { (byRegion[c.region.key] = byRegion[c.region.key] || []).push(c); });
    var overlay = KD.overlay || null;
    var liveNow = matches.filter(function (m) { return m.state === 'live'; });
    var totalTeams = list.reduce(function (a, c) { return a + c.teams; }, 0);
    var totalFixtures = list.reduce(function (a, c) { return a + c.fixtures; }, 0);
    var archiveCount = list.filter(function (c) { return c.src === 'openfootball'; }).length;

    var html = '<div class="page-head"><div class="shell">' +
      crumb([{ label: 'Kestrel', href: '#/' }, { label: 'World coverage' }]) +
      '<div class="head-row"><div><div class="eyebrow">Global index</div>' +
      '<h1>Football,<br>everywhere.</h1><p class="sub">Every competition Kestrel tracks — live feeds and the public season archives of Asia, Africa, the Americas and Oceania — in one place. Scores refresh by themselves; the archive layer tops up competitions no free live feed covers.</p></div>' +
      '<div class="live-side"><div class="live-updated"><span class="live-dot' + (LV && LV.error ? ' off' : '') + '"></span><b>' + (LV && LV.lastAt ? 'Updated ' + LV.ago() : LV && LV.error ? 'Feed unavailable' : 'Connecting…') + '</b><small>' + (overlay ? 'Archives synced ' + new Date(overlay.generated).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : 'Waiting for archives') + '</small></div>' +
      '<a class="btn btn-brand" href="#/competitions">' + U.icon('list', 14) + ' All competitions</a></div></div>' +
      '<div class="live-stats">' +
      '<div class="live-stat"><b>' + list.length + '</b><span>Competitions</span></div>' +
      '<div class="live-stat"><b>' + totalTeams + '</b><span>Clubs</span></div>' +
      '<div class="live-stat"><b>' + totalFixtures.toLocaleString('en-GB') + '</b><span>Fixtures indexed</span></div>' +
      '<div class="live-stat"><b>' + (liveNow.length || (live.counts && live.counts.live) || 0) + '</b><span>Live right now</span></div>' +
      '</div></div></div>';

    html += '<div class="shell" style="padding-top:34px">';
    html += '<div class="wc-regions">';
    REGIONS.forEach(function (r) {
      var group = byRegion[r.key] || [];
      html += '<div class="wc-region" data-reveal>' +
        '<div class="wc-region-head"><h3>' + r.label + '</h3><span class="badge">' + group.length + '</span></div>' +
        coverageBar(group) +
        '<div class="wc-region-body">' + (group.length ? group.sort(function (a, b) { return b.fixtures - a.fixtures; }).slice(0, 8).map(function (c, i) { return competitionRow(c, i); }).join('') : UI.empty('No competition yet', 'This region will appear as soon as a public source covers it.')) + '</div>' +
        '</div>';
    });
    html += '</div>';
    html += '<div class="section">' + sectionHead('How it stays fresh', 'Automatic refresh chain', '<span class="badge">' + archiveCount + ' archive competitions</span>') +
      '<div class="wc-chain">' +
      '<div class="wc-step"><span>1</span><div><h4>Live matchday</h4><p>Every 20 s the browser asks <code>/api/live</code>; the server refreshes scores from the public match feed every 10 minutes.</p></div></div>' +
      '<div class="wc-step"><span>2</span><div><h4>Squads &amp; metrics</h4><p>A scheduled pipeline re-scrapes squads and recomputes every player metric. A guard refuses any partial dataset.</p></div></div>' +
      '<div class="wc-step"><span>3</span><div><h4>World archives</h4><p>Public-domain season files are read every two hours and merged: new scorelines, postponements and rounds appear without an operator.</p></div></div>' +
      '<div class="wc-step"><span>4</span><div><h4>Overlay publish</h4><p>Score corrections land in <code>live-overlay.js</code>, applied on the next page load — no cache flush, no service interruption.</p></div></div>' +
      '</div>' +
      (overlay ? '<p class="sub" style="margin-top:16px">Last archive sync: ' + overlay.updated + ' scoreline updates over ' + overlay.scanned.toLocaleString('en-GB') + ' fixtures, ' + new Date(overlay.generated).toLocaleString('en-GB') + '.</p>' : '') +
      '</div>';

    html += '<div class="section">' + sectionHead('Today', 'Matches in the live feed', '<span class="badge live-badge"><span class="live-dot"></span>' + ((live.counts && live.counts.matches) || matches.length) + ' in feed</span>') +
      (matches.length ? '<div class="wc-feed">' + matches.slice(0, 18).map(function (m, i) {
        var h = KD.teamById[m.h.id], a = KD.teamById[m.a.id];
        return '<a class="wc-feed-row" href="#/league/' + m.l + '" data-reveal style="--i:' + (i % 6) + '">' +
          '<span class="wc-feed-lg">' + U.esc(m.ln || '') + '</span>' +
          '<span class="wc-feed-t">' + U.esc(h ? h.short : m.h.name) + '</span>' +
          '<b class="wc-feed-s">' + (m.state === 'sched' ? kick(m.ts) : ((m.h.score == null ? 0 : m.h.score) + ' – ' + (m.a.score == null ? 0 : m.a.score))) + '</b>' +
          '<span class="wc-feed-t a">' + U.esc(a ? a.short : m.a.name) + '</span>' +
          '<span class="wc-feed-st ' + m.state + '">' + (m.state === 'live' ? (m.minute || 'LIVE') : m.state === 'ft' ? 'FT' : 'Upcoming') + '</span>' +
          '</a>';
      }).join('') + '</div>' : UI.empty('Feed idle', 'The live feed reconnects automatically.')) +
      '</div>';

    html += '<div class="section">' + sectionHead('Full index', 'Every competition', '<span class="badge">' + list.length + '</span>') +
      '<div class="wc-table">' + list.slice().sort(function (a, b) { return b.fixtures - a.fixtures; }).map(competitionRow).join('') + '</div>' +
      '</div>';

    html += '</div>';

    return {
      title: 'World coverage', html: html,
      mount: function (root) {
        var mounted = true;
        function paint() { if (!mounted || !root.isConnected) return; }
        global.addEventListener('kestrel:live', paint);
        if (LV && LV.refresh) LV.refresh(true).then(paint);
        return function () { mounted = false; global.removeEventListener('kestrel:live', paint); };
      }
    };
  };
})(window);
