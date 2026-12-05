/* ==========================================================================
   KESTREL — Predictions, trends, shortlists, reports, builder, copilot
   ========================================================================== */
(function (global) {
  'use strict';
  var U = global.KIT, KD = global.KD, UI = global.KUI;
  var KV = global.KV = global.KV || {};

  function crumb(items) {
    return '<div class="crumb">' + items.map(function (it, i) {
      return (i ? '<span style="opacity:.5">/</span>' : '') + (it.href ? '<a href="' + it.href + '">' + it.label + '</a>' : '<span>' + it.label + '</span>');
    }).join('') + '</div>';
  }
  function pct(v) { return Math.round(v * 100); }
  function avg(a) { return a.reduce(function (x, y) { return x + y; }, 0) / (a.length || 1); }

  /* ============================ predictions ============================ */
  KV.predictions = function (ctx) {
    var KPRED = global.KPRED;
    var view = ctx.q.get('view') || (ctx.q.get('league') ? 'matches' : 'players');
    if (view !== 'matches' && KPRED) return KPRED.page(ctx, view);
    var league = Number(ctx.q.get('league') || 0);
    var rows = KD.upcoming.filter(function (f) { return !league || f.l === league; })
      .map(function (f) { return { f: f, p: KD.predict(f.h, f.a, f.l) }; })
      .filter(function (x) { return x.p; });
    var top = rows.slice().sort(function (a, b) { return b.p.conf - a.p.conf; }).slice(0, 3);
    var homePct = rows.length ? avg(rows.map(function (x) { return x.p.p1; })) : 0;
    var bttsPct = rows.length ? avg(rows.map(function (x) { return x.p.btts; })) : 0;
    var overPct = rows.length ? avg(rows.map(function (x) { return x.p.over25; })) : 0;
    var days = {};
    rows.slice(0, 36).forEach(function (x) { (days[x.f.d] = days[x.f.d] || []).push(x); });
    var dkeys = Object.keys(days).sort();

    var html = '<div class="page-head"><div class="shell">' +
      crumb([{ label: 'Kestrel', href: '#/' }, { label: 'Predictions' }]) +
      '<div class="head-row"><div><h1>The model board.</h1><p class="sub">Independent Poisson goals, calibrated per competition. Probabilities are not certainties — they are a disciplined starting point.</p></div>' +
      '<div class="head-actions"><select class="select" id="pLeague" style="min-width:230px"><option value="0">All competitions</option>' +
      KD.leagues.map(function (l) { return '<option value="' + l.id + '"' + (l.id === league ? ' selected' : '') + '>' + U.esc(l.name) + '</option>'; }).join('') + '</select></div></div>' + (KPRED ? KPRED.tabs('matches', league) : '') + '</div></div>' +
      '<div class="shell" style="padding-top:24px">' +
      '<div class="kpi-grid" data-reveal>' +
      UI.kpi('Fixtures modelled', U.num(rows.length), 'Upcoming matches in scope') +
      UI.kpi('Home win probability', pct(homePct) + '%', 'Average across the board') +
      UI.kpi('Both teams to score', pct(bttsPct) + '%', 'Model average') +
      UI.kpi('Over 2.5 goals', pct(overPct) + '%', 'Model average') +
      '</div>' +
      '<div class="section" style="padding-top:34px"><div class="section-head"><div><div class="eyebrow">Model picks</div><h2>Highest conviction</h2></div><span class="badge">' + (league ? U.esc(KD.league(league).short) : 'All leagues') + '</span></div>' +
      '<div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(300px,1fr))">' + top.map(function (x, i) { return UI.matchCard(x.f, { pred: x.p, i: i }); }).join('') + '</div></div>' +
      '<div class="section" style="padding-top:38px"><div class="section-head"><div><div class="eyebrow">Matchday board</div><h2>Every fixture, priced</h2></div></div>' +
      (dkeys.length ? dkeys.map(function (d) {
        return '<div class="fx-day" data-reveal><div class="fx-day-head"><span>' + U.date(d, { long: true }) + '</span><i></i><span class="badge">' + days[d].length + ' matches</span></div>' +
          '<div class="grid g3">' + days[d].map(function (x) {
            var h = KD.team(x.f.h), a = KD.team(x.f.a);
            var bestScore = x.p.scores[0];
            return '<div class="card pred-card" data-reveal>' +
              '<div class="match-top"><span>' + U.esc(KD.league(x.f.l).short) + '</span><span>' + U.date(x.f.d) + '</span></div>' +
              '<div class="pred-teams"><a href="#/team/' + h.id + '">' + UI.teamBadge(h.id, 30) + '<span>' + U.esc(h.name) + '</span></a>' +
              '<a href="#/team/' + a.id + '">' + UI.teamBadge(a.id, 30) + '<span>' + U.esc(a.name) + '</span></a></div>' +
              '<div class="pred-grid"><div><span>1</span><b>' + pct(x.p.p1) + '%</b></div><div><span>X</span><b>' + pct(x.p.px) + '%</b></div><div><span>2</span><b>' + pct(x.p.p2) + '%</b></div></div>' +
              '<div class="prob-bar"><i class="h" style="width:' + pct(x.p.p1) + '%"></i><i class="d" style="width:' + pct(x.p.px) + '%"></i><i class="a" style="width:' + pct(x.p.p2) + '%"></i></div>' +
              '<div class="pred-meta"><span>xG ' + x.p.xgH.toFixed(2) + ' – ' + x.p.xgA.toFixed(2) + '</span><span>BTTS ' + pct(x.p.btts) + '%</span><span>O2.5 ' + pct(x.p.over25) + '%</span></div>' +
              '<div class="pred-score">Most likely score <b>' + bestScore.s + '</b> <span>' + pct(bestScore.p) + '%</span></div>' +
              '</div>';
          }).join('') + '</div></div>';
      }).join('') : UI.empty('No fixtures in scope', 'Pick another competition.')) +
      '</div></div>';

    return {
      title: 'Match predictions', html: html,
      mount: function (root) {
        var sel = U.$('#pLeague', root);
        sel.addEventListener('change', function () {
          location.hash = '#/predictions?view=matches' + (sel.value !== '0' ? '&league=' + sel.value : '');
        });
      }
    };
  };

  /* ============================ trends ============================ */
  KV.trends = function (ctx) {
    var league = Number(ctx.q.get('league') || 0);
    var teams = KD.teams.filter(function (t) { return !league || t.l === league; });
    var rows = teams.map(function (t) {
      var s = KD.teamStats(t.id);
      return { t: t, s: s, form: KD.formByTeam[t.id] || '' };
    }).filter(function (r) { return r.s.pl >= 4; });

    var bttsTop = rows.slice().sort(function (a, b) { return b.s.bttsPct - a.s.bttsPct; }).slice(0, 8);
    var csTop = rows.slice().sort(function (a, b) { return b.s.csPct - a.s.csPct; }).slice(0, 8);
    var goalsTop = rows.slice().sort(function (a, b) { return b.s.avgGf - a.s.avgGf; }).slice(0, 8);

    function barList(list, valFn, fmt, color) {
      var max = Math.max.apply(null, list.map(valFn).concat([1]));
      return list.map(function (r) {
        var v = valFn(r);
        return '<div class="trend-row"><a class="trend-team" href="#/team/' + r.t.id + '">' + UI.teamBadge(r.t.id, 22) + U.esc(r.t.short) + '</a>' +
          '<div class="mini-bar"><i style="width:' + (v / max * 100) + '%;background:' + (color || 'var(--brand)') + '"></i></div>' +
          '<span class="mono" style="font-size:11px;text-align:right">' + fmt(v) + '</span></div>';
      }).join('');
    }

    var table = '<div class="card" data-reveal><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Club</th><th class="c">P</th><th class="c">GF</th><th class="c">GA</th><th class="c">Avg GF</th><th class="c">BTTS</th><th class="c">O2.5</th><th class="c">CS</th><th class="c">Form</th></tr></thead><tbody>' +
      rows.slice().sort(function (a, b) { return b.s.avgGf - a.s.avgGf; }).map(function (r) {
        return '<tr><td><a class="team-cell" href="#/team/' + r.t.id + '">' + UI.teamBadge(r.t.id, 18) + U.esc(r.t.short) + '</a></td>' +
          '<td class="c num">' + r.s.pl + '</td><td class="c num">' + r.s.gf + '</td><td class="c num">' + r.s.ga + '</td>' +
          '<td class="c num">' + r.s.avgGf.toFixed(2) + '</td><td class="c num">' + Math.round(r.s.bttsPct) + '%</td>' +
          '<td class="c num">' + Math.round(r.s.over25Pct) + '%</td><td class="c num">' + Math.round(r.s.csPct) + '%</td>' +
          '<td class="c"><span style="display:inline-flex;gap:3px">' + UI.formPills(r.form) + '</span></td></tr>';
      }).join('') + '</tbody></table></div></div>';

    var html = '<div class="page-head"><div class="shell">' +
      crumb([{ label: 'Kestrel', href: '#/' }, { label: 'Match trends' }]) +
      '<div class="head-row"><div><h1>Read the season<br>as a pattern.</h1><p class="sub">Goals, clean sheets and both-teams-to-score rates, computed from real results rather than punditry.</p></div>' +
      '<div class="head-actions"><select class="select" id="tLeague" style="min-width:230px"><option value="0">All competitions</option>' +
      KD.leagues.map(function (l) { return '<option value="' + l.id + '"' + (l.id === league ? ' selected' : '') + '>' + U.esc(l.name) + '</option>'; }).join('') + '</select></div></div></div></div>' +
      '<div class="shell" style="padding-top:24px"><div class="grid g3">' +
      '<div class="card card-pad" data-reveal><div class="eyebrow" style="margin-bottom:14px">Both teams to score</div>' + barList(bttsTop, function (r) { return r.s.bttsPct; }, function (v) { return Math.round(v) + '%'; }) + '</div>' +
      '<div class="card card-pad" data-reveal style="--i:1"><div class="eyebrow" style="margin-bottom:14px">Clean sheet rate</div>' + barList(csTop, function (r) { return r.s.csPct; }, function (v) { return Math.round(v) + '%'; }, 'var(--sky)') + '</div>' +
      '<div class="card card-pad" data-reveal style="--i:2"><div class="eyebrow" style="margin-bottom:14px">Goals scored / match</div>' + barList(goalsTop, function (r) { return r.s.avgGf; }, function (v) { return v.toFixed(2); }, 'var(--coral)') + '</div>' +
      '</div><div class="section" style="padding-top:38px"><div class="section-head"><div><div class="eyebrow">Full table</div><h2>Every club, every rate</h2></div></div>' + table + '</div></div>';

    return {
      title: 'Match trends', html: html,
      mount: function (root) {
        U.$('#tLeague', root).addEventListener('change', function (e) {
          location.hash = '/trends' + (e.target.value !== '0' ? '?league=' + e.target.value : '');
        });
      }
    };
  };

  /* ============================ shortlists ============================ */
  KV.shortlist = function (ctx) {
    var lists = UI.lists();
    var activeId = ctx.q.get('list') || lists[0].id;
    var active = lists.find(function (l) { return l.id === activeId; }) || lists[0];

    var html = '<div class="page-head"><div class="shell">' +
      crumb([{ label: 'Kestrel', href: '#/' }, { label: 'Shortlists' }]) +
      '<div class="head-row"><div><h1>Your working set.</h1><p class="sub">Saved locally, ready for the report or the builder. Create separate lists for positions, windows or clients.</p></div>' +
      '<div class="head-actions"><button class="btn" id="newList">' + U.icon('plus', 15) + ' New list</button><a class="btn btn-brand" href="#/players">' + U.icon('search', 15) + ' Find players</a></div></div></div></div>' +
      '<div class="shell" style="padding-top:24px">' +
      '<div class="grid g4" style="margin-bottom:24px">' + lists.map(function (l) {
        var faces = l.players.slice(0, 4).map(function (id) {
          var p = KD.playerById[id];
          return p ? '<img src="' + KD.photo(p) + '" alt="" onerror="this.src=\'' + U.avatar(p.n, p.t) + '\'">' : '';
        }).join('');
        return '<a class="card wl-card" href="#/shortlist?list=' + l.id + '" style="' + (l.id === active.id ? 'border-color:var(--brand-line)' : '') + '">' +
          '<div class="top"><span class="nm">' + U.esc(l.name) + '</span><span class="cnt">' + l.players.length + '</span></div>' +
          '<div class="wl-faces">' + (faces || '<span class="wl-empty">Empty list</span>') + '</div>' +
          '<div class="wl-empty" style="margin-top:12px">' + (l.id === active.id ? 'Active list' : 'Open list') + '</div></a>';
      }).join('') + '</div>' +
      '<div class="card" data-reveal><div class="card-head"><div><div class="eyebrow">' + U.esc(active.name) + '</div><h3 style="margin-top:5px">' + active.players.length + (active.players.length === 1 ? ' player' : ' players') + '</h3></div>' +
      '<div style="display:flex;gap:8px"><button class="btn btn-sm" id="listCsv">' + U.icon('download', 14) + ' Export</button>' +
      '<button class="btn btn-sm" id="listAdd">' + U.icon('plus', 14) + ' Add</button>' +
      (lists.length > 1 ? '<button class="btn btn-sm" id="listDel">Delete</button>' : '') + '</div></div>' +
      '<div style="padding:14px" id="listBody">' +
      (active.players.length ? '<div class="grid g4">' + active.players.map(function (id, i) {
        var p = KD.playerById[id];
        return p ? UI.pcard(p, { i: i % 4 }) : '';
      }).join('') + '</div>' : UI.empty('This list is empty', 'Add players from the database, a profile or the side-by-side view.')) +
      '</div></div></div>';

    return {
      title: 'Shortlists', html: html,
      mount: function (root) {
        U.$('#newList').addEventListener('click', function () {
          U.modal('<div class="modal-head"><div><div class="eyebrow">Shortlists</div><h3 style="margin-top:6px">Create a list</h3></div><button class="icon-btn" data-close>' + U.icon('close', 18) + '</button></div>' +
            '<div class="modal-body"><div class="field"><label>Name</label><input class="input" id="newListName" placeholder="e.g. Left-footed centre-backs" autofocus></div>' +
            '<div style="display:flex;justify-content:flex-end;gap:8px;margin-top:18px"><button class="btn" data-close>Cancel</button><button class="btn btn-brand" id="newListGo">Create list</button></div></div>');
          U.$$('#modal-root [data-close]').forEach(function (b) { b.addEventListener('click', U.closeModal); });
          function create() {
            var name = U.$('#newListName').value.trim() || 'Untitled list';
            var l = UI.lists();
            var id = 'l' + Date.now();
            l.push({ id: id, name: name, players: [] });
            UI.saveLists(l);
            U.closeModal();
            location.hash = '/shortlist?list=' + id;
          }
          U.$('#newListGo').addEventListener('click', create);
          U.$('#newListName').addEventListener('keydown', function (e) { if (e.key === 'Enter') create(); });
        });

        var add = U.$('#listAdd');
        if (add) add.addEventListener('click', function () {
          U.modal('<div class="modal-head"><div><div class="eyebrow">Add to ' + U.esc(active.name) + '</div><h3 style="margin-top:6px">Search players</h3></div><button class="icon-btn" data-close>' + U.icon('close', 18) + '</button></div>' +
            '<div class="modal-body"><input class="input" id="addSearch" placeholder="Player name…" autofocus><div id="addResults" style="margin-top:10px"></div></div>');
          U.$$('#modal-root [data-close]').forEach(function (b) { b.addEventListener('click', U.closeModal); });
          var inp = U.$('#addSearch');
          inp.addEventListener('input', U.debounce(function () {
            var found = KD.search(inp.value, 8);
            U.$('#addResults').innerHTML = found.map(function (p) {
              return '<button class="search-row" data-addp="' + p.id + '">' + UI.photo(p, 'face') +
                '<div><div class="t">' + U.esc(p.n) + '</div><div class="s">' + U.esc(KD.team(p.t).short) + ' · ' + p.pos + '</div></div>' +
                '<span style="margin-left:auto;color:var(--brand)">' + (active.players.indexOf(p.id) > -1 ? 'Added' : '+') + '</span></button>';
            }).join('');
          }, 140));
          U.$('#addResults').addEventListener('click', function (e) {
            var b = e.target.closest('[data-addp]');
            if (!b) return;
            var l = UI.lists();
            var list = l.find(function (x) { return x.id === active.id; });
            var id = Number(b.getAttribute('data-addp'));
            if (list.players.indexOf(id) === -1) list.players.unshift(id);
            UI.saveLists(l);
            U.closeModal();
            U.toast('Added to ' + active.name);
            location.hash = '/shortlist?list=' + active.id;
          });
        });

        var csv = U.$('#listCsv');
        if (csv) csv.addEventListener('click', function () {
          var rows = [['Player', 'Club', 'Position', 'Age', 'Kestrel', 'Goals', 'Assists', 'Value (€m)']];
          active.players.forEach(function (id) {
            var p = KD.playerById[id];
            if (p) rows.push([p.n, KD.team(p.t).name, p.pos, p.age, p.ks, p.gl, p.as, p.val]);
          });
          U.csv('kestrel-' + active.name.toLowerCase().replace(/\s+/g, '-') + '.csv', rows);
        });

        var del = U.$('#listDel');
        if (del) del.addEventListener('click', function () {
          var l = UI.lists().filter(function (x) { return x.id !== active.id; });
          UI.saveLists(l);
          location.hash = '/shortlist?list=' + l[0].id;
        });
      }
    };
  };

  /* ============================ reports ============================ */
  function reportContent(p) {
    var team = KD.team(p.t), lg = KD.league(p.l), c = p.pct || {};
    var groups = [
      ['Finishing', avg([c.go, c.xg, c.sh])],
      ['Creation', avg([c.as, c.xa, c.pa])],
      ['Progression', avg([c.pr, c.dr, c.pp])],
      ['Defending', avg([c.tk, c.it, c.cl])],
      ['Physical', avg([c.du, c.ae])],
      ['Availability', U.clamp(p.min / 2600 * 100, 0, 100)],
      ['Ceiling', p.pot]
    ];
    var metrics = [
      ['Goals / 90', c.go], ['Assists / 90', c.as], ['xG / 90', c.xg], ['xA / 90', c.xa],
      ['Shots / 90', c.sh], ['Pass volume', c.pa], ['Pass accuracy', c.pp], ['Dribbles', c.dr],
      ['Tackles', c.tk], ['Interceptions', c.it], ['Aerials', c.ae], ['Duels', c.du],
      ['Progression', c.pr], ['Defensive actions', c.da]
    ].sort(function (a, b) { return b[1] - a[1]; });
    var strengths = metrics.slice(0, 3);
    var risks = metrics.slice(-3).reverse();
    var ageTxt = p.age <= 21 ? 'a development profile with sell-on upside' : p.age <= 26 ? 'entering the performance plateau' : 'an experienced, short-window signing';
    var article = /^[aeiou]/i.test(p.arch) ? 'an ' : 'a ';
    var verdict = p.n + ' profiles as ' + article + p.arch.toLowerCase() + ' at ' + team.name + '. The model places the player in the ' +
      p.ks + 'th percentile band of the Kestrel index (' + (p.ks >= 75 ? 'elite' : p.ks >= 62 ? 'strong starter' : p.ks >= 50 ? 'rotation level' : 'development level') + '), with ' +
      (p.surplus > 0 ? 'a positive surplus of €' + p.surplus.toFixed(1) + 'm against market value' : p.surplus < -0.5 ? 'a €' + Math.abs(p.surplus).toFixed(1) + 'm premium over model value' : 'market value broadly in line with output') + '. At ' + p.age + ', this is ' + ageTxt + '. ' +
      'Priority check: ' + risks[0][0].toLowerCase() + ' and ' + risks[1][0].toLowerCase() + ' are the weakest percentiles in the profile.';
    return { groups: groups, strengths: strengths, risks: risks, verdict: verdict, team: team, lg: lg };
  }

  KV.reports = function (ctx) {
    var id = Number(ctx.args[0] || 0);
    var p = id ? KD.playerById[id] : null;

    if (!p) {
      var recent = U.store.get('recentReports', []).map(function (x) { return KD.playerById[x]; }).filter(Boolean);
      var suggestions = KD.ranked.filter(function (x) { return x.min >= 700; }).slice(0, 6);
      var html = '<div class="page-head"><div class="shell">' + crumb([{ label: 'Kestrel', href: '#/' }, { label: 'Scout reports' }]) +
        '<div class="head-row"><div><h1>Dossiers, not decks.</h1><p class="sub">One page per player: percentile shape, model read, strengths, risks and a verdict. Print it or keep it in the workbench.</p></div></div></div></div>' +
        '<div class="shell" style="padding-top:24px"><div class="card card-pad" data-reveal><div class="eyebrow" style="margin-bottom:12px">Start a report</div>' +
        '<input class="input" id="reportSearch" placeholder="Search a player to generate a dossier…" style="height:52px;font-size:15px">' +
        '<div id="reportResults" style="margin-top:12px"></div></div>' +
        (recent.length ? '<div class="section" style="padding-top:30px"><div class="section-head"><div><div class="eyebrow">Recent</div><h2>Last opened</h2></div></div><div class="grid g4">' + recent.slice(0, 4).map(function (x, i) { return UI.pcard(x, { i: i }); }).join('') + '</div></div>' : '') +
        '<div class="section" style="padding-top:30px"><div class="section-head"><div><div class="eyebrow">Suggested</div><h2>Start from the top of the index</h2></div></div><div class="grid g4">' + suggestions.slice(0, 4).map(function (x, i) { return UI.pcard(x, { i: i }); }).join('') + '</div></div>' +
        '</div>';
      return {
        title: 'Scout reports', html: html,
        mount: function (root) {
          var inp = U.$('#reportSearch', root), out = U.$('#reportResults', root);
          inp.addEventListener('input', U.debounce(function () {
            var found = KD.search(inp.value, 7);
            out.innerHTML = found.map(function (x) {
              return '<button class="search-row" data-rep="' + x.id + '">' + UI.photo(x, 'face') + '<div><div class="t">' + U.esc(x.n) + '</div><div class="s">' + U.esc(KD.team(x.t).short) + ' · ' + x.pos + ' · KS ' + x.ks + '</div></div>' + U.icon('arrow', 15) + '</button>';
            }).join('');
          }, 140));
          out.addEventListener('click', function (e) {
            var b = e.target.closest('[data-rep]');
            if (b) location.hash = '/reports/' + b.getAttribute('data-rep');
          });
          inp.focus();
        }
      };
    }

    var R = reportContent(p);
    var notes = U.store.get('notes:' + p.id, '');
    var recent = U.store.get('recentReports', []).filter(function (x) { return x !== p.id; });
    recent.unshift(p.id);
    U.store.set('recentReports', recent.slice(0, 8));

    var html = '<div class="page-head" style="padding-bottom:0;border:0"><div class="shell">' + crumb([{ label: 'Kestrel', href: '#/' }, { label: 'Scout reports', href: '#/reports' }, { label: p.n }]) + '</div></div>' +
      '<div class="shell" style="padding-top:18px"><div class="report-toolbar">' +
      '<a class="btn btn-sm" href="#/player/' + p.id + '">' + U.icon('arrowUpRight', 14) + ' Full profile</a>' +
      '<div style="display:flex;gap:8px"><button class="btn btn-sm" id="reportCopy">' + U.icon('save', 14) + ' Copy summary</button><button class="btn btn-brand btn-sm" id="reportPrint">' + U.icon('print', 14) + ' Print / PDF</button></div></div>' +
      '<div class="sheet" id="sheet">' +
      '<div style="display:flex;align-items:center;justify-content:space-between;gap:20px;flex-wrap:wrap">' +
      '<div style="display:flex;align-items:center;gap:18px;min-width:0">' +
      '<img src="' + KD.photo(p) + '" alt="' + U.esc(p.n) + '" style="width:104px;height:104px;border-radius:50%;object-fit:cover;object-position:center 18%;background:var(--surface-2);border:1px solid var(--line)" onerror="this.style.display=\'none\'">' +
      '<div><div class="eyebrow no-rule" style="font-size:9px">Kestrel scouting dossier · ' + U.esc(R.lg.season) + '</div>' +
      '<h2 style="margin-top:8px">' + U.esc(p.n) + '</h2>' +
      '<div style="display:flex;align-items:center;gap:10px;margin-top:8px;color:var(--muted);font-size:12px">' + UI.teamBadge(p.t, 20) + U.esc(R.team.name) + ' · ' + p.pos + ' · ' + p.age + ' years · ' + U.esc(p.natName) + '</div></div></div>' +
      '<div style="text-align:right"><div class="mono" style="font-size:8px;letter-spacing:.14em;color:var(--muted)">KESTREL SCORE</div><div style="font-family:var(--font-display);font-size:44px;font-weight:600;line-height:1;letter-spacing:-.05em">' + p.ks + '<span style="font-size:14px;color:var(--muted)">/99</span></div></div></div>' +
      '<div class="meta-grid">' +
      [['Archetype', p.arch], ['Market value', U.money(p.val)], ['Model value', U.money(p.kv)], ['Contract', p.contract || '—'],
       ['Minutes', U.num(p.min)], ['Goals / assists', p.gl + ' / ' + p.as], ['xG + xA / 90', ((p.st.xg90 || 0) + (p.st.xa90 || 0)).toFixed(2)], ['Preferred foot', p.foot || '—']].map(function (m) {
        return '<div><div class="k">' + m[0] + '</div><div class="v">' + U.esc(m[1]) + '</div></div>';
      }).join('') + '</div>' +
      '<h4>Model read</h4><p class="txt">' + U.esc(R.verdict) + '</p>' +
      '<h4>Profile shape</h4>' + R.groups.map(function (g) {
        return '<div class="crit"><span>' + g[0] + '</span><div class="pct-track"><i class="pct-fill" data-w="' + Math.round(g[1]) + '" style="width:0"></i></div><span class="mono" style="text-align:right">' + Math.round(g[1]) + '</span></div>';
      }).join('') +
      '<div style="display:grid;grid-template-columns:1fr 1fr;gap:24px;margin-top:26px">' +
      '<div><h4 style="margin-top:0">Strengths</h4>' + R.strengths.map(function (s) { return '<div class="crit"><span>' + s[0] + '</span><div class="pct-track"><i class="pct-fill" data-w="' + s[1] + '" style="width:0"></i></div><span class="mono" style="text-align:right">' + s[1] + '</span></div>'; }).join('') + '</div>' +
      '<div><h4 style="margin-top:0">Risks / checks</h4>' + R.risks.map(function (s) { return '<div class="crit"><span>' + s[0] + '</span><div class="pct-track"><i class="pct-fill" data-w="' + s[1] + '" style="width:0;background:var(--coral)"></i></div><span class="mono" style="text-align:right">' + s[1] + '</span></div>'; }).join('') + '</div></div>' +
      '<h4>Scout notes</h4><textarea class="input" id="reportNotes" style="height:110px;padding:10px;resize:vertical" placeholder="Live observations, character notes, recruitment context…">' + U.esc(notes) + '</textarea>' +
      '<div style="display:flex;justify-content:space-between;gap:12px;margin-top:22px;padding-top:16px;border-top:1px solid var(--line);font-family:var(--font-mono);font-size:8.5px;letter-spacing:.08em;text-transform:uppercase;color:var(--muted)">' +
      '<span>Kestrel · Football Intelligence</span><span>Generated ' + new Date().toISOString().slice(0, 10) + ' · data season ' + U.esc(R.lg.season) + '</span></div>' +
      '</div></div>';

    return {
      title: 'Scout report · ' + p.n, html: html,
      mount: function (root) {
        global.KM.bars(U.$('#sheet', root));
        var notesEl = U.$('#reportNotes', root);
        notesEl.addEventListener('input', U.debounce(function () { U.store.set('notes:' + p.id, notesEl.value); }, 400));
        U.$('#reportPrint', root).addEventListener('click', function () { U.store.set('notes:' + p.id, notesEl.value); window.print(); });
        U.$('#reportCopy', root).addEventListener('click', function () {
          U.copy(p.n + ' — Kestrel score ' + p.ks + '/99. ' + R.verdict);
          U.toast('Summary copied');
        });
      }
    };
  };

  /* ============================ XI builder ============================ */
  var FORMS = {
    '4-3-3': [['GK', 50, 92], ['LB', 13, 73], ['CB', 37, 78], ['CB', 63, 78], ['RB', 87, 73], ['CM', 27, 53], ['CM', 50, 58], ['CM', 73, 53], ['LW', 15, 26], ['ST', 50, 20], ['RW', 85, 26]],
    '4-2-3-1': [['GK', 50, 92], ['LB', 13, 73], ['CB', 37, 78], ['CB', 63, 78], ['RB', 87, 73], ['CDM', 36, 60], ['CDM', 64, 60], ['LW', 15, 38], ['CAM', 50, 40], ['RW', 85, 38], ['ST', 50, 19]],
    '3-5-2': [['GK', 50, 92], ['CB', 27, 78], ['CB', 50, 80], ['CB', 73, 78], ['LWB', 10, 55], ['CM', 33, 55], ['CM', 50, 60], ['CM', 67, 55], ['RWB', 90, 55], ['ST', 38, 22], ['ST', 62, 22]],
    '4-4-2': [['GK', 50, 92], ['LB', 13, 73], ['CB', 37, 78], ['CB', 63, 78], ['RB', 87, 73], ['LM', 13, 48], ['CM', 37, 52], ['CM', 63, 52], ['RM', 87, 48], ['ST', 38, 22], ['ST', 62, 22]],
    '3-4-3': [['GK', 50, 92], ['CB', 27, 78], ['CB', 50, 80], ['CB', 73, 78], ['LM', 12, 52], ['CM', 38, 55], ['CM', 62, 55], ['RM', 88, 52], ['LW', 22, 25], ['ST', 50, 19], ['RW', 78, 25]],
    '5-3-2': [['GK', 50, 92], ['LWB', 8, 66], ['CB', 30, 78], ['CB', 50, 80], ['CB', 70, 78], ['RWB', 92, 66], ['CM', 30, 52], ['CM', 50, 58], ['CM', 70, 52], ['ST', 38, 22], ['ST', 62, 22]]
  };
  var ROLE_GROUP = { GK: 'GK', LB: 'DEF', CB: 'DEF', RB: 'DEF', LWB: 'DEF', RWB: 'DEF', CDM: 'MID', CM: 'MID', CAM: 'MID', LM: 'MID', RM: 'MID', LW: 'FWD', RW: 'FWD', ST: 'FWD' };
  var ROLE_FIT = {
    GK: ['GK'], LB: ['LB', 'LWB'], RB: ['RB', 'RWB'], CB: ['CB'], LWB: ['LWB', 'LB', 'LM'], RWB: ['RWB', 'RB', 'RM'],
    CDM: ['CDM', 'CM'], CM: ['CM', 'CDM', 'CAM'], CAM: ['CAM', 'CM'], LM: ['LM', 'LW'], RM: ['RM', 'RW'],
    LW: ['LW', 'RW'], RW: ['RW', 'LW'], ST: ['ST']
  };

  KV.builder = function (ctx) {
    var saved = U.store.get('xi', null) || { formation: '4-3-3', slots: {} };
    var state = { formation: FORMS[saved.formation] ? saved.formation : '4-3-3', slots: saved.slots || {} };
    if (!FORMS[state.formation]) state.formation = '4-3-3';

    var html = '<div class="page-head"><div class="shell">' +
      crumb([{ label: 'Kestrel', href: '#/' }, { label: 'XI builder' }]) +
      '<div class="head-row"><div><h1>Build the XI.<br>Then stress-test it.</h1><p class="sub">Pick a shape, fill the slots with real players, and watch the aggregate profile move. Nothing is saved to a server — the XI lives in your browser.</p></div>' +
      '<div class="head-actions"><select class="select" id="formation" style="min-width:150px">' +
      Object.keys(FORMS).map(function (f) { return '<option value="' + f + '"' + (f === state.formation ? ' selected' : '') + '>' + f + '</option>'; }).join('') + '</select>' +
      '<button class="btn" id="autoXi">' + U.icon('spark', 15) + ' Auto-fill</button><button class="btn btn-ghost" id="clearXi">Clear</button></div></div></div></div>' +
      '<div class="shell" style="padding-top:24px"><div class="pitch-wrap">' +
      '<div><div class="pitch" id="pitch">' + '<div class="pitch-line"></div><div class="pitch-box top"></div><div class="pitch-box bot"></div>' +
      '<div id="slots"></div></div>' +
      '<div class="dim" style="font-size:10.5px;margin-top:10px;text-align:center">Click a slot to select a player · roles are suggestions, not handcuffs</div></div>' +
      '<div class="builder-side"><div class="card" data-reveal><div class="card-head"><h3>Squad read</h3><span class="badge" id="xiCount">0/11</span></div><div class="card-pad" id="xiStats"></div></div>' +
      '<div class="card" data-reveal style="margin-top:16px"><div class="card-head"><h3>Balance</h3></div><div class="card-pad" id="xiBalance"></div></div>' +
      '<button class="btn btn-brand btn-block" id="saveXi" style="margin-top:16px">' + U.icon('save', 15) + ' Save XI</button></div>' +
      '</div></div>';

    return {
      title: 'XI builder', html: html,
      mount: function (root) {
        var slotsEl = U.$('#slots', root);

        function playersIn(slotIdx, role) {
          var group = ROLE_GROUP[role] || 'MID';
          var fit = ROLE_FIT[role] || [role];
          return KD.players.filter(function (p) { return p.g === group && p.min >= 300; })
            .map(function (p) {
              var tier = (p.pos === role || p.slot === role) ? 0 : (fit.indexOf(p.pos) >= 0 || fit.indexOf(p.slot) >= 0) ? 1 : 2;
              return { p: p, tier: tier };
            })
            .sort(function (a, b) { return a.tier - b.tier || b.p.ks - a.p.ks; })
            .map(function (x) { return x.p; });
        }

        function draw() {
          var conf = FORMS[state.formation];
          slotsEl.innerHTML = conf.map(function (s, i) {
            var pid = state.slots[i];
            var p = pid ? KD.playerById[pid] : null;
            return '<div class="slot ' + (p ? 'filled' : '') + '" data-slot="' + i + '" style="left:' + s[1] + '%;top:' + s[2] + '%">' +
              '<div class="shirt">' + (p ? '<img src="' + KD.photo(p) + '" alt="" onerror="this.src=\'' + U.avatar(p.n, p.t) + '\'">' : '<span class="plus">+</span>') + '</div>' +
              '<span class="tag">' + s[0] + '</span>' +
              (p ? '<span class="nm">' + U.esc(p.n.split(' ').slice(-1)[0]) + '</span>' : '') +
              '</div>';
          }).join('');

          var picked = conf.map(function (s, i) { return state.slots[i] ? KD.playerById[state.slots[i]] : null; }).filter(Boolean);
          var count = picked.length;
          var avgKs = count ? Math.round(avg(picked.map(function (p) { return p.ks; }))) : 0;
          var value = picked.reduce(function (s, p) { return s + (p.val || 0); }, 0);
          var age = count ? avg(picked.map(function (p) { return p.age; })).toFixed(1) : '—';
          var groups = { GK: 0, DEF: 0, MID: 0, FWD: 0 };
          picked.forEach(function (p) { groups[p.g]++; });

          U.$('#xiCount', root).textContent = count + '/11';
          U.$('#xiStats', root).innerHTML =
            '<div class="xi-stat"><span>Squad average KS</span><b>' + (avgKs || '—') + '</b></div>' +
            '<div class="xi-stat"><span>Aggregate value</span><b>' + U.money(value) + '</b></div>' +
            '<div class="xi-stat"><span>Average age</span><b>' + age + '</b></div>' +
            '<div class="xi-stat"><span>Top pick</span><b>' + (picked[0] ? U.esc(picked.slice().sort(function (a, b) { return b.ks - a.ks; })[0].n.split(' ').slice(-1)[0]) : '—') + '</b></div>' +
            '<div class="xi-stat"><span>Model value</span><b>' + U.money(picked.reduce(function (s, p) { return s + (p.kv || 0); }, 0)) + '</b></div>';
          U.$('#xiBalance', root).innerHTML = ['GK', 'DEF', 'MID', 'FWD'].map(function (g) {
            var n = groups[g];
            return '<div class="xi-stat"><span>' + ({ GK: 'Goalkeepers', DEF: 'Defenders', MID: 'Midfielders', FWD: 'Forwards' })[g] + '</span><b>' + n + '</b></div>';
          }).join('') + '<div class="dim" style="font-size:10.5px;margin-top:10px">' + (count === 11 ? 'Complete XI. Check the balance before you commit.' : 'Fill every slot to complete the XI.') + '</div>';

          U.$$('.slot', slotsEl).forEach(function (el) {
            el.addEventListener('click', function () { picker(Number(el.getAttribute('data-slot')), conf[Number(el.getAttribute('data-slot'))][0]); });
          });
        }

        function picker(slotIdx, role) {
          var group = ROLE_GROUP[role];
          var list = playersIn(slotIdx, role);
          U.modal('<div class="modal-head"><div><div class="eyebrow">' + role + ' · ' + group + '</div><h3 style="margin-top:6px">Choose a player</h3></div><button class="icon-btn" data-close>' + U.icon('close', 18) + '</button></div>' +
            '<div class="modal-body"><input class="input" id="pickSearch" placeholder="Search ' + group.toLowerCase() + 's…" autofocus>' +
            '<div id="pickResults" style="margin-top:10px;max-height:52vh;overflow:auto"></div></div>');
          U.$$('#modal-root [data-close]').forEach(function (b) { b.addEventListener('click', U.closeModal); });
          function render(q) {
            var found = list.filter(function (p) { return !q || p.n.toLowerCase().indexOf(q) > -1; }).slice(0, 24);
            U.$('#pickResults').innerHTML = found.map(function (p) {
              return '<button class="search-row" data-pick="' + p.id + '">' + UI.photo(p, 'face') +
                '<div><div class="t">' + U.esc(p.n) + '</div><div class="s">' + U.esc(KD.team(p.t).short) + ' · ' + p.pos + ' · ' + p.age + 'y · ' + U.num(p.min) + '\'</div></div>' +
                '<span class="ks-pill ' + (p.ks >= 70 ? 'hi' : 'mid') + '" style="margin-left:auto">' + p.ks + '</span></button>';
            }).join('') || '<div class="dim" style="padding:14px;font-size:12px">No players found.</div>';
          }
          render('');
          U.$('#pickSearch').addEventListener('input', function (e) { render(e.target.value.trim().toLowerCase()); });
          U.$('#pickResults').addEventListener('click', function (e) {
            var b = e.target.closest('[data-pick]');
            if (!b) return;
            state.slots[slotIdx] = Number(b.getAttribute('data-pick'));
            U.closeModal(); draw(); U.toast('Slot filled');
          });
        }

        U.$('#formation', root).addEventListener('change', function (e) {
          state.formation = e.target.value;
          state.slots = {};
          draw();
        });
        U.$('#clearXi', root).addEventListener('click', function () { state.slots = {}; draw(); });
        U.$('#saveXi', root).addEventListener('click', function () {
          U.store.set('xi', state);
          U.toast('XI saved locally');
        });
        U.$('#autoXi', root).addEventListener('click', function () {
          var conf = FORMS[state.formation];
          var used = {};
          state.slots = {};
          conf.forEach(function (s, i) {
            var list = playersIn(i, s[0]).filter(function (p) { return !used[p.id]; });
            var best = list[0];
            if (best) { state.slots[i] = best.id; used[best.id] = 1; }
          });
          draw();
          U.toast('Best available XI selected');
        });

        draw();
      }
    };
  };

  /* ============================ copilot ============================ */
  function parseQuery(q) {
    var f = { ageMax: null, pos: null, foot: null, league: null, minMin: 450, sort: 'ks', metric: null, heightMin: null, surplusOnly: false, minContrib: null, text: '' };
    var s = ' ' + q.toLowerCase() + ' ';
    var m;
    if ((m = s.match(/(?:under|younger than|u|max age|age under)[-\s]*(\d{2})/))) f.ageMax = Number(m[1]);
    if ((m = s.match(/(\d+)\s*\+?\s*goal contributions?/))) f.minContrib = Number(m[1]);
    if (/\b(goalkeepers?|keepers?|gk)\b/.test(s)) f.pos = 'GK';
    else if (/\b(centre[- ]backs?|center[- ]backs?|defenders?|full[- ]backs?|wing[- ]backs?|cb|lb|rb)\b/.test(s)) f.pos = 'DEF';
    else if (/\b(midfielders?|playmakers?|pivots?|cm|cdm|cam|number 8|number 10)\b/.test(s)) f.pos = 'MID';
    else if (/\b(strikers?|forwards?|wingers?|attackers?|poachers?|finishers?|st|lw|rw)\b/.test(s)) f.pos = 'FWD';
    if (/\bleft[- ]foot/.test(s)) f.foot = 'Left';
    else if (/\bright[- ]foot/.test(s)) f.foot = 'Right';
    var leagues = KD.leagues;
    for (var i = 0; i < leagues.length; i++) {
      var name = leagues[i].name.toLowerCase().replace(/[^a-z ]/g, '');
      if (s.indexOf(name) > -1 || s.indexOf(leagues[i].short.toLowerCase()) > -1) { f.league = leagues[i].id; break; }
    }
    if (/\btall\b/.test(s)) f.heightMin = 188;
    if (/\b(cheap|undervalued|value|bargain|surplus)\b/.test(s)) { f.surplusOnly = true; f.sort = 'surplus'; }
    if (/\bpotential\b/.test(s)) f.sort = 'pot';
    if (/goal contributions?/.test(s)) f.metric = 'contrib';
    else if (/\b(goals?|scorer|finish)/.test(s)) f.metric = 'g90';
    else if (/\b(assists?|creative|chances)/.test(s)) f.metric = 'a90';
    else if (/\b(xg|expected goals)\b/.test(s)) f.metric = 'xg90';
    else if (/\b(dribbl|carry|1v1)\b/.test(s)) f.metric = 'dr90';
    else if (/\b(tackl|interception|defensive|duel)\b/.test(s)) f.metric = 'tk90';
    else if (/\b(aerial|header|air)\b/.test(s)) f.metric = 'aer90';
    else if (/\b(pass|progressive|build[- ]up)\b/.test(s)) f.metric = 'pass90';
    var stop = /\b(under|younger|than|u\d+|max|age|left|right|footed|foot|tall|cheap|undervalued|value|bargain|surplus|potential|goals?|scorer|finish|assists?|creative|chances|xg|expected|dribbl|carry|tackl|interception|defensive|duel|aerial|header|air|pass|progressive|build|up|with|and|the|who|are|is|in|of|a|an|playing|players?|profile|find|show|me|under|over|top|best|wingers?|strikers?|forwards?|attackers?|midfielders?|playmakers?|defenders?|goalkeepers?|keepers?|poachers?|finishers?|centre|back|backs|full|number|aged|years?|old)\b/g;
    var rest = s.replace(/[^a-z0-9 ]/g, ' ').replace(stop, ' ');
    leagues.forEach(function (lg) {
      rest = rest.split(lg.name.toLowerCase().replace(/[^a-z ]/g, '')).join(' ');
    });
    rest = rest.replace(/\b\d+\b/g, ' ').replace(/\b(contributions?|league|competition|football)\b/g, ' ')
      .replace(/\s+/g, ' ').trim();
    if (rest.length > 3) f.text = rest;
    return f;
  }

  KV.copilot = function (ctx) {
    var q = ctx.q.get('q') || '';
    var filters = q ? parseQuery(q) : null;
    var results = [];
    if (filters) {
      results = KD.players.filter(function (p) {
        if (filters.ageMax && p.age > filters.ageMax) return false;
        if (filters.pos && p.g !== filters.pos) return false;
        if (filters.foot && (p.foot || '').toLowerCase().indexOf(filters.foot.toLowerCase()) === -1) return false;
        if (filters.league && p.l !== filters.league) return false;
        if (filters.heightMin && (p.h || 0) < filters.heightMin) return false;
        if (p.min < filters.minMin) return false;
        if (filters.minContrib && ((p.gl || 0) + (p.as || 0)) < filters.minContrib) return false;
        if (filters.surplusOnly && !(p.surplus > 0)) return false;
        if (filters.text && (p.n + ' ' + KD.team(p.t).name + ' ' + p.natName).toLowerCase().indexOf(filters.text) === -1) return false;
        return true;
      });
      var metricKey = filters.metric;
      results.sort(function (a, b) {
        if (metricKey === 'contrib') return ((b.gl || 0) + (b.as || 0)) - ((a.gl || 0) + (a.as || 0));
        if (metricKey) return (b.st[metricKey] || 0) - (a.st[metricKey] || 0);
        if (filters.sort === 'surplus') return (b.surplus || 0) - (a.surplus || 0);
        if (filters.sort === 'pot') return b.pot - a.pot;
        return b.ks - a.ks;
      });
    }

    var dbHref = '#/players?sort=ks';
    if (filters) {
      if (results.length) dbHref += '&ids=' + results.slice(0, 24).map(function (p) { return p.id; }).join(',');
      if (filters.pos) dbHref += '&pos=' + filters.pos;
      if (filters.league) dbHref += '&league=' + filters.league;
      if (filters.ageMax) dbHref += '&ageMax=' + filters.ageMax;
      dbHref += '&minMin=' + filters.minMin;
    }
    var chips = [];
    if (filters) {
      if (filters.pos) chips.push(['Role', filters.pos]);
      if (filters.ageMax) chips.push(['Age', '≤ ' + filters.ageMax]);
      if (filters.foot) chips.push(['Foot', filters.foot]);
      if (filters.league) chips.push(['League', KD.league(filters.league).short]);
      if (filters.heightMin) chips.push(['Height', '≥ ' + filters.heightMin + 'cm']);
      if (filters.surplusOnly) chips.push(['Signal', 'Value surplus']);
      if (filters.minContrib) chips.push(['G+A', '≥ ' + filters.minContrib]);
      if (filters.text) chips.push(['Name', filters.text]);
      if (filters.metric) chips.push(['Sorted by', filters.metric === 'contrib' ? 'goal contributions' : filters.metric]);
      chips.push(['Minutes', filters.minMin + '+']);
    }

    var html = '<div class="page-head"><div class="shell">' +
      crumb([{ label: 'Kestrel', href: '#/' }, { label: 'Scout copilot' }]) +
      '<div class="head-row"><div><h1>Say it in English.<br>Get a shortlist.</h1><p class="sub">The copilot translates a sentence into filters over the full database, then ranks the result. It is a deterministic parser — no black box, no generated facts.</p></div>' +
      '<span class="chip chip-brand"><span class="dot"></span>' + U.num(KD.players.length) + ' players in scope</span></div></div></div>' +
      '<div class="shell" style="padding-top:26px;max-width:1000px">' +
      '<form class="copilot-box" id="copilotForm"><span style="color:var(--brand);padding-left:12px">' + U.icon('spark', 20) + '</span>' +
      '<input id="copilotInput" placeholder="e.g. left-footed centre-backs under 23, strong in the air, top five leagues" value="' + U.esc(q) + '" autocomplete="off">' +
      '<button class="btn btn-brand" type="submit">Run</button></form>' +
      '<div class="copilot-sugs">' + [
        'Under-23 wingers with 5+ goal contributions in the Premier League',
        'Tall left-footed centre-backs, undervalued',
        'Midfielders with high pass volume and progressive actions',
        'Goalkeepers under 26 with clean sheets'
      ].map(function (s) { return '<button class="sug" data-sug="' + U.esc(s) + '">' + U.esc(s) + '</button>'; }).join('') + '</div>' +
      (filters ? '<div class="parse-box"><span class="k">Parsed</span>' + chips.map(function (c) { return '<span class="pchip"><b>' + c[0] + '</b> ' + U.esc(c[1]) + '</span>'; }).join('') + '</div>' +
        '<div class="res-toolbar" style="margin-top:18px"><span class="res-count"><b>' + results.length + '</b> players match · showing ' + Math.min(24, results.length) + '</span>' +
        '<a class="link-more" href="' + dbHref + '">Open in database ' + U.icon('arrowUpRight', 12) + '</a></div>' +
        (results.length ? '<div class="card"><div style="padding:8px 10px">' + results.slice(0, 24).map(function (p, i) {
          return '<a class="prow" href="#/player/' + p.id + '"><span class="rank">' + (i + 1) + '</span>' + UI.photo(p, 'face') +
            '<div style="min-width:0"><div class="nm">' + U.esc(p.n) + ' <span class="badge" style="margin-left:4px">' + p.pos + '</span></div>' +
            '<div class="mt">' + U.esc(KD.team(p.t).short) + ' · ' + p.age + 'y · ' + U.num(p.min) + '\' · ' + U.esc(p.arch) + '</div></div>' +
            '<div class="end"><b>' + p.ks + '</b><span>Kestrel</span></div></a>';
        }).join('') + '</div></div>' : UI.empty('Nothing matches that combination', 'Try removing a constraint — the parser is literal.')) +
        '<div class="dim" style="font-size:10.5px;margin-top:14px">Parsed deterministically from keywords. Advanced per-90 metrics are model-estimated where the feed lacks them.</div>' : '') +
      '</div>';

    return {
      title: 'Scout copilot', html: html,
      mount: function (root) {
        U.$('#copilotForm', root).addEventListener('submit', function (e) {
          e.preventDefault();
          var v = U.$('#copilotInput', root).value.trim();
          location.hash = '/copilot' + (v ? '?q=' + encodeURIComponent(v) : '');
        });
        U.$$('[data-sug]', root).forEach(function (b) {
          b.addEventListener('click', function () {
            location.hash = '/copilot?q=' + encodeURIComponent(b.getAttribute('data-sug'));
          });
        });
      }
    };
  };
})(window);
