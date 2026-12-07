/* ==========================================================================
   KESTREL — runtime database, derived models
   ========================================================================== */
(function (global) {
  'use strict';
  var U = global.KIT;
  var D = { ready: false };

  D.init = function () {
    if (D.ready) return D;
    var raw = global.KDB || {};
    D.meta = raw.meta || {};
    D.leagues = raw.leagues || [];
    D.teams = raw.teams || [];
    D.players = raw.players || [];
    D.fixtures = raw.fixtures || [];
    D.leaders = raw.leaders || {};
    D.nations = raw.nations || {};

    /* Archive overlay: the OpenFootball layer refreshes scores without
       rewriting the main dataset, so a published result reaches the UI the
       next time the page loads. Only known fixtures are patched. */
    var overlay = global.KDO || null;
    D.overlay = overlay ? { generated: overlay.generated, updated: overlay.updated || 0, scanned: overlay.scanned || 0, leagues: overlay.leagues || {} } : null;
    if (overlay && overlay.fixtures) {
      var patched = 0;
      D.fixtures.forEach(function (f) {
        var p = overlay.fixtures[f.id];
        if (!p) return;
        if (p.hg != null) { f.hg = p.hg; f.ag = p.ag; f.fin = true; }
        if (p.ts) { f.ts = p.ts; f.d = String(p.ts).slice(0, 10); }
        if (p.void) f.void = true;
        f.src = f.src || 'fotmob';
        patched++;
      });
      D.overlay.patched = patched;
    }

    var assetV = D.meta.v || '1';
    D.teams.forEach(function (t) { if (t.logo && t.logo.indexOf('?') < 0) t.logo += '?v=' + assetV; });
    D.leagues.forEach(function (l) { if (l.logo && l.logo.indexOf('?') < 0) l.logo += '?v=' + assetV; });

    D.leagueById = {};
    D.teamById = {};
    D.playerById = {};
    D.fixtureById = {};
    D.playersByTeam = {};
    D.playersByLeague = {};
    D.fixturesByLeague = {};
    D.fixturesByTeam = {};

    D.leagues.forEach(function (l) {
      if (l.id === 63) { l.name = 'Russian Premier League'; l.short = 'Russian PL'; }
      D.leagueById[l.id] = l;
    });
    D.fixtures.forEach(function (f) { D.fixtureById[f.id] = f; });
    D.teams.forEach(function (t) {
      D.teamById[t.id] = t;
      D.playersByTeam[t.id] = [];
      D.fixturesByTeam[t.id] = [];
    });
    D.players.forEach(function (p) {
      D.playerById[p.id] = p;
      if (D.playersByTeam[p.t]) D.playersByTeam[p.t].push(p);
      if (!D.playersByLeague[p.l]) D.playersByLeague[p.l] = [];
      D.playersByLeague[p.l].push(p);
    });
    D.fixtures.forEach(function (f) {
      if (!D.fixturesByLeague[f.l]) D.fixturesByLeague[f.l] = [];
      D.fixturesByLeague[f.l].push(f);
      if (D.fixturesByTeam[f.h]) D.fixturesByTeam[f.h].push(f);
      if (D.fixturesByTeam[f.a]) D.fixturesByTeam[f.a].push(f);
    });

    var today = new Date().toISOString().slice(0, 10);

    /* form from results */
    D.formByTeam = {};
    D.recordByTeam = {};
    Object.keys(D.fixturesByTeam).forEach(function (tid) {
      var games = D.fixturesByTeam[tid].filter(function (f) { return f.fin && f.hg != null; })
        .sort(function (a, b) { return a.d < b.d ? 1 : -1; });
      var form = '', rec = { w: 0, d: 0, l: 0 };
      games.slice(0, 5).forEach(function (f) {
        var home = Number(f.h) === Number(tid);
        var gf = home ? f.hg : f.ag, ga = home ? f.ag : f.hg;
        if (gf > ga) { form += 'W'; rec.w++; }
        else if (gf === ga) { form += 'D'; rec.d++; }
        else { form += 'L'; rec.l++; }
      });
      D.formByTeam[tid] = form;
      D.recordByTeam[tid] = rec;
    });

    D.today = today;
    D.upcoming = D.fixtures.filter(function (f) { return !f.fin && f.d >= today; })
      .sort(function (a, b) { return a.d < b.d ? -1 : 1; });
    D.recent = D.fixtures.filter(function (f) { return f.fin; })
      .sort(function (a, b) { return a.d < b.d ? 1 : -1; });
    D.nextByTeam = {};
    D.upcoming.forEach(function (f) {
      if (!D.nextByTeam[f.h]) D.nextByTeam[f.h] = f;
      if (!D.nextByTeam[f.a]) D.nextByTeam[f.a] = f;
    });

    /* sorted views */
    D.buildMedians();
    D.ranked = D.players.slice().sort(function (a, b) { return b.ks - a.ks; });
    D.u23 = D.ranked.filter(function (p) { return p.age <= 23; });
    D.valueGaps = D.players.filter(function (p) { return p.val != null && p.surplus > 0; })
      .sort(function (a, b) { return b.surplus - a.surplus; });
    D.topScorers = D.players.slice().sort(function (a, b) { return b.gl - a.gl; });
    D.byName = D.players.map(function (p) {
      return { p: p, k: (p.n + ' ' + p.natName + ' ' + (D.teamById[p.t] ? D.teamById[p.t].name : '')).toLowerCase() };
    });

    D.ready = true;
    return D;
  };

  D.photo = function (p) {
    var v = D.meta.v || 2;
    return 'img/player/' + (p.id || 0) + '.png?v=' + v;
  };
  D.team = function (id) { return D.teamById[id] || { id: id, name: 'Unknown', logo: '', short: '—' }; };
  D.league = function (id) { return D.leagueById[id] || { id: id, name: '—', logo: '', cc: '' }; };
  D.teamName = function (id) { return D.team(id).name; };

  D.table = function (leagueId) {
    var lg = D.leagueById[leagueId];
    if (!lg) return [];
    return lg.table.map(function (r) {
      var t = D.team(r.t);
      return {
        id: r.t, team: t, pl: r.pl, w: r.w, d: r.d, l: r.l, gf: r.gf, ga: r.ga,
        gd: (r.gf || 0) - (r.ga || 0), pts: r.pts, group: r.group || '',
        form: D.formByTeam[r.t] || '', ppg: r.pl ? r.pts / r.pl : 0
      };
    }).sort(function (a, b) {
      if (a.group || b.group) {
        var g = String(a.group).localeCompare(String(b.group));
        if (g) return g;
      }
      return b.pts - a.pts || b.gd - a.gd || b.gf - a.gf;
    });
  };

  D.search = function (q, limit) {
    q = String(q || '').trim().toLowerCase();
    if (!q) return [];
    var out = [];
    for (var i = 0; i < D.byName.length && out.length < (limit || 8); i++) {
      if (D.byName[i].k.indexOf(q) > -1) out.push(D.byName[i].p);
    }
    return out;
  };

  /* ---------- Poisson match model ---------- */
  function poisson(k, lambda) {
    var f = 1;
    for (var i = 2; i <= k; i++) f *= i;
    return Math.exp(-lambda) * Math.pow(lambda, k) / f;
  }
  D.predict = function (homeId, awayId, leagueId) {
    var tbl = D.table(leagueId);
    var h = tbl.find(function (r) { return r.id === Number(homeId); });
    var a = tbl.find(function (r) { return r.id === Number(awayId); });
    if (!h || !a) return null;
    var matches = tbl.reduce(function (s, r) { return s + r.pl; }, 0) / 2;
    var goals = tbl.reduce(function (s, r) { return s + r.gf; }, 0);
    var avg = matches ? goals / matches / 2 : 1.35;
    var atkH = (h.gf / h.pl) / avg, defH = (h.ga / h.pl) / avg;
    var atkA = (a.gf / a.pl) / avg, defA = (a.ga / a.pl) / avg;
    var lh = U.clamp(avg * atkH * defA * 1.09, .25, 4.4);
    var la = U.clamp(avg * atkA * defH * .93, .2, 4.2);
    var p1 = 0, px = 0, p2 = 0, o25 = 0, btts = 0;
    var scores = [];
    for (var i = 0; i <= 8; i++) {
      for (var j = 0; j <= 8; j++) {
        var pr = poisson(i, lh) * poisson(j, la);
        if (i > j) p1 += pr; else if (i === j) px += pr; else p2 += pr;
        if (i + j > 2.5) o25 += pr;
        if (i > 0 && j > 0) btts += pr;
        scores.push({ s: i + '-' + j, p: pr });
      }
    }
    scores.sort(function (x, y) { return y.p - x.p; });
    var tot = p1 + px + p2;
    return {
      p1: p1 / tot, px: px / tot, p2: p2 / tot, over25: o25, btts: btts,
      xgH: lh, xgA: la, scores: scores.slice(0, 5),
      pick: p1 > p2 && p1 > px ? 'H' : p2 > px ? 'A' : 'D',
      conf: Math.round(Math.max(p1, px, p2) * 100)
    };
  };

  /* ---------- similarity ---------- */
  var VEC = ['go', 'as', 'xg', 'xa', 'sh', 'pa', 'pp', 'dr', 'tk', 'it', 'cl', 'rc', 'ae', 'du', 'pr', 'da'];
  function vec(p) { return VEC.map(function (k) { return (p.pct[k] || 0) / 100; }); }
  function cosine(a, b) {
    var d = 0, na = 0, nb = 0;
    for (var i = 0; i < a.length; i++) { d += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
    return d / (Math.sqrt(na) * Math.sqrt(nb) || 1);
  }
  D.similar = function (p, n) {
    var vp = vec(p);
    var pool = D.playersByLeague[p.l] && D.playersByLeague[p.l].length > 60
      ? D.playersByLeague[p.l].concat(D.playersByGroup ? [] : [])
      : D.players;
    /* same position group only, league first then global */
    var local = D.players.filter(function (x) {
      return x.g === p.g && x.id !== p.id && x.min >= 240;
    });
    var scored = local.map(function (x) {
      var sim = cosine(vp, vec(x));
      var agePen = Math.abs((x.age || 24) - p.age) * .006;
      return { p: x, s: sim - agePen };
    }).sort(function (a, b) { return b.s - a.s; });
    return scored.slice(0, n || 5).map(function (o) {
      return { p: o.p, match: Math.round(U.clamp(o.s * 100, 40, 99)) };
    });
  };

  /* ---------- positional medians (built after init) ---------- */
  D.medians = {};
  D.buildMedians = function () {
    ['GK', 'DEF', 'MID', 'FWD'].forEach(function (g) {
      var list = D.players.filter(function (p) { return p.g === g && p.min >= 300; });
      var m = {};
      ['go', 'as', 'xg', 'xa', 'sh', 'pa', 'pp', 'dr', 'tk', 'it', 'cl', 'rc', 'ae', 'du', 'pr', 'da'].forEach(function (k) {
        var arr = list.map(function (p) { return p.pct[k] || 0; }).sort(function (a, b) { return a - b; });
        m[k] = arr.length ? arr[Math.floor(arr.length / 2)] : 50;
      });
      D.medians[g] = m;
    });
  };

  D.leadersFor = function (leagueId) {
    var arr = D.leaders[leagueId] || [];
    return arr.filter(function (s) { return /scorer|assist|rating/i.test(s.header); }).slice(0, 3);
  };

  D.teamFixtures = function (tid, n) {
    var arr = D.fixturesByTeam[tid] || [];
    return {
      next: arr.filter(function (f) { return !f.fin && f.d >= D.today; }).sort(function (a, b) { return a.d < b.d ? -1 : 1; }).slice(0, n || 5),
      last: arr.filter(function (f) { return f.fin; }).sort(function (a, b) { return a.d < b.d ? 1 : -1; }).slice(0, n || 5)
    };
  };

  D.teamStats = function (tid) {
    var games = (D.fixturesByTeam[tid] || []).filter(function (f) { return f.fin && f.hg != null; });
    var s = { pl: games.length, gf: 0, ga: 0, btts: 0, over25: 0, cs: 0, fails: 0, hw: 0, aw: 0 };
    games.forEach(function (f) {
      var home = Number(f.h) === Number(tid);
      var gf = home ? f.hg : f.ag, ga = home ? f.ag : f.hg;
      s.gf += gf; s.ga += ga;
      if (gf > 0 && ga > 0) s.btts++;
      if (gf + ga > 2.5) s.over25++;
      if (ga === 0) s.cs++;
      if (gf === 0) s.fails++;
      if (gf > ga) home ? s.hw++ : s.aw++;
    });
    var n = s.pl || 1;
    s.bttsPct = s.btts / n * 100; s.over25Pct = s.over25 / n * 100;
    s.csPct = s.cs / n * 100; s.avgGf = s.gf / n; s.avgGa = s.ga / n;
    return s;
  };

  global.KD = D;
})(window);
