/* ==========================================================================
   KESTREL — Player database, profile, comparison, discovery
   ========================================================================== */
(function (global) {
  'use strict';
  var U = global.KIT, KD = global.KD, UI = global.KUI, VIZ = global.KVIZ;
  var KV = global.KV = global.KV || {};

  function crumb(items) {
    return '<div class="crumb">' + items.map(function (it, i) {
      return (i ? '<span style="opacity:.5">/</span>' : '') + (it.href ? '<a href="' + it.href + '">' + it.label + '</a>' : '<span>' + it.label + '</span>');
    }).join('') + '</div>';
  }
  function avg() {
    var vals = Array.prototype.slice.call(arguments).filter(function (v) { return v != null; });
    return vals.length ? vals.reduce(function (a, b) { return a + b; }, 0) / vals.length : 0;
  }
  function miniBar(v, max, color) {
    return '<div class="mini-bar"><i style="width:' + U.clamp(v / (max || 100) * 100, 2, 100) + '%;background:' + (color || 'var(--brand)') + '"></i></div>';
  }

  /* ============================ players list ============================ */
  var SORTS = {
    ks: ['Kestrel score', function (p) { return p.ks; }],
    pot: ['Potential', function (p) { return p.pot; }],
    surplus: ['Value surplus', function (p) { return p.surplus || 0; }],
    val: ['Market value', function (p) { return p.val || 0; }],
    age: ['Age', function (p) { return p.age; }],
    gl: ['Goals', function (p) { return p.gl; }],
    as: ['Assists', function (p) { return p.as; }],
    rating: ['Rating', function (p) { return p.rating || 0; }],
    min: ['Minutes', function (p) { return p.min; }],
    name: ['Name', function (p) { return p.n; }]
  };

  KV.players = function (ctx) {
    var q = ctx.q;
    var state = {
      q: q.get('q') || '',
      league: q.get('league') || '',
      team: q.get('team') || '',
      pos: q.get('pos') || '',
      ids: (q.get('ids') || '').split(',').map(Number).filter(Boolean),
      ageMax: q.get('ageMax') || '',
      minMin: q.get('minMin') || '450',
      sort: q.get('sort') || 'ks',
      dir: 'desc',
      view: q.get('view') || 'table',
      page: 1
    };
    var PAGE = 25;

    function optionsForTeam(leagueId) {
      var list = KD.teams.filter(function (t) { return !leagueId || t.l === Number(leagueId); })
        .sort(function (a, b) { return a.name.localeCompare(b.name); });
      return '<option value="">All clubs</option>' + list.map(function (t) {
        return '<option value="' + t.id + '"' + (String(t.id) === String(state.team) ? ' selected' : '') + '>' + U.esc(t.name) + '</option>';
      }).join('');
    }

    var html = '<div class="page-head"><div class="shell">' +
      crumb([{ label: 'Kestrel', href: '#/' }, { label: 'Players' }]) +
      '<div class="head-row"><div><h1>The player index.</h1><p class="sub">' + U.num(KD.players.length) + ' professionals, ranked on percentile output rather than reputation. Filter by competition, role, age and minutes — then take the shortlist with you.</p></div>' +
      '<div class="head-actions"><button class="btn" id="csvBtn">' + U.icon('download', 15) + ' Export CSV</button><a class="btn btn-brand" href="#/discover">' + U.icon('target', 15) + ' Discovery lab</a></div></div>' +
      '</div></div>' +
      '<div class="filter-bar"><div class="shell"><div class="filter-row">' +
      '<div class="field grow"><label>Search</label><input class="input" id="fq" type="search" placeholder="Player, nation or club…" value="' + U.esc(state.q) + '"></div>' +
      '<div class="field"><label>Competition</label><select class="select" id="fLeague"><option value="">All leagues</option>' +
      KD.leagues.slice().sort(function (a, b) { return a.name.localeCompare(b.name); }).map(function (l) {
        return '<option value="' + l.id + '"' + (String(l.id) === String(state.league) ? ' selected' : '') + '>' + U.esc(l.name) + '</option>';
      }).join('') + '</select></div>' +
      '<div class="field"><label>Club</label><select class="select" id="fTeam">' + optionsForTeam(state.league) + '</select></div>' +
      '<div class="field"><label>Position</label><select class="select" id="fPos">' +
      ['', 'GK', 'DEF', 'MID', 'FWD'].map(function (g) {
        return '<option value="' + g + '"' + (g === state.pos ? ' selected' : '') + '>' + (g ? { GK: 'Goalkeepers', DEF: 'Defenders', MID: 'Midfielders', FWD: 'Forwards' }[g] : 'All roles') + '</option>';
      }).join('') + '</select></div>' +
      '<div class="field" style="max-width:110px"><label>Max age</label><input class="input" id="fAge" type="number" min="15" max="45" placeholder="—" value="' + U.esc(state.ageMax) + '"></div>' +
      '<div class="field"><label>Minutes</label><select class="select" id="fMin">' +
      [['', 'Any'], ['300', '300+'], ['450', '450+'], ['600', '600+'], ['900', '900+'], ['1500', '1500+']].map(function (o) {
        return '<option value="' + o[0] + '"' + (o[0] === state.minMin ? ' selected' : '') + '>' + o[1] + '</option>';
      }).join('') + '</select></div>' +
      '<div class="field"><label>Sort by</label><select class="select" id="fSort">' +
      Object.keys(SORTS).map(function (k) {
        return '<option value="' + k + '"' + (k === state.sort ? ' selected' : '') + '>' + SORTS[k][0] + '</option>';
      }).join('') + '</select></div>' +
      '</div><div class="filter-meta"><div class="active-filters" id="fPills"></div>' +
      '<div style="display:flex;align-items:center;gap:12px"><span class="res-count" id="resCount"></span>' +
      '<div class="view-toggle"><button data-view="table" class="' + (state.view === 'table' ? 'on' : '') + '" aria-label="Table view">' + U.icon('list', 14) + '</button>' +
      '<button data-view="grid" class="' + (state.view === 'grid' ? 'on' : '') + '" aria-label="Grid view">' + U.icon('grid', 14) + '</button></div></div>' +
      '</div></div></div>' +
      '<div class="shell" style="padding-top:24px"><div id="resBody"></div><div id="pager" class="pager"></div></div>';

    return {
      title: 'Player database', html: html,
      mount: function (root) {
        var resBody = U.$('#resBody', root), pager = U.$('#pager', root);
        var countEl = U.$('#resCount', root), pillsEl = U.$('#fPills', root);
        var csvRows = [];

        function filtered() {
          var list = KD.players.filter(function (p) {
            if (state.league && p.l !== Number(state.league)) return false;
            if (state.team && p.t !== Number(state.team)) return false;
            if (state.pos && p.g !== state.pos) return false;
            if (state.ids.length && state.ids.indexOf(p.id) === -1) return false;
            if (state.ageMax && p.age > Number(state.ageMax)) return false;
            if (state.minMin && p.min < Number(state.minMin)) return false;
            if (state.q) {
              var hay = (p.n + ' ' + p.natName + ' ' + KD.team(p.t).name + ' ' + p.pos).toLowerCase();
              if (hay.indexOf(state.q.toLowerCase()) === -1) return false;
            }
            return true;
          });
          var acc = SORTS[state.sort][1];
          list.sort(function (a, b) {
            var av = acc(a), bv = acc(b);
            if (typeof av === 'string') return state.dir === 'asc' ? av.localeCompare(bv) : bv.localeCompare(av);
            return state.dir === 'asc' ? av - bv : bv - av;
          });
          return list;
        }

        function pills(list) {
          var out = [];
          function add(k, label, val) {
            out.push('<button class="fpill" data-clear="' + k + '"><b>' + label + '</b> ' + U.esc(val) + ' ' + U.icon('close', 10) + '</button>');
          }
          if (state.q) add('q', 'Search', state.q);
          if (state.league) add('league', 'League', KD.league(Number(state.league)).name);
          if (state.team) add('team', 'Club', KD.team(Number(state.team)).name);
          if (state.pos) add('pos', 'Role', state.pos);
          if (state.ids.length) add('ids', 'Set', state.ids.length + ' players');
          if (state.ageMax) add('ageMax', 'Age', '≤ ' + state.ageMax);
          if (state.minMin) add('minMin', 'Minutes', state.minMin + '+');
          if (!out.length) return '<span class="dim" style="font-size:10.5px">No filters — showing the full index</span>';
          out.push('<button class="fpill" data-clear="all"><b>Reset</b> ' + U.icon('close', 10) + '</button>');
          return out.join('');
        }

        function rows(list) {
          if (!list.length) {
            resBody.innerHTML = UI.empty('No player matches those filters', 'Loosen a constraint or reset the filter bar.');
            pager.innerHTML = '';
            return;
          }
          var pages = Math.ceil(list.length / PAGE);
          state.page = U.clamp(state.page, 1, pages);
          var slice = list.slice((state.page - 1) * PAGE, state.page * PAGE);

          if (state.view === 'grid') {
            resBody.innerHTML = '<div class="grid g4">' + slice.map(function (p, i) { return UI.pcard(p, { i: i % 4 }); }).join('') + '</div>';
          } else {
            resBody.innerHTML = '<div class="card"><div class="tbl-wrap"><table class="tbl"><thead><tr>' +
              '<th class="c" style="width:30px">#</th><th>Player</th><th class="hide-sm">Club</th><th class="c">Pos</th><th class="c">Age</th>' +
              '<th class="c sortable' + (state.sort === 'min' ? ' on' : '') + '" data-sort="min">Min</th>' +
              '<th class="c sortable' + (state.sort === 'gl' ? ' on' : '') + '" data-sort="gl">G</th>' +
              '<th class="c sortable' + (state.sort === 'as' ? ' on' : '') + '" data-sort="as">A</th>' +
              '<th class="c hide-sm">xG</th><th class="c hide-sm">xA</th>' +
              '<th class="c sortable' + (state.sort === 'ks' ? ' on' : '') + '" data-sort="ks">KS</th>' +
              '<th class="c sortable' + (state.sort === 'val' ? ' on' : '') + '" data-sort="val">Value</th><th class="c"></th></tr></thead><tbody>' +
              slice.map(function (p, i) {
                return '<tr><td class="c pos">' + ((state.page - 1) * PAGE + i + 1) + '</td>' +
                  '<td><a class="pt-cell" href="#/player/' + p.id + '">' + UI.photo(p, 'face') + '<div><div class="nm">' + U.esc(p.n) + '</div><div class="cl">' + p.nat + ' · ' + p.arch + '</div></div></a></td>' +
                  '<td class="hide-sm">' + UI.teamBadge(p.t, 18) + ' <a href="#/team/' + p.t + '" style="font-size:11.5px;color:var(--muted)">' + U.esc(KD.team(p.t).short) + '</a></td>' +
                  '<td class="c"><span class="badge">' + p.pos + '</span></td>' +
                  '<td class="c num">' + p.age + '</td>' +
                  '<td class="c num">' + U.num(p.min) + '</td>' +
                  '<td class="c num">' + p.gl + '</td><td class="c num">' + p.as + '</td>' +
                  '<td class="c num hide-sm">' + (p.st.xg90 || 0).toFixed(2) + '</td><td class="c num hide-sm">' + (p.st.xa90 || 0).toFixed(2) + '</td>' +
                  '<td class="c"><span class="ks-pill ' + (p.ks >= 72 ? 'hi' : p.ks >= 58 ? 'mid' : '') + '">' + p.ks + '</span></td>' +
                  '<td class="c num">' + U.money(p.val) + '</td>' +
                  '<td class="c"><div style="display:flex;gap:2px;justify-content:flex-end">' +
                  '<button class="mini-btn' + (UI.isSaved(p.id) ? ' on' : '') + '" data-save="' + p.id + '" title="Shortlist">' + U.icon('star', 12) + '</button>' +
                  '<button class="mini-btn' + (UI.compare().indexOf(p.id) > -1 ? ' on' : '') + '" data-cmp="' + p.id + '" title="Compare">' + U.icon('layers', 12) + '</button>' +
                  '</div></td></tr>';
              }).join('') + '</tbody></table></div>' +
              '<div class="legend"><span style="color:var(--muted-2)">KS = Kestrel score · xG/xA are per 90 · click a column header to re-sort</span></div></div>';
          }

          var nums = [];
          var from = Math.max(1, state.page - 3), to = Math.min(pages, from + 6);
          from = Math.max(1, to - 6);
          for (var n = from; n <= to; n++) nums.push(n);
          pager.innerHTML = '<button data-pg="' + (state.page - 1) + '" ' + (state.page === 1 ? 'disabled' : '') + '>‹</button>' +
            nums.map(function (n) {
              return '<button data-pg="' + n + '" class="' + (n === state.page ? 'on' : '') + '">' + n + '</button>';
            }).join('') + '<button data-pg="' + (state.page + 1) + '" ' + (state.page === pages ? 'disabled' : '') + '>›</button>';

          countEl.innerHTML = '<b>' + U.num(list.length) + '</b> players · page ' + state.page + ' / ' + pages;
          pillsEl.innerHTML = pills(list);
          global.KM.init(resBody);
        }

        function refresh() {
          var list = filtered();
          csvRows = list;
          rows(list);
        }

        U.$('#fq', root).addEventListener('input', U.debounce(function (e) {
          state.q = e.target.value.trim(); state.page = 1; refresh();
        }, 180));
        U.$('#fLeague', root).addEventListener('change', function (e) {
          state.league = e.target.value; state.team = ''; state.page = 1;
          U.$('#fTeam', root).innerHTML = optionsForTeam(state.league);
          refresh();
        });
        U.$('#fTeam', root).addEventListener('change', function (e) { state.team = e.target.value; state.page = 1; refresh(); });
        U.$('#fPos', root).addEventListener('change', function (e) { state.pos = e.target.value; state.page = 1; refresh(); });
        U.$('#fAge', root).addEventListener('input', U.debounce(function (e) { state.ageMax = e.target.value; state.page = 1; refresh(); }, 250));
        U.$('#fMin', root).addEventListener('change', function (e) { state.minMin = e.target.value; state.page = 1; refresh(); });
        U.$('#fSort', root).addEventListener('change', function (e) { state.sort = e.target.value; state.dir = 'desc'; state.page = 1; refresh(); });

        U.$$('[data-view]', root).forEach(function (b) {
          b.addEventListener('click', function () {
            state.view = b.getAttribute('data-view'); state.page = 1;
            U.$$('[data-view]', root).forEach(function (x) { x.classList.toggle('on', x === b); });
            refresh();
          });
        });

        resBody.addEventListener('click', function (e) {
          var th = e.target.closest('[data-sort]');
          if (th) {
            var k = th.getAttribute('data-sort');
            if (state.sort === k) state.dir = state.dir === 'desc' ? 'asc' : 'desc';
            else { state.sort = k; state.dir = 'desc'; }
            U.$('#fSort', root).value = state.sort;
            state.page = 1; refresh(); return;
          }
          var pg = e.target.closest('[data-pg]');
          if (pg) { state.page = Number(pg.getAttribute('data-pg')); refresh(); window.scrollTo({ top: 260, behavior: 'smooth' }); return; }
          var clr = e.target.closest('[data-clear]');
          if (clr) {
            var key = clr.getAttribute('data-clear');
            if (key === 'all') { state.q = ''; state.league = ''; state.team = ''; state.pos = ''; state.ageMax = ''; state.minMin = ''; state.ids = []; }
            else if (key === 'ids') { state.ids = []; }
            else { state[key] = ''; if (key === 'league') state.team = ''; }
            U.$('#fq', root).value = state.q;
            U.$('#fLeague', root).value = state.league;
            U.$('#fTeam', root).innerHTML = optionsForTeam(state.league);
            U.$('#fPos', root).value = state.pos;
            U.$('#fAge', root).value = state.ageMax;
            U.$('#fMin', root).value = state.minMin;
            state.page = 1; refresh();
          }
        });

        U.$('#csvBtn', root).addEventListener('click', function () {
          var rowsOut = [['Player', 'Club', 'League', 'Position', 'Age', 'Minutes', 'Goals', 'Assists', 'xG/90', 'xA/90', 'Rating', 'Kestrel', 'Potential', 'Market value (m)', 'Model value (m)', 'Surplus']];
          csvRows.forEach(function (p) {
            rowsOut.push([p.n, KD.team(p.t).name, KD.league(p.l).name, p.pos, p.age, p.min, p.gl, p.as,
              (p.st.xg90 || 0).toFixed(2), (p.st.xa90 || 0).toFixed(2), p.rating, p.ks, p.pot, p.val, p.kv, p.surplus]);
          });
          U.csv('kestrel-players.csv', rowsOut);
          U.toast('Exported ' + csvRows.length + ' players');
        });

        refresh();
      }
    };
  };

  /* ============================ player profile ============================ */
  KV.player = function (ctx) {
    var id = Number(ctx.args[0]);
    var p = KD.playerById[id];
    if (!p) return { title: 'Player', html: '<div class="page-head"><div class="shell"><h1>Player not found</h1><p class="sub"><a href="#/players">Back to the database</a></p></div></div>' };
    var team = KD.team(p.t), lg = KD.league(p.l);
    var st = p.st;
    var pct = p.pct || {};
    var posGroupLabel = { GK: 'Goalkeeper', DEF: 'Defender', MID: 'Midfielder', FWD: 'Forward' }[p.g];
    var axes = [
      ['FIN', avg(pct.go, pct.xg)], ['CRE', avg(pct.as, pct.xa)],
      ['PAS', avg(pct.pa, pct.pp)], ['PRO', pct.pr],
      ['DEF', avg(pct.tk, pct.it, pct.cl)], ['DUE', avg(pct.du, pct.ae)],
      ['OUT', avg(pct.sh, pct.xg)], ['MIN', U.clamp(p.min / 2600 * 100, 0, 100)]
    ];
    var pcts = [
      ['Goals / 90', pct.go, st.g90], ['Assists / 90', pct.as, st.a90],
      ['xG / 90', pct.xg, st.xg90], ['xA / 90', pct.xa, st.xa90],
      ['Shots / 90', pct.sh, st.sh90], ['Pass volume', pct.pa, st.pass90],
      ['Pass accuracy', pct.pp, st.passPct], ['Dribbles / 90', pct.dr, st.dr90],
      ['Tackles / 90', pct.tk, st.tk90], ['Interceptions', pct.it, st.int90],
      ['Clearances', pct.cl, st.clr90], ['Aerials won', pct.ae, st.aer90],
      ['Duels won %', pct.du, st.duel], ['Progressive actions', pct.pr, st.prog]
    ];
    var similar = KD.similar(p, 5);
    var mv = (p.mv || []).map(function (v) { return v > 1000 ? v / 1000 : v; });
    var contract = p.contract || '';
    var contractYears = contract ? ((new Date(contract) - new Date()) / (365.25 * 24 * 3600 * 1000)) : null;

    var html = '<div class="page-head" style="padding-bottom:0;border:0"><div class="shell">' +
      crumb([{ label: 'Kestrel', href: '#/' }, { label: 'Players', href: '#/players' }, { label: p.n }]) +
      '</div></div>' +
      '<div class="shell">' +
      '<div class="profile-hero" data-reveal>' +
      '<div class="profile-photo"><span class="num">' + (p.shirt || '') + '</span>' + UI.photo(p, '') + '</div>' +
      '<div class="profile-id">' +
      '<div class="name">' + U.esc(p.n) + UI.nat(p) + '</div>' +
      '<div class="profile-club">' + UI.teamBadge(p.t, 24) + '<a href="#/team/' + p.t + '">' + U.esc(team.name) + '</a><span style="opacity:.4">·</span><a href="#/league/' + lg.id + '">' + U.esc(lg.name) + '</a></div>' +
      '<div class="profile-chips">' +
      '<span class="chip chip-brand">' + U.esc(p.arch) + '</span>' +
      '<span class="chip">' + posGroupLabel + ' · ' + p.pos + '</span>' +
      '<span class="chip">' + p.age + ' years</span>' +
      (p.h ? '<span class="chip">' + p.h + ' cm</span>' : '') +
      (p.foot ? '<span class="chip">' + U.esc(p.foot) + ' footed</span>' : '') +
      (contract ? '<span class="chip">Contract to ' + contract.slice(0, 4) + '</span>' : '') +
      (p.inj ? '<span class="chip chip-live">Injured</span>' : '') +
      '</div>' +
      '<div class="profile-actions">' +
      '<button class="btn btn-sm" data-save="' + p.id + '">' + U.icon('star', 14) + ' <span data-save-label>' + (UI.isSaved(p.id) ? 'In shortlist' : 'Shortlist') + '</span></button>' +
      '<button class="btn btn-sm" data-cmp="' + p.id + '">' + U.icon('layers', 14) + ' Compare</button>' +
      '<a class="btn btn-sm" href="#/reports/' + p.id + '">' + U.icon('print', 14) + ' Scout report</a>' +
      '<a class="btn btn-sm" href="#/discover">' + U.icon('target', 14) + ' Similar profile</a>' +
      '</div></div>' +
      '<div class="profile-score">' + UI.ring(p.ks, 130) +
      '<div style="display:flex;gap:18px;justify-content:center;margin-top:16px">' +
      '<div><div class="mono" style="font-size:8px;letter-spacing:.12em;color:var(--muted)">POTENTIAL</div><div style="font-family:var(--font-display);font-size:17px;font-weight:600">' + p.pot + '</div></div>' +
      '<div><div class="mono" style="font-size:8px;letter-spacing:.12em;color:var(--muted)">MODEL VALUE</div><div style="font-family:var(--font-display);font-size:17px;font-weight:600">' + U.money(p.kv) + '</div></div>' +
      '<div><div class="mono" style="font-size:8px;letter-spacing:.12em;color:var(--muted)">SURPLUS</div><div style="font-family:var(--font-display);font-size:17px;font-weight:600;color:' + ((p.surplus || 0) > 0 ? 'var(--brand)' : (p.surplus || 0) < 0 ? 'var(--coral)' : 'var(--muted)') + '">' + ((p.surplus || 0) > 0 ? '+' : (p.surplus || 0) < 0 ? '−' : '') + U.money(Math.abs(p.surplus || 0)) + '</div></div>' +
      '</div></div></div>' +

      '<div class="profile-grid">' +
      '<div style="display:flex;flex-direction:column;gap:var(--gap)">' +
      '<div class="card" data-reveal><div class="card-head"><h3>Season output</h3><span class="badge">' + (lg.season || '2026/27') + '</span></div>' +
      '<div style="padding:16px"><div class="stat-grid">' +
      UI.statCell('Appearances', p.ap || 0, 'matches') +
      UI.statCell('Minutes', U.num(p.min), 'logged') +
      UI.statCell('Goals', p.gl, (st.g90 || 0).toFixed(2) + ' / 90') +
      UI.statCell('Assists', p.as, (st.a90 || 0).toFixed(2) + ' / 90') +
      UI.statCell('xG', (st.xg90 * (p.min / 90) || 0).toFixed(1), (st.xg90 || 0).toFixed(2) + ' / 90') +
      UI.statCell('xA', (st.xa90 * (p.min / 90) || 0).toFixed(1), (st.xa90 || 0).toFixed(2) + ' / 90') +
      UI.statCell('Rating', (p.rating || 0).toFixed(2), 'competition avg') +
      UI.statCell('Market value', U.money(p.val), p.kv ? 'model ' + U.money(p.kv) : 'no model') +
      '</div></div></div>' +

      '<div class="card" data-reveal style="--i:1"><div class="card-head"><h3>Percentile profile</h3><span class="badge">vs ' + posGroupLabel.toLowerCase() + 's</span></div>' +
      '<div class="pct-list" style="padding:18px">' + pcts.map(function (row) {
        var v = row[1] || 0, raw = row[2];
        var rawTxt = raw == null ? '—' : (String(raw).indexOf('.') > -1 && raw > 10 ? Number(raw).toFixed(1) : raw);
        return UI.pctRow(row[0], v, rawTxt);
      }).join('') + '</div></div>' +

      '<div class="card" data-reveal style="--i:2"><div class="card-head"><h3>Season ledger</h3><span class="badge">Per 90 + totals</span></div><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Metric</th><th class="r">Total</th><th class="r">Per 90</th><th class="r">Percentile</th></tr></thead><tbody>' +
      [['Goals', p.gl, st.g90, pct.go], ['Assists', p.as, st.a90, pct.as], ['Shots', Math.round((st.sh90 || 0) * p.min / 90), st.sh90, pct.sh],
       ['Expected goals', ((st.xg90 || 0) * p.min / 90).toFixed(1), st.xg90, pct.xg], ['Expected assists', ((st.xa90 || 0) * p.min / 90).toFixed(1), st.xa90, pct.xa],
       ['Passes', Math.round((st.pass90 || 0) * p.min / 90), st.pass90, pct.pa], ['Pass accuracy', (st.passPct || 0) + '%', null, pct.pp],
       ['Dribbles', Math.round((st.dr90 || 0) * p.min / 90), st.dr90, pct.dr], ['Tackles', Math.round((st.tk90 || 0) * p.min / 90), st.tk90, pct.tk],
       ['Interceptions', Math.round((st.int90 || 0) * p.min / 90), st.int90, pct.it], ['Clearances', Math.round((st.clr90 || 0) * p.min / 90), st.clr90, pct.cl],
       ['Aerials won', Math.round((st.aer90 || 0) * p.min / 90), st.aer90, pct.ae], ['Duels won', (st.duel || 0) + '%', null, pct.du],
       ['Progressive actions', Math.round((st.prog || 0) * p.min / 90), st.prog, pct.pr]].map(function (r) {
        return '<tr><td>' + r[0] + '</td><td class="r num">' + (r[1] == null ? '—' : r[1]) + '</td><td class="r num">' + (r[2] == null ? '—' : Number(r[2]).toFixed(2)) + '</td>' +
          '<td class="r"><div style="display:flex;align-items:center;gap:8px;justify-content:flex-end"><span class="mono" style="font-size:10px;color:var(--muted)">' + (r[3] || 0) + '</span><div style="width:54px;height:4px;background:var(--surface-3);border-radius:3px;overflow:hidden"><i style="display:block;height:100%;width:' + (r[3] || 0) + '%;background:var(--brand)"></i></div></div></td></tr>';
      }).join('') + '</tbody></table></div></div>' +
      '</div>' +

      '<div style="display:flex;flex-direction:column;gap:var(--gap)">' +
      '<div class="card" data-reveal style="--i:1"><div class="card-head"><h3>Shape of the player</h3><span class="badge">Percentile</span></div>' +
      '<div class="radar-wrap" style="padding:10px"><canvas id="radar"></canvas></div>' +
      '<div style="display:flex;gap:16px;padding:0 18px 16px;font-size:10px;color:var(--muted)"><span style="display:flex;align-items:center;gap:6px"><i style="width:8px;height:8px;border-radius:2px;background:var(--brand)"></i> ' + U.esc(p.n) + '</span><span style="display:flex;align-items:center;gap:6px"><i style="width:8px;height:8px;border-radius:2px;background:var(--muted-2)"></i> Position median</span></div></div>' +

      (mv.length ? '<div class="card" data-reveal style="--i:2"><div class="card-head"><h3>Market value path</h3><span class="badge">6 snapshots</span></div><div style="padding:14px 16px 6px;height:170px"><canvas id="mvChart"></canvas></div>' +
        '<div style="display:flex;justify-content:space-between;padding:0 18px 16px;font-size:10px;color:var(--muted)"><span>6 months ago</span><span>Now · ' + U.money(mv[mv.length - 1]) + '</span></div></div>' : '') +

      '<div class="card" data-reveal style="--i:3"><div class="card-head"><h3>Profile</h3></div><div class="card-pad">' +
      '<div class="xi-stat"><span>Date of birth</span><b>' + (p.dob || '—') + '</b></div>' +
      '<div class="xi-stat"><span>Nationality</span><b>' + U.esc(p.natName || p.nat) + '</b></div>' +
      '<div class="xi-stat"><span>Height</span><b>' + (p.h ? p.h + ' cm' : '—') + '</b></div>' +
      '<div class="xi-stat"><span>Preferred foot</span><b>' + U.esc(p.foot || '—') + '</b></div>' +
      '<div class="xi-stat"><span>Shirt</span><b>' + (p.shirt || '—') + '</b></div>' +
      '<div class="xi-stat"><span>Contract</span><b>' + (contract || '—') + (contractYears != null && contractYears > 0 && contractYears < 1.4 ? ' <span class="badge badge-coral">Expiring</span>' : '') + '</b></div>' +
      '<div class="xi-stat"><span>Market value</span><b>' + U.money(p.val) + '</b></div>' +
      '</div></div>' +

      '<div class="card" data-reveal style="--i:4"><div class="card-head"><h3>Similar profiles</h3><span class="badge">Cosine</span></div><div style="padding:6px 18px 14px">' +
      similar.map(function (s) {
        return '<a class="sim-row" href="#/player/' + s.p.id + '">' + UI.photo(s.p, 'face') +
          '<div><div class="nm">' + U.esc(s.p.n) + '</div><div class="mt">' + U.esc(KD.team(s.p.t).short) + ' · ' + s.p.pos + ' · ' + s.p.age + 'y</div></div>' +
          '<span class="match">' + s.match + '%</span></a>';
      }).join('') + '</div></div>' +
      '</div></div></div>' +
      (VIZ ? '<div class="shell kv-deep-shell">' + VIZ.playerDive(p) + '</div>' : '');

    return {
      title: p.n, html: html,
      mount: function (root) {
        global.KChart.radar(U.$('#radar', root), {
          axes: axes.map(function (a) { return a[0]; }),
          series: [
            { values: axes.map(function (a) { return a[1] || 0; }), color: 'brand' },
            { values: axes.map(function () { return 50; }), color: 'muted', fill: false }
          ],
          max: 100
        });
        if (mv.length) {
          global.KChart.line(U.$('#mvChart', root), {
            series: [{ data: mv, color: 'brand' }],
            labels: ['-5m', '-4m', '-3m', '-2m', '-1m', 'now'].slice(-mv.length),
            yFmt: function (v) { return '€' + Math.round(v) + 'm'; }
          });
        }
        var saveBtn = U.$('[data-save]', root);
        if (saveBtn) saveBtn.addEventListener('click', function () {
          setTimeout(function () {
            var lbl = U.$('[data-save-label]', root);
            if (lbl) lbl.textContent = UI.isSaved(p.id) ? 'In shortlist' : 'Shortlist';
          }, 10);
        });
        if (VIZ) {
          var cohort = VIZ.playerCohort(p);
          VIZ.mount(root, {
            player: p,
            pool: cohort,
            rivals: cohort.slice().sort(function (a, b) { return (b.ks || 0) - (a.ks || 0); }).filter(function (x) { return x.id !== p.id; }).slice(0, 10)
          });
        }
      }
    };
  };

  /* ============================ comparison ============================ */
  KV.compare = function (ctx) {
    var ids = (ctx.q.get('ids') || '').split(',').map(Number).filter(Boolean);
    if (!ids.length) ids = UI.compare();
    ids = ids.slice(0, 4);
    var players = ids.map(function (id) { return KD.playerById[id]; }).filter(Boolean);
    var colors = ['var(--brand)', 'var(--sky)', 'var(--coral)', 'var(--gold)'];
    var colorHex = players.map(function (p, i) { return ['brand', 'sky', 'coral', 'gold'][i]; });

    function axesOf(p) {
      var c = p.pct || {};
      return [avg(c.go, c.xg), avg(c.as, c.xa), avg(c.pa, c.pp), c.pr, avg(c.tk, c.it, c.cl), avg(c.du, c.ae), avg(c.sh, c.xg), U.clamp(p.min / 2600 * 100, 0, 100)];
    }

    var metrics = [
      ['Kestrel score', function (p) { return p.ks; }, 'num'],
      ['Potential', function (p) { return p.pot; }, 'num'],
      ['Age', function (p) { return p.age; }, 'num', true],
      ['Height (cm)', function (p) { return p.h || 0; }, 'num'],
      ['Minutes', function (p) { return p.min; }, 'num'],
      ['Goals', function (p) { return p.gl; }, 'num'],
      ['Assists', function (p) { return p.as; }, 'num'],
      ['Goals / 90', function (p) { return p.st.g90; }, 'dec'],
      ['xG / 90', function (p) { return p.st.xg90; }, 'dec'],
      ['xA / 90', function (p) { return p.st.xa90; }, 'dec'],
      ['Shots / 90', function (p) { return p.st.sh90; }, 'dec'],
      ['Passes / 90', function (p) { return p.st.pass90; }, 'dec'],
      ['Pass accuracy', function (p) { return p.st.passPct; }, 'pct'],
      ['Dribbles / 90', function (p) { return p.st.dr90; }, 'dec'],
      ['Tackles / 90', function (p) { return p.st.tk90; }, 'dec'],
      ['Interceptions', function (p) { return p.st.int90; }, 'dec'],
      ['Aerials / 90', function (p) { return p.st.aer90; }, 'dec'],
      ['Duels won', function (p) { return p.st.duel; }, 'pct'],
      ['Match rating', function (p) { return p.rating; }, 'dec'],
      ['Market value', function (p) { return p.val; }, 'money']
    ];

    function pickerHtml() {
      return '<div class="card" id="picker" data-reveal style="padding:18px;margin-bottom:22px;scroll-margin-top:110px">' +
        '<div class="eyebrow" style="margin-bottom:12px">Add a player</div>' +
        '<div style="display:flex;gap:10px"><input class="input" id="cmpSearch" placeholder="Search the database…" autocomplete="off">' +
        '<button class="btn btn-brand" id="cmpRandom">' + U.icon('spark', 15) + ' Suggest</button></div>' +
        '<div id="cmpResults" style="margin-top:10px"></div></div>';
    }

    var header = '<div class="cmp-head">' + players.map(function (p, i) {
      return '<div class="cmp-col" data-reveal style="--i:' + i + '">' +
        '<button class="cmp-remove" data-remove="' + p.id + '" aria-label="Remove">' + U.icon('close', 12) + '</button>' +
        '<a href="#/player/' + p.id + '">' + UI.photo(p, 'face') + '</a>' +
        '<a class="nm" href="#/player/' + p.id + '">' + U.esc(p.n) + '</a>' +
        '<div class="mt">' + U.esc(KD.team(p.t).short) + ' · ' + p.pos + '</div>' +
        '<span class="ks-pill ' + (p.ks >= 70 ? 'hi' : 'mid') + '" style="margin-top:8px">' + p.ks + '</span></div>';
    }).join('') + '</div>';

    var table = '<div class="card" data-reveal><div class="tbl-wrap"><table class="tbl cmp-table"><thead><tr><th>Metric</th>' +
      players.map(function (p) { return '<th class="c">' + U.esc(p.n.split(' ').slice(-1)[0]) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      metrics.map(function (m) {
        var vals = players.map(function (p) { return m[1](p); });
        var best = m[3] ? Math.min.apply(null, vals) : Math.max.apply(null, vals);
        return '<tr><td>' + m[0] + '</td>' + vals.map(function (v) {
          var txt = m[2] === 'money' ? U.money(v) : m[2] === 'pct' ? (v ? v.toFixed(1) + '%' : '—') : m[2] === 'dec' ? (v ? Number(v).toFixed(2) : '—') : U.num(v);
          var isBest = v === best && vals.filter(function (x) { return x === best; }).length < vals.length;
          return '<td class="' + (isBest ? 'cmp-best' : '') + '">' + txt + '</td>';
        }).join('') + '</tr>';
      }).join('') + '</tbody></table></div></div>';

    var html = '<div class="page-head"><div class="shell">' +
      crumb([{ label: 'Kestrel', href: '#/' }, { label: 'Compare' }]) +
      '<div class="head-row"><div><h1>Put them side by side.</h1><p class="sub">Up to four players, one percentile language. The model highlights the strongest value in each row — but context still wins arguments.</p></div>' +
      '<div class="head-actions"><button class="btn" id="cmpAdd">' + U.icon('plus', 15) + ' Add player</button>' +
      (players.length ? '<a class="btn btn-ghost" href="#/compare">Clear all</a>' : '') + '</div></div></div></div>' +
      '<div class="shell" style="padding-top:26px">' +
      (players.length < 4 ? pickerHtml() : '') +
      (players.length ? header + '<div class="cmp-grid">' +
        '<div class="card" data-reveal><div class="card-head"><h3>Overlaid profile</h3><span class="badge">Percentile axes</span></div>' +
        '<div class="radar-wrap" style="padding:8px"><canvas id="cmpRadar"></canvas></div>' +
        '<div style="display:flex;flex-wrap:wrap;gap:12px;padding:0 18px 18px;font-size:10px;color:var(--muted)">' +
        players.map(function (p, i) { return '<span style="display:flex;align-items:center;gap:6px"><i style="width:8px;height:8px;border-radius:2px;background:' + colors[i] + '"></i>' + U.esc(p.n) + '</span>'; }).join('') +
        '</div></div>' + table + '</div>' + (players.length > 1 && VIZ ? VIZ.compareH2H(players[0], players[1]) : '') : '') +
      (players.length ? '' : '<div class="grid g4" style="margin-top:24px">' + KD.ranked.slice(0, 4).map(function (p, i) { return UI.pcard(p, { i: i }); }).join('') + '</div>') +
      '</div>';

    return {
      title: 'Compare', html: html,
      mount: function (root) {
        if (VIZ) VIZ.mount(root, {});
        if (players.length) {
          global.KChart.radar(U.$('#cmpRadar', root), {
            axes: ['FIN', 'CRE', 'PAS', 'PRO', 'DEF', 'DUE', 'OUT', 'MIN'],
            series: players.map(function (p, i) { return { values: axesOf(p), color: colorHex[i], fill: players.length < 3 }; }),
            max: 100
          });
          U.$$('[data-remove]', root).forEach(function (b) {
            b.addEventListener('click', function () {
              var id = Number(b.getAttribute('data-remove'));
              var next = players.filter(function (p) { return p.id !== id; }).map(function (p) { return p.id; });
              U.store.set('compare', next);
              location.hash = '/compare' + (next.length ? '?ids=' + next.join(',') : '');
            });
          });
        }
        var input = U.$('#cmpSearch', root);
        var results = U.$('#cmpResults', root);
        function renderResults(q) {
          if (!q) { results.innerHTML = ''; return; }
          var found = KD.search(q, 6);
          results.innerHTML = found.length ? found.map(function (p) {
            return '<button class="search-row" data-add="' + p.id + '">' + UI.photo(p, 'face') +
              '<div><div class="t">' + U.esc(p.n) + '</div><div class="s">' + U.esc(KD.team(p.t).short) + ' · ' + p.pos + ' · ' + p.age + 'y</div></div>' +
              '<span class="mono" style="margin-left:auto;font-size:10px;color:var(--brand)">' + p.ks + '</span></button>';
          }).join('') : '<div class="dim" style="font-size:11px;padding:8px 2px">No matches.</div>';
        }
        if (input) {
          input.addEventListener('input', U.debounce(function () { renderResults(input.value.trim()); }, 140));
          renderResults('');
          results.addEventListener('click', function (e) {
            var b = e.target.closest('[data-add]');
            if (!b) return;
            var id = Number(b.getAttribute('data-add'));
            var next = players.map(function (p) { return p.id; });
            if (next.indexOf(id) === -1) next.push(id);
            U.store.set('compare', next);
            location.hash = '/compare?ids=' + next.join(',');
          });
        }
        var add = U.$('#cmpAdd', root);
        if (add) add.addEventListener('click', function () {
          var inp = U.$('#cmpSearch', root);
          if (inp) { inp.scrollIntoView({ behavior: 'smooth', block: 'center' }); inp.focus(); }
          else {
            var next = players.map(function (p) { return p.id; });
            U.modal('<div class="modal-head"><div><div class="eyebrow">Compare</div><h3 style="margin-top:6px">Add a player</h3></div><button class="icon-btn" data-close>' + U.icon('close', 18) + '</button></div>' +
              '<div class="modal-body"><input class="input" id="modalCmpSearch" placeholder="Search players…"><div id="modalCmpResults" style="margin-top:10px"></div></div>');
            U.$$('#modal-root [data-close]').forEach(function (b) { b.addEventListener('click', U.closeModal); });
            var mi = U.$('#modalCmpSearch');
            mi.addEventListener('input', U.debounce(function () {
              U.$('#modalCmpResults').innerHTML = KD.search(mi.value, 8).map(function (p) {
                return '<button class="search-row" data-madd="' + p.id + '">' + UI.photo(p, 'face') + '<div><div class="t">' + U.esc(p.n) + '</div><div class="s">' + U.esc(KD.team(p.t).short) + ' · ' + p.pos + '</div></div></button>';
              }).join('');
            }, 140));
            U.$('#modalCmpResults').addEventListener('click', function (e) {
              var b = e.target.closest('[data-madd]');
              if (!b) return;
              var next = players.map(function (p) { return p.id; });
              next.push(Number(b.getAttribute('data-madd')));
              U.store.set('compare', next);
              U.closeModal();
              location.hash = '/compare?ids=' + next.join(',');
            });
            mi.focus();
          }
        });
        var rnd = U.$('#cmpRandom', root);
        if (rnd) rnd.addEventListener('click', function () {
          var pool = KD.ranked.filter(function (p) { return p.min >= 600; }).slice(0, 200);
          var picks = [];
          while (picks.length < Math.min(3, 4 - players.length) && pool.length) {
            var p = pool[Math.floor(Math.random() * pool.length)];
            if (picks.indexOf(p.id) === -1 && players.every(function (x) { return x.id !== p.id; })) picks.push(p.id);
          }
          var next = players.map(function (p) { return p.id; }).concat(picks);
          U.store.set('compare', next);
          location.hash = '/compare?ids=' + next.join(',');
        });
      }
    };
  };

  /* ============================ discovery ============================ */
  var METRICS = [
    ['ks', 'Kestrel score', function (p) { return p.ks; }, function (v) { return Math.round(v); }],
    ['pot', 'Potential', function (p) { return p.pot; }, function (v) { return Math.round(v); }],
    ['xg90', 'xG / 90', function (p) { return p.st.xg90; }, function (v) { return v.toFixed(2); }],
    ['xa90', 'xA / 90', function (p) { return p.st.xa90; }, function (v) { return v.toFixed(2); }],
    ['g90', 'Goals / 90', function (p) { return p.st.g90; }, function (v) { return v.toFixed(2); }],
    ['sh90', 'Shots / 90', function (p) { return p.st.sh90; }, function (v) { return v.toFixed(1); }],
    ['pass90', 'Passes / 90', function (p) { return p.st.pass90; }, function (v) { return v.toFixed(0); }],
    ['passPct', 'Pass accuracy', function (p) { return p.st.passPct; }, function (v) { return v.toFixed(0) + '%'; }],
    ['dr90', 'Dribbles / 90', function (p) { return p.st.dr90; }, function (v) { return v.toFixed(1); }],
    ['tk90', 'Tackles / 90', function (p) { return p.st.tk90; }, function (v) { return v.toFixed(1); }],
    ['int90', 'Interceptions', function (p) { return p.st.int90; }, function (v) { return v.toFixed(1); }],
    ['aer90', 'Aerials / 90', function (p) { return p.st.aer90; }, function (v) { return v.toFixed(1); }],
    ['duel', 'Duels won %', function (p) { return p.st.duel; }, function (v) { return v.toFixed(0) + '%'; }],
    ['prog', 'Progression', function (p) { return p.st.prog; }, function (v) { return v.toFixed(1); }],
    ['rating', 'Match rating', function (p) { return p.rating; }, function (v) { return v.toFixed(2); }],
    ['age', 'Age', function (p) { return p.age; }, function (v) { return v.toFixed(0); }],
    ['val', 'Market value (€m)', function (p) { return p.val || 0; }, function (v) { return '€' + v.toFixed(0) + 'm'; }],
    ['min', 'Minutes', function (p) { return p.min; }, function (v) { return v.toFixed(0); }]
  ];
  function metric(k) { return METRICS.find(function (m) { return m[0] === k; }) || METRICS[0]; }

  KV.discover = function (ctx) {
    var q = ctx.q;
    var xk = q.get('x') || 'xg90', yk = q.get('y') || 'xa90';
    var pos = q.get('pos') || '', league = q.get('league') || '', ageMax = q.get('ageMax') || '', minMin = q.get('minMin') || '400';
    var mx = metric(xk), my = metric(yk);
    var pool = KD.players.filter(function (p) {
      if (pos && p.g !== pos) return false;
      if (league && p.l !== Number(league)) return false;
      if (ageMax && p.age > Number(ageMax)) return false;
      if (minMin && p.min < Number(minMin)) return false;
      return true;
    });
    var pts = pool.map(function (p) {
      return { x: mx[2](p) || 0, y: my[2](p) || 0, p: p, g: p.g, img: KD.photo(p) };
    }).sort(function (a, b) { return (b.p.ks) - (a.p.ks); }).slice(0, 1400);

    var groups = [
      { key: 'GK', color: 'gold', label: 'Goalkeepers' },
      { key: 'DEF', color: 'sky', label: 'Defenders' },
      { key: 'MID', color: 'brand', label: 'Midfielders' },
      { key: 'FWD', color: 'coral', label: 'Forwards' }
    ];

    var html = '<div class="page-head"><div class="shell">' +
      crumb([{ label: 'Kestrel', href: '#/' }, { label: 'Discovery lab' }]) +
      '<div class="head-row"><div><h1>Find the shape<br>you are looking for.</h1><p class="sub">Plot any two metrics against each other. The lab filters the full database live, surfaces the quadrant leaders and lets you jump straight into a profile.</p></div>' +
      '<div class="head-actions"><span class="chip"><span class="dot"></span>' + U.num(pool.length) + ' players in scope</span></div></div></div></div>' +
      '<div class="filter-bar"><div class="shell"><div class="filter-row">' +
      '<div class="field"><label>X axis</label><select class="select" id="dX">' + METRICS.map(function (m) { return '<option value="' + m[0] + '"' + (m[0] === xk ? ' selected' : '') + '>' + m[1] + '</option>'; }).join('') + '</select></div>' +
      '<div class="field"><label>Y axis</label><select class="select" id="dY">' + METRICS.map(function (m) { return '<option value="' + m[0] + '"' + (m[0] === yk ? ' selected' : '') + '>' + m[1] + '</option>'; }).join('') + '</select></div>' +
      '<div class="field"><label>Position</label><select class="select" id="dPos"><option value="">All</option>' +
      ['GK', 'DEF', 'MID', 'FWD'].map(function (g) { return '<option value="' + g + '"' + (g === pos ? ' selected' : '') + '>' + g + '</option>'; }).join('') + '</select></div>' +
      '<div class="field"><label>Competition</label><select class="select" id="dLeague"><option value="">All</option>' +
      KD.leagues.map(function (l) { return '<option value="' + l.id + '"' + (String(l.id) === String(league) ? ' selected' : '') + '>' + U.esc(l.short) + '</option>'; }).join('') + '</select></div>' +
      '<div class="field" style="max-width:110px"><label>Max age</label><input class="input" id="dAge" type="number" min="15" max="42" value="' + U.esc(ageMax) + '" placeholder="—"></div>' +
      '<div class="field"><label>Minutes</label><select class="select" id="dMin">' +
      [['0', 'Any'], ['300', '300+'], ['600', '600+'], ['900', '900+']].map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === minMin ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></div>' +
      '</div></div></div>' +
      '<div class="shell" style="padding-top:24px"><div class="card" data-reveal><div class="card-head"><div><h3>' + mx[1] + ' vs ' + my[1] + '</h3><span class="dim" style="font-size:10.5px">Portraits mark the 20 highest ' + my[1] + ' points · every dot stays interactive · hover for the player card</span></div>' +
      '<div style="display:flex;gap:12px;flex-wrap:wrap">' + groups.map(function (g) { return '<span style="display:inline-flex;align-items:center;gap:6px;font-size:10px;color:var(--muted)"><i style="width:7px;height:7px;border-radius:50%;background:' + g.color + '"></i>' + g.label + '</span>'; }).join('') + '</div></div>' +
      '<div class="scatter-wrap"><canvas id="scatter"></canvas><div class="scatter-tip" id="scatterTip"></div></div></div>' +
      '<div class="grid g4" id="quadrants" style="margin-top:20px"></div>' +
      '<div class="section" style="padding-top:38px"><div class="section-head"><div><div class="eyebrow">Leaders in scope</div><h2>Top by ' + my[1] + '</h2></div></div>' +
      '<div class="card"><div style="display:grid;grid-template-columns:repeat(2,1fr);gap:0 12px;padding:10px 12px" id="dTop"></div></div></div>' +
      '</div>';

    return {
      title: 'Discovery lab', html: html,
      mount: function (root) {
        var tip = U.$('#scatterTip', root);
        global.KChart.scatter(U.$('#scatter', root), {
          points: pts, groups: groups, xKey: xk, yKey: yk,
 avatarLimit: 20, avatarBy: 'y',
          xLabel: mx[1], yLabel: my[1],
          xFmt: mx[3], yFmt: my[3],
          onHover: function (pt, ev) {
            if (!pt) { tip.classList.remove('on'); return; }
            tip.classList.add('on');
            tip.innerHTML = '<div class="tp"><img src="' + KD.photo(pt.p) + '" alt="" onerror="this.style.display=\'none\'">' +
 '<div><div class="n">' + U.esc(pt.p.n) + '</div><div class="m">' + U.esc(KD.team(pt.p.t).short) + ' · ' + pt.p.pos + ' · ' + pt.p.age + 'y</div>' +
 '<div class="mono" style="font-size:10px">Kestrel score <b>' + pt.p.ks + '</b></div></div></div>' +
 '<div class="mono" style="font-size:10px">' + mx[1] + ': <b>' + mx[3](pt.x) + '</b><br>' + my[1] + ': <b>' + my[3](pt.y) + '</b></div>' +
 '<div class="mono" style="font-size:9.5px;color:var(--muted);margin-top:4px">Click for the full profile</div>';
 var wrap = tip.parentElement;
 var tw = tip.offsetWidth || 220;
 var left = Math.max(tw / 2 + 8, Math.min(wrap.clientWidth - tw / 2 - 8, ev.offsetX));
 tip.classList.toggle('is-below', ev.offsetY < 165);
 tip.style.left = left + 'px';
 tip.style.top = ev.offsetY + 'px';
            tip.style.top = ev.offsetY + 'px';
          },
          onClick: function (pt) { location.hash = '/player/' + pt.p.id; }
        });

        /* quadrant analytics */
        var xs = pts.map(function (o) { return o.x; }).sort(function (a, b) { return a - b; });
        var ys = pts.map(function (o) { return o.y; }).sort(function (a, b) { return a - b; });
        var medX = xs.length ? xs[Math.floor(xs.length / 2)] : 0;
        var medY = ys.length ? ys[Math.floor(ys.length / 2)] : 0;
        var quads = [
          { k: 'Elite both', cond: function (o) { return o.x >= medX && o.y >= medY; }, cls: 'brand' },
          { k: my[1] + ' specialists', cond: function (o) { return o.x < medX && o.y >= medY; }, cls: 'sky' },
          { k: mx[1] + ' specialists', cond: function (o) { return o.x >= medX && o.y < medY; }, cls: 'gold' },
          { k: 'Below median', cond: function (o) { return o.x < medX && o.y < medY; }, cls: 'muted' }
        ];
        U.$('#quadrants', root).innerHTML = quads.map(function (qd) {
          var list = pts.filter(qd.cond);
          list.sort(function (a, b) { return b.p.ks - a.p.ks; });
          var top = list[0];
          return '<div class="quad-card" data-reveal><div class="eyebrow no-rule">' + qd.k + '</div>' +
            '<div class="quad-val">' + list.length + '<span>players</span></div>' +
            (top ? '<a class="quad-top" href="#/player/' + top.p.id + '">' + UI.photo(top.p, 'face') + '<div><div class="nm">' + U.esc(top.p.n) + '</div><div class="mt">' + U.esc(KD.team(top.p.t).short) + ' · KS ' + top.p.ks + '</div></div></a>' : '<div class="dim" style="font-size:11px;margin-top:10px">No players</div>') +
            '</div>';
        }).join('');

        var sorted = pts.slice().sort(function (a, b) { return b.y - a.y; }).slice(0, 10);
        U.$('#dTop', root).innerHTML = sorted.map(function (o, i) {
          return '<a class="prow" href="#/player/' + o.p.id + '"><span class="rank">' + (i + 1) + '</span>' + UI.photo(o.p, 'face') +
            '<div style="min-width:0"><div class="nm">' + U.esc(o.p.n) + '</div><div class="mt">' + U.esc(KD.team(o.p.t).short) + ' · ' + o.p.pos + ' · ' + o.p.age + 'y</div></div>' +
            '<div class="end"><b>' + my[3](o.y) + '</b><span>' + my[1] + '</span></div></a>';
        }).join('');

        function nav(k, v) {
          var params = new URLSearchParams(location.hash.split('?')[1] || '');
          if (v) params.set(k, v); else params.delete(k);
          location.hash = '/discover?' + params.toString();
        }
        U.$('#dX', root).addEventListener('change', function (e) { nav('x', e.target.value); });
        U.$('#dY', root).addEventListener('change', function (e) { nav('y', e.target.value); });
        U.$('#dPos', root).addEventListener('change', function (e) { nav('pos', e.target.value); });
        U.$('#dLeague', root).addEventListener('change', function (e) { nav('league', e.target.value); });
        U.$('#dMin', root).addEventListener('change', function (e) { nav('minMin', e.target.value); });
        U.$('#dAge', root).addEventListener('change', function (e) { nav('ageMax', e.target.value); });
      }
    };
  };
})(window);
