/* ==========================================================================
   KESTREL — match centre
   Rich match sheet: scoreboard, timeline, stats, lineups and head-to-head.
   Base data comes from the live feed; /api/match adds the public match page.
   ========================================================================== */
(function (global) {
  'use strict';
  var U = global.KIT, KD = global.KD, UI = global.KUI;
  var KM = global.KMatch = global.KMatch || {};

  function esc(v) { return U.esc(v == null ? '' : String(v)); }
  function num(v) { var n = parseFloat(String(v == null ? '' : v).replace('%', '').replace(',', '.')); return isFinite(n) ? n : null; }
  function pct(v, total) { if (!total) return 50; return Math.max(0, Math.min(100, (v / total) * 100)); }
  function teamOf(id) { return KD.teamById[id] || null; }
  function leagueOf(id) { return KD.leagueById[id] || null; }
  function teamName(m, side) {
    if (!m) return '';
    var t = side === 'h' ? m.h : m.a, lt = teamOf(t.id);
    return lt ? lt.name : (t.name || '');
  }
  function teamShort(m, side) {
    var t = side === 'h' ? m.h : m.a, lt = teamOf(t.id);
    return lt ? (lt.short || lt.name) : (t.name || '');
  }
  function crest(m, side, size) {
    var t = side === 'h' ? m.h : m.a, lt = teamOf(t.id), src = lt && lt.logo ? lt.logo : (t.logo || '');
    var av = U.avatar(t.name || 'Team', t.id || side);
    if (!src) return '<img class="ms-crest" src="' + av + '" alt="" width="' + (size || 54) + '" height="' + (size || 54) + '">';
    return '<img class="ms-crest" src="' + esc(src) + '" alt="' + esc(t.name) + '" width="' + (size || 54) + '" height="' + (size || 54) + '" loading="eager" onerror="this.onerror=null;this.src=\'' + av + '\'">';
  }
  function leagueBadge(id, cls) {
    var lg = leagueOf(id);
    if (!lg || !lg.logo) return '';
    return '<img class="' + (cls || 'ms-lg-logo') + '" src="' + esc(lg.logo) + '" alt="" width="22" height="22" loading="eager">';
  }
  function statusLabel(m) {
    if (m.state === 'live') return String(m.minute || 'LIVE').toUpperCase() === 'HT' ? 'HALF TIME' : 'LIVE ' + (m.minute || '');
    if (m.state === 'ft') return 'FULL TIME';
    if (m.ts) return new Date(m.ts).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
    return 'SCHEDULED';
  }
  function dateLabel(ts) {
    if (!ts) return '';
    try { return new Date(ts).toLocaleString('en-GB', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }); }
    catch (e) { return String(ts).slice(0, 16); }
  }
  function formPills(form) {
    if (!form) return '<span class="dim">—</span>';
    return String(form).slice(0, 5).split('').map(function (c) { return '<span class="form-pill ' + c.toLowerCase() + '">' + c + '</span>'; }).join('');
  }
  function tableRow(leagueId, teamId) {
    var rows = KD.table(leagueId) || [];
    for (var i = 0; i < rows.length; i++) if (Number(rows[i].id) === Number(teamId)) return { row: rows[i], pos: i + 1 };
    return null;
  }
  function localH2H(m) {
    if (!m || !m.h || !m.a) return [];
    var list = (KD.fixturesByTeam && KD.fixturesByTeam[m.h.id] || []).filter(function (f) {
      return f.fin && f.hg != null && (Number(f.h) === Number(m.a.id) || Number(f.a) === Number(m.a.id));
    });
    list.sort(function (a, b) { return a.d < b.d ? 1 : -1; });
    return list.slice(0, 5).map(function (f) {
      var home = Number(f.h) === Number(m.h.id);
      return { date: f.d, home: KD.teamName(f.h), away: KD.teamName(f.a), score: f.hg + ' - ' + f.ag, homeId: f.h, awayId: f.a, mine: home ? f.h : f.a };
    });
  }
  function playerPhoto(p) {
    var local = KD.playerById[p.id];
    if (local) return U.img(KD.photo(local), 'ms-player-photo', local.n, U.avatar(local.n, local.t));
    var src = p.id ? 'https://images.fotmob.com/image_resources/playerimages/' + p.id + '.png' : U.avatar(p.name || 'Player', p.id || 0);
    return '<img class="ms-player-photo" src="' + esc(src) + '" alt="" loading="lazy" onerror="this.onerror=null;this.src=\'' + U.avatar(p.name || 'Player', p.id || 0) + '\'">';
  }
  function playerLink(p, side, role) {
    var body = playerPhoto(p) + '<span class="ms-player-name">' + esc(p.name) + '</span>';
    return '<button type="button" class="ms-player ms-player-btn" data-ms-player="' + esc(p.id) + '" data-ms-side="' + esc(side) + '" data-ms-role="' + esc(role) + '">' + body + '</button>';
  }
  function rating(r) {
    if (r == null || r === '') return '';
    var n = num(r);
    return '<b class="ms-rating' + (n != null && n >= 7.5 ? ' hot' : n != null && n < 6 ? ' cold' : '') + '">' + (n != null ? n.toFixed(1) : esc(r)) + '</b>';
  }
  function emptyBlock(title, text) {
    return '<div class="ms-empty"><b>' + esc(title) + '</b><span>' + esc(text) + '</span></div>';
  }

  function hero(m, lg) {
    var homeRow = tableRow(m.l, m.h.id), awayRow = tableRow(m.l, m.a.id);
    var homeMeta = homeRow ? '#' + homeRow.pos + ' · ' + homeRow.row.pts + ' pts' : '—';
    var awayMeta = awayRow ? '#' + awayRow.pos + ' · ' + awayRow.row.pts + ' pts' : '—';
    var score = m.h.score == null ? '–' : m.h.score;
    var score2 = m.a.score == null ? '–' : m.a.score;
    var liveClass = m.state === 'live' ? ' live' : m.state === 'ft' ? ' ft' : '';
    return '<div class="ms-hero' + liveClass + '">' +
      '<button class="icon-btn ms-close" data-close aria-label="Close match centre">✕</button>' +
      '<div class="ms-hero-top"><span class="ms-comp">' + leagueBadge(m.l) + '<b>' + esc(lg ? lg.name : (m.ln || '')) + '</b></span><span class="ms-hero-date" id="msDate">' + esc(dateLabel(m.ts)) + '</span></div>' +
      '<div class="ms-scoreboard">' +
        '<a class="ms-side home" href="#/team/' + (m.h.id || '') + '">' + crest(m, 'h', 58) + '<span class="ms-name">' + esc(teamName(m, 'h')) + '</span><small>' + homeMeta + '</small></a>' +
        '<div class="ms-score-mid"><div class="ms-scoreline"><b id="msHomeScore">' + score + '</b><i>:</i><b id="msAwayScore">' + score2 + '</b></div><span class="ms-state' + (m.state === 'live' ? ' is-live' : '') + '" id="msStatus"><i></i>' + esc(statusLabel(m)) + '</span></div>' +
        '<a class="ms-side away" href="#/team/' + (m.a.id || '') + '">' + crest(m, 'a', 58) + '<span class="ms-name">' + esc(teamName(m, 'a')) + '</span><small>' + awayMeta + '</small></a>' +
      '</div>' +
      '<div class="ms-meta" id="msMeta">' + metaChips(m, null) + '</div>' +
    '</div>';
  }
  function metaChips(m, d) {
    var chips = [];
    if (d && d.info) {
      if (d.info.stadium) chips.push(U.icon('pin', 12) + esc(d.info.stadium));
      if (d.info.city) chips.push(esc(d.info.city));
      if (d.info.referee) chips.push('Ref ' + esc(d.info.referee));
      if (d.info.attendance) chips.push('Att ' + Number(d.info.attendance).toLocaleString('en-GB'));
      if (d.info.round) chips.push('Round ' + esc(d.info.round));
    } else if (m.ts) {
      chips.push(esc(new Date(m.ts).toLocaleString('en-GB', { weekday: 'short', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })));
      if (m.ln) chips.push(esc(m.ln));
    }
    if (!chips.length) return '';
    return chips.map(function (c) { return '<span class="ms-chip">' + c + '</span>'; }).join('');
  }
  function tabs(active) {
    var items = [['summary', 'Summary'], ['stats', 'Statistics'], ['lineups', 'Line-ups'], ['h2h', 'Head to head']];
    return '<div class="ms-tabs" role="tablist">' + items.map(function (it) {
      return '<button class="ms-tab' + (active === it[0] ? ' is-active' : '') + '" role="tab" data-mtab="' + it[0] + '">' + it[1] + '</button>';
    }).join('') + '</div>';
  }
  function skeleton() {
    return '<div class="ms-skeleton"><span></span><span></span><span></span><div class="ms-skeleton-grid"><i></i><i></i></div></div>';
  }

  function miniFixtures(m, side) {
    var tid = side === 'h' ? m.h.id : m.a.id;
    var all = (KD.fixturesByTeam && KD.fixturesByTeam[tid]) || [];
    var past = all.filter(function (f) { return f.fin && f.hg != null; }).sort(function (a, b) { return a.d < b.d ? 1 : -1; }).slice(0, 3);
    var next = all.filter(function (f) { return !f.fin && f.d >= KD.today; }).sort(function (a, b) { return a.d < b.d ? -1 : 1; }).slice(0, 3);
    function row(f) {
      var home = Number(f.h) === Number(tid);
      var opp = KD.teamName(home ? f.a : f.h);
      var val = f.fin ? ((home ? f.hg : f.ag) + '-' + (home ? f.ag : f.hg)) : (f.ts ? new Date(f.ts).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '—');
      return '<div class="ms-fx-row"><span>' + esc(U.date(f.d)) + '</span><b>' + (home ? '' : 'at ') + esc(opp) + '</b><i class="' + (f.fin ? (Number(home ? f.hg : f.ag) > Number(home ? f.ag : f.hg) ? 'w' : Number(home ? f.hg : f.ag) < Number(home ? f.ag : f.hg) ? 'l' : 'd') : '') + '">' + esc(val) + '</i></div>';
    }
    return '<div class="ms-fx"><div class="ms-fx-team">' + crest(m, side, 24) + '<b>' + esc(teamShort(m, side)) + '</b></div>' +
      '<div class="ms-fx-label">Last results</div>' + (past.length ? past.map(row).join('') : '<div class="dim ms-fx-empty">No results yet</div>') +
      '<div class="ms-fx-label">Next fixtures</div>' + (next.length ? next.map(row).join('') : '<div class="dim ms-fx-empty">No upcoming fixture</div>') + '</div>';
  }
  function summary(m, d) {
    var out = [];
    var events = (d && d.events ? d.events : []).filter(function (e) { return !/^(AddedTime|Half|Period|End|Start)$/i.test(e.type); });
    out.push('<div class="ms-section"><div class="ms-section-head"><h3>Match timeline</h3><span class="ms-note">' + (events.length ? events.length + ' events' : 'Goals, cards and substitutions') + '</span></div>');
    if (events.length) {
      out.push('<div class="ms-timeline">');
      events.forEach(function (e) {
        var icon = '•';
        var cls = e.home ? 'home' : 'away';
        if (e.type === 'Goal') icon = '&#9917;';
        else if (e.type === 'Card') icon = '<i class="ms-card ' + (/red/i.test(e.detail) ? 'red' : 'yellow') + '"></i>';
        else if (e.type === 'Substitution') icon = '&#8644;';
        else if (e.type === 'Penalty') icon = 'P';
        var text = '';
        if (e.type === 'Substitution' && e.swap && e.swap.length) {
          text = '<b>' + esc(e.swap[0] && e.swap[0].name || e.name) + '</b> <span>in</span> · ' + esc(e.swap[1] && e.swap[1].name || '') + ' <span>out</span>';
        } else {
          text = '<b>' + esc(e.name || e.type) + '</b>' + (e.assist ? ' <span>assist ' + esc(e.assist) + '</span>' : '') + (e.detail && e.type !== 'Goal' ? ' <span>' + esc(e.detail) + '</span>' : '');
        }
        out.push('<div class="ms-event ' + cls + '"><span class="ms-min">' + esc(e.minute) + (e.extra ? '+' + esc(e.extra) : '') + "'</span><span class=\"ms-ev-icon\">" + icon + '</span><span class="ms-ev-text">' + text + '</span>' + (e.score ? '<span class="ms-ev-score">' + esc(e.score) + '</span>' : '') + '</div>');
      });
      out.push('</div>');
    } else {
      out.push(emptyBlock(m.state === 'sched' ? 'Not started' : 'No events yet', m.state === 'sched' ? 'The timeline opens at kick-off.' : 'The match is still waiting for its first key moment.'));
    }
    out.push('</div>');

    var p = null;
    try { p = KD.predict(m.h.id, m.a.id, m.l); } catch (e) {}
    var hr = tableRow(m.l, m.h.id), ar = tableRow(m.l, m.a.id);
    out.push('<div class="ms-grid2">');
    out.push('<div class="ms-panel-card"><div class="ms-section-head"><h3>Kestrel model</h3><span class="ms-note">Poisson</span></div>');
    if (p) {
      out.push('<div class="ms-prob"><div><span>Home</span><b>' + Math.round(p.p1 * 100) + '%</b></div><div><span>Draw</span><b>' + Math.round(p.px * 100) + '%</b></div><div><span>Away</span><b>' + Math.round(p.p2 * 100) + '%</b></div></div>');
      out.push('<div class="ms-prob-bar"><i class="h" style="width:' + (p.p1 * 100).toFixed(1) + '%"></i><i class="d" style="width:' + (p.px * 100).toFixed(1) + '%"></i><i class="a" style="width:' + (p.p2 * 100).toFixed(1) + '%"></i></div>');
    } else {
      out.push(emptyBlock('Outside the modelled set', 'This fixture has no club-level model line.'));
    }
    out.push('</div>');
    out.push('<div class="ms-panel-card"><div class="ms-section-head"><h3>Standings snapshot</h3><span class="ms-note">' + esc(KD.league(m.l) ? KD.league(m.l).short : '') + '</span></div>');
    if (hr || ar) {
      out.push('<div class="ms-standings">');
      if (hr) out.push('<div><b>#' + hr.pos + '</b><span>' + esc(teamShort(m, 'h')) + '</span><small>' + hr.row.pl + ' played · ' + hr.row.pts + ' pts</small>' + formPills(hr.row.form) + '</div>');
      if (ar) out.push('<div><b>#' + ar.pos + '</b><span>' + esc(teamShort(m, 'a')) + '</span><small>' + ar.row.pl + ' played · ' + ar.row.pts + ' pts</small>' + formPills(ar.row.form) + '</div>');
      out.push('</div>');
    } else {
      out.push(emptyBlock('No table snapshot', 'This competition does not publish a league table.'));
    }
    out.push('</div></div>');
    out.push('<div class="ms-fixgrid">' + miniFixtures(m, 'h') + miniFixtures(m, 'a') + '</div>');

    var h2h = localH2H(m);
    if (h2h.length) {
      out.push('<div class="ms-section"><div class="ms-section-head"><h3>Recent meetings</h3><span class="ms-note">All competitions</span></div><div class="ms-h2h-list">');
      h2h.forEach(function (x) {
        out.push('<div class="ms-h2h-row"><span>' + esc(U.date(x.date)) + '</span><b>' + esc(x.home) + ' ' + esc(x.score) + ' ' + esc(x.away) + '</b><small>' + (Number(x.mine) === Number(m.h.id) ? 'Home' : 'Away') + '</small></div>');
      });
      out.push('</div></div>');
    }
    return out.join('');
  }

  function statRows(rows) {
    return rows.map(function (r) {
      var hv = num(r.home), av = num(r.away);
      var canBar = hv != null && av != null && hv >= 0 && av >= 0;
      var total = canBar ? hv + av : 0;
      var suffix = /possession/i.test(r.label) || /percentage/i.test(String(r.format)) ? '%' : '';
      var h = canBar ? pct(hv, total) : 50, a = canBar ? 100 - h : 50;
      return '<div class="ms-stat-row"><div class="ms-stat-vals"><b class="' + (r.highlighted === 'home' ? 'hot' : '') + '">' + esc(r.home) + suffix + '</b><span>' + esc(r.label) + '</span><b class="' + (r.highlighted === 'away' ? 'hot' : '') + '">' + esc(r.away) + suffix + '</b></div>' +
        (canBar && total ? '<div class="ms-stat-track"><i class="h" style="width:' + h.toFixed(1) + '%"></i><i class="a" style="width:' + a.toFixed(1) + '%"></i></div>' : '') + '</div>';
    }).join('');
  }
  function stats(d) {
    if (!d || !d.stats || !d.stats.length) return emptyBlock('Statistics unavailable', 'Detailed match statistics are not published for this fixture.');
    return d.stats.map(function (g) {
      return '<div class="ms-section"><div class="ms-section-head"><h3>' + esc(g.title) + '</h3></div><div class="ms-stats">' + statRows(g.rows) + '</div></div>';
    }).join('');
  }

  function formationLines(formation) {
    var parts = String(formation || '').split('-').map(function (x) { return parseInt(x, 10); }).filter(function (n) { return isFinite(n) && n > 0; });
    var total = parts.reduce(function (a, b) { return a + b; }, 0);
    if (!parts.length || total !== 10) return [4, 4, 2];
    return parts;
  }
  function pitchLabel(name) {
    var s = String(name || '').trim();
    if (s.length <= 13) return s;
    var parts = s.split(/\s+/);
    return parts[parts.length - 1];
  }
  function pitchPlayer(p, x, y, side, role) {
    var label = pitchLabel(p.name);
    var photo = playerPhoto(p).replace('loading="lazy"', 'loading="eager"');
    var body = '<span class="ms-pitch-photo">' + photo +
      (p.number ? '<b class="ms-pitch-num">' + esc(p.number) + '</b>' : '') +
      (p.captain ? '<b class="ms-pitch-cap">C</b>' : '') + '</span>' +
      '<span class="ms-pitch-name" title="' + esc(p.name) + '">' + esc(label) + '</span>' +
      (p.rating != null && p.rating !== '' ? '<span class="ms-pitch-rate">' + rating(p.rating) + '</span>' : '');
    var style = 'left:' + x.toFixed(1) + '%;top:' + y.toFixed(1) + '%';
    return '<button type="button" class="ms-pitch-player" data-ms-player="' + esc(p.id) + '" data-ms-side="' + esc(side) + '" data-ms-role="' + esc(role) + '" style="' + style + '">' + body + '</button>';
  }
  function pitch(m, side, t) {
    var xs = t.starters || [];
    if (!xs.length) return '';
    var lines = formationLines(t.formation);
    var out = pitchPlayer(xs[0], 50, 89, side, 'starter');
    var idx = 1;
    for (var li = 0; li < lines.length; li++) {
      var n = lines[li];
      var y = lines.length === 1 ? 45 : 70 - (li * 55) / (lines.length - 1);
      for (var i = 0; i < n && idx < xs.length; i++, idx++) {
        var x = n === 1 ? 50 : 12 + (i * 76) / (n - 1);
        out += pitchPlayer(xs[idx], x, y, side, 'starter');
      }
    }
    while (idx < xs.length) {
      out += pitchPlayer(xs[idx], 12 + ((idx % 5) * 19), 30, side, 'starter');
      idx++;
    }
    return '<div class="ms-pitch-card"><div class="ms-pitch-head"><span>Formation map</span><b>' + (t.formation ? esc(t.formation) : 'XI') + '</b></div>' +
      '<div class="ms-pitch" aria-label="' + esc(side === 'home' ? teamName(m, 'h') : teamName(m, 'a')) + ' starting formation">' +
      '<span class="ms-pitch-box top"></span><span class="ms-pitch-box bottom"></span>' +
      '<span class="ms-pitch-goal top"></span><span class="ms-pitch-goal bottom"></span>' +
      '<span class="ms-pitch-spot"></span>' + out + '</div>' +
      '<div class="ms-pitch-legend"><span>Starting XI</span><span>Tap a player for profile</span></div></div>';
  }
  function lineupSide(m, d, side) {
    var t = d.lineup && d.lineup[side];
    var teamSide = side === 'home' ? 'h' : 'a';
    if (!t) return emptyBlock('Line-up unavailable', 'The starting eleven has not been published yet.');
    var rows = (t.starters || []).map(function (p) {
      return '<li><span class="ms-shirt">' + esc(p.number || '') + '</span>' + playerLink(p, side, 'starter') + (p.captain ? '<span class="ms-cap">C</span>' : '') + rating(p.rating) + '</li>';
    }).join('');
    var subs = (t.subs || []).map(function (p) {
      return '<li><span class="ms-shirt">' + esc(p.number || '') + '</span>' + playerLink(p, side, 'sub') + rating(p.rating) + '</li>';
    }).join('');
    return '<div class="ms-lineup"><div class="ms-lineup-head"><span>' + crest(m, teamSide, 34) + '<b>' + esc(side === 'home' ? teamName(m, 'h') : teamName(m, 'a')) + '</b></span>' +
      '<small>' + (t.formation ? esc(t.formation) : 'XI') + (t.coach ? ' · ' + esc(t.coach.name) : '') + '</small></div>' +
      pitch(m, side, t) +
      '<div class="ms-xi-label">Starting XI · list</div><ol class="ms-xi">' + (rows || '<li class="dim">Not published</li>') + '</ol>' +
      (subs ? '<div class="ms-xi-label">Substitutes</div><ol class="ms-subs">' + subs + '</ol>' : '') + '</div>';
  }
  function lineups(m, d) {
    if (!d || !d.lineup) return emptyBlock('Line-ups unavailable', 'The teamsheet is not available for this match.');
    return '<div class="ms-lineup-grid">' + lineupSide(m, d, 'home') + lineupSide(m, d, 'away') + '</div>';
  }

  function h2h(m, d) {
    var out = [];
    var summary = d && d.h2h && d.h2h.summary ? d.h2h.summary : null;
    var hist = d && d.h2h && d.h2h.matches && d.h2h.matches.length ? d.h2h.matches : localH2H(m);
    if (summary && summary.length === 3) {
      out.push('<div class="ms-h2h-summary"><div><b>' + summary[0] + '</b><span>' + esc(teamShort(m, 'h')) + ' wins</span></div><div><b>' + summary[1] + '</b><span>Draws</span></div><div><b>' + summary[2] + '</b><span>' + esc(teamShort(m, 'a')) + ' wins</span></div></div>');
    }
    if (!hist.length) return out.join('') + emptyBlock('No previous meetings', 'These teams have no completed head-to-head in the index.');
    out.push('<div class="ms-section"><div class="ms-section-head"><h3>Previous meetings</h3><span class="ms-note">Last ' + hist.length + '</span></div><div class="ms-h2h-list">');
    hist.forEach(function (x) {
      out.push('<div class="ms-h2h-row"><span>' + esc(x.date ? U.date(String(x.date).slice(0, 10)) : '') + '</span><b>' + esc(x.home) + ' <em>' + esc(x.score) + '</em> ' + esc(x.away) + '</b><small>' + esc(x.league || '') + '</small></div>');
    });
    out.push('</div></div>');
    return out.join('');
  }

  function pcardStat(label, value) {
    return '<div class="ms-pcard-stat"><b>' + esc(value == null || value === '' ? '—' : value) + '</b><span>' + esc(label) + '</span></div>';
  }
  function pcardNum(v, suffix) {
    var n = num(v);
    if (n == null) return '—';
    return (Math.round(n * 10) / 10).toFixed(1) + (suffix || '');
  }
  KM.player = function (p, ctx) {
    if (!p) return;
    var old = document.getElementById('msPlayerVeil');
    if (old) old.parentNode.removeChild(old);
    var local = KD.playerById[p.id];
    var side = ctx && ctx.side === 'away' ? 'a' : 'h';
    var team = teamName(ctx.match, side), opp = teamName(ctx.match, side === 'a' ? 'h' : 'a');
    var teamId = side === 'a' ? ctx.match.a.id : ctx.match.h.id;
    var lg = leagueOf(ctx.match.l);
    var role = ctx.role === 'sub' ? 'Substitute' : 'Starter';
    var d = ctx.detail || {};
    var live = d.status ? (d.status.state === 'live' ? 'LIVE ' + (d.status.minute || '') : d.status.state === 'ft' ? 'FULL TIME' : 'SCHEDULED') : statusLabel(ctx.match);
    var score = d.home ? (d.home.score == null ? '–' : d.home.score) + ' – ' + (d.away.score == null ? '–' : d.away.score) : '';
    var tags = [];
    if (p.number) tags.push('#' + p.number);
    if (local && local.pos) tags.push(local.pos);
    else if (p.pos) tags.push(p.pos);
    if (local && local.age) tags.push(local.age + ' yrs');
    if (local && local.h) tags.push(local.h + ' cm');
    if (local && local.foot) tags.push(local.foot + ' foot');
    if (local && local.natName) tags.push(local.natName);
    if (p.captain) tags.push('Captain');
    var tagHtml = tags.map(function (x) { return '<span>' + esc(x) + '</span>'; }).join('');
    var stats = '', note = '';
    if (local) {
      var st = local.st || {};
      stats = '<div class="ms-pcard-label">Season profile</div><div class="ms-pcard-stats">' +
        pcardStat('Apps', local.ap) + pcardStat('Goals', local.gl) + pcardStat('Assists', local.as) +
        pcardStat('Minutes', local.min) + pcardStat('Avg rating', local.rating != null ? pcardNum(local.rating) : '—') +
        pcardStat('Value', local.val != null ? '€' + pcardNum(local.val) + 'm' : '—') +
        '</div><div class="ms-pcard-stats is-metrics">' +
        pcardStat('xG / 90', pcardNum(st.xg90)) + pcardStat('xA / 90', pcardNum(st.xa90)) +
        pcardStat('Pass %', pcardNum(st.passPct, '%')) + pcardStat('Duels %', pcardNum(st.duel, '%')) +
        pcardStat('Key passes', st.chances == null ? '—' : st.chances) + pcardStat('Contract', local.contract ? String(local.contract).slice(0, 4) : '—') +
        '</div>';
      if (local.inj && !/^(none|fit)$/i.test(local.inj)) note = '<div class="ms-pcard-note">Status: ' + esc(local.inj) + '</div>';
    } else {
      note = '<div class="ms-pcard-note">This player is not yet in the full Kestrel player index. The card below is built from the official match sheet and his live competition record.</div>';
    }
    var ratingHtml = p.rating != null && p.rating !== '' ? '<div class="ms-pcard-rating">' + rating(p.rating) + '<small>MATCH RATING</small></div>' : '';
    var html = '<div class="ms-player-veil" id="msPlayerVeil"><div class="ms-pcard" role="dialog" aria-modal="true" aria-label="' + esc(p.name) + ' profile">' +
      '<button type="button" class="ms-pcard-x" aria-label="Close player profile">' + U.icon('x', 16) + '</button>' +
      '<div class="ms-pcard-head"><div class="ms-pcard-face">' + playerPhoto(p).replace('loading="lazy"', 'loading="eager"') + '</div><div class="ms-pcard-id">' +
      '<div class="eyebrow no-rule">Player profile</div><h3>' + esc(p.name) + '</h3><div class="ms-pcard-tags">' + tagHtml + '</div></div></div>' +
      '<div class="ms-pcard-match"><div><div class="ms-pcard-label">This match</div><b>' + esc(team) + ' <em>vs</em> ' + esc(opp) + '</b>' +
      '<small>' + esc(lg ? lg.name : 'Competition') + ' · ' + esc(role) + ' · ' + esc(live) + (score ? ' · ' + esc(score) : '') + '</small></div>' + ratingHtml + '</div>' +
      stats + note +
      '<div class="ms-pcard-actions">' +
      (local ? '<a class="btn btn-brand" data-ms-pgo href="#/player/' + esc(p.id) + '">Full profile</a>' : '') +
      '<a class="btn" data-ms-pgo href="#/team/' + esc(teamId) + '">Club</a>' +
      '<button type="button" class="btn" data-ms-pclose>Close</button></div></div></div>';
    document.body.insertAdjacentHTML('beforeend', html);
    var veil = document.getElementById('msPlayerVeil');
    if (!veil) return;
    function close() {
      if (veil && veil.parentNode) veil.parentNode.removeChild(veil);
      document.removeEventListener('keydown', onKey);
    }
    function onKey(e) { if (e.key === 'Escape') close(); }
    veil.addEventListener('click', function (e) {
      if (e.target === veil || e.target.closest('.ms-pcard-x') || e.target.closest('[data-ms-pclose]')) { close(); return; }
      var go = e.target.closest('[data-ms-pgo]');
      if (go) {
        e.preventDefault();
        var href = go.getAttribute('href');
        close();
        if (U.closeModal) U.closeModal();
        location.hash = href;
      }
    });
    document.addEventListener('keydown', onKey);
    var x = veil.querySelector('.ms-pcard-x');
    if (x) x.focus();
  };

  KM.open = function (m) {
    if (!m) return;
    var lg = leagueOf(m.l);
    var detail = null, tab = 'summary', loading = true, failed = false, timer = null, tries = 0;

    function paintHero() {
      var hs = document.getElementById('msHomeScore'), as = document.getElementById('msAwayScore');
      var st = document.getElementById('msStatus'), meta = document.getElementById('msMeta');
      var src = detail || m;
      var hScore = detail ? (detail.home.score == null ? '–' : detail.home.score) : (m.h.score == null ? '–' : m.h.score);
      var aScore = detail ? (detail.away.score == null ? '–' : detail.away.score) : (m.a.score == null ? '–' : m.a.score);
      if (hs) hs.textContent = hScore;
      if (as) as.textContent = aScore;
      if (st) {
        var label = detail ? (detail.status.state === 'live' ? (String(detail.status.minute || '').toUpperCase() === 'HT' ? 'HALF TIME' : 'LIVE ' + detail.status.minute) : detail.status.state === 'ft' ? 'FULL TIME' : 'SCHEDULED') : statusLabel(m);
        st.innerHTML = '<i></i>' + esc(label);
        st.className = 'ms-state' + ((detail ? detail.status.state : m.state) === 'live' ? ' is-live' : '');
      }
      if (meta) meta.innerHTML = metaChips(m, detail);
    }
    function paint() {
      var panel = document.getElementById('msPanel');
      if (!panel) return;
      var body;
      if (loading) body = skeleton();
      else if (tab === 'summary') body = summary(m, detail);
      else if (tab === 'stats') body = stats(detail);
      else if (tab === 'lineups') body = lineups(m, detail);
      else body = h2h(m, detail);
      if (failed) body = '<div class="ms-warn">' + U.icon('info', 14) + ' Detailed match data is temporarily unavailable — retrying automatically. The live score stays available.</div>' + body;
      panel.innerHTML = body;
      var btns = document.querySelectorAll('.ms-tab');
      for (var i = 0; i < btns.length; i++) btns[i].classList.toggle('is-active', btns[i].getAttribute('data-mtab') === tab);
      if (tab === 'lineups' && detail) {
        [].forEach.call(panel.querySelectorAll('[data-ms-player]'), function (b) {
          b.addEventListener('click', function (e) {
            e.preventDefault(); e.stopPropagation();
            var id = Number(b.getAttribute('data-ms-player'));
            var side = b.getAttribute('data-ms-side');
            var role = b.getAttribute('data-ms-role');
            var t = detail.lineup && detail.lineup[side];
            if (!t) return;
            var list = (role === 'sub' ? t.subs : t.starters) || [];
            var pick = list.filter(function (x) { return Number(x.id) === id; })[0];
            if (pick) KM.player(pick, { match: m, detail: detail, side: side, role: role });
          });
        });
      }
    }
    function schedule() {
      if (timer || !detail || detail.status.state !== 'live') return;
      timer = setInterval(function () {
        if (!document.querySelector('.ms-hero')) { clearInterval(timer); timer = null; return; }
        if (!loading) load(true);
      }, 30000);
    }
    function load(silent) {
      if (!silent) { loading = true; paint(); }
      var url = '/api/match?id=' + encodeURIComponent(m.id) + '&src=' + encodeURIComponent(m.src || '') + '&league=' + encodeURIComponent(m.l || '');
      fetch(url, { headers: { 'Accept': 'application/json' } }).then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      }).then(function (d) {
        if (!d || !d.ok) throw new Error('Invalid payload');
        detail = d;
        loading = false; failed = false; tries = 0;
        paintHero(); paint(); schedule();
      }).catch(function () {
        loading = false; failed = true;
        paintHero(); paint();
        if (tries < 2) {
          tries++;
          setTimeout(function () { if (document.querySelector('.ms-hero')) load(true); }, 1800);
        }
      });
    }

    var shell = '<div class="ms-shell">' + hero(m, lg) + '<div class="ms-body">' + tabs(tab) + '<div class="ms-panel" id="msPanel">' + skeleton() + '</div></div></div>';
    U.modal(shell, { wide: true });
    U.$$('#modal-root [data-close]').forEach(function (b) { b.addEventListener('click', function () { if (timer) clearInterval(timer); U.closeModal(); }); });
    var tabRoot = document.querySelector('.ms-tabs');
    if (tabRoot) tabRoot.addEventListener('click', function (e) {
      var b = e.target.closest('[data-mtab]');
      if (!b) return;
      tab = b.getAttribute('data-mtab');
      paint();
    });
    load();
  };
})(window);
