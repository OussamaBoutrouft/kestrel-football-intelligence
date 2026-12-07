/* ==========================================================================
   KESTREL — UI components
   ========================================================================== */
(function (global) {
  'use strict';
  var U = global.KIT, KD = global.KD;
  var UI = {};

  UI.nat = function (p) {
    return '<span class="badge" title="' + U.esc(p.natName || p.nat || '') + '">' + U.esc(p.nat || '—') + '</span>';
  };

  UI.photo = function (p, cls) {
    return U.img(KD.photo(p), cls || 'face', p.n, U.avatar(p.n, p.t));
  };

  UI.teamBadge = function (id, size, cls) {
    var t = KD.team(id);
    if (!t.logo) return U.img(U.avatar(t.name, t.id), cls || 'tlogo', t.name);
    return '<img class="' + (cls || 'tlogo') + '" src="' + t.logo + '" alt="' + U.esc(t.name) + '" width="' + (size || 22) + '" height="' + (size || 22) + '" loading="eager" decoding="async" ' +
      'onerror="this.onerror=null;this.src=\'' + U.avatar(t.name, t.id) + '\'">';
  };
  UI.leagueBadge = function (id, size, cls) {
    var l = KD.league(id);
    if (!l.logo) return '';
    return '<img class="' + (cls || 'llogo') + '" src="' + l.logo + '" alt="' + U.esc(l.name) + '" width="' + (size || 26) + '" height="' + (size || 26) + '" loading="eager" decoding="async">';
  };

  UI.formPills = function (str, max) {
    if (!str) return '<span class="dim" style="font-size:10px">—</span>';
    return str.slice(0, max || 5).split('').map(function (c) {
      return '<span class="form-pill ' + c.toLowerCase() + '">' + c + '</span>';
    }).join('');
  };

  UI.ring = function (value, size) {
    size = size || 130;
    var r = size / 2 - 8;
    var c = 2 * Math.PI * r;
    var off = c - (U.clamp(value, 0, 100) / 100) * c;
    return '<div class="ring" style="width:' + size + 'px;height:' + size + 'px">' +
      '<svg width="' + size + '" height="' + size + '" viewBox="0 0 ' + size + ' ' + size + '">' +
      '<circle cx="' + size / 2 + '" cy="' + size / 2 + '" r="' + r + '" fill="none" stroke="var(--surface-3)" stroke-width="7"/>' +
      '<circle class="ring-fill" cx="' + size / 2 + '" cy="' + size / 2 + '" r="' + r + '" fill="none" stroke="var(--brand)" stroke-width="7" stroke-linecap="round" ' +
      'stroke-dasharray="' + c.toFixed(1) + '" style="--c:' + c.toFixed(1) + ';--t:' + off.toFixed(1) + ';stroke-dashoffset:' + off.toFixed(1) + '"/>' +
      '</svg>' +
      '<div class="val"><div><b>' + Math.round(value) + '</b><span>KESTREL</span></div></div></div>';
  };

  UI.kpi = function (k, v, d, extra) {
    return '<div class="kpi"><div class="k">' + k + '</div><div class="v">' + v + (extra || '') + '</div>' + (d ? '<div class="d">' + d + '</div>' : '') + '</div>';
  };

  UI.sectionHead = function (o) {
    return '<div class="section-head" data-reveal>' +
      '<div><div class="eyebrow">' + o.eyebrow + '</div><h2>' + o.title + '</h2>' +
      (o.sub ? '<p>' + o.sub + '</p>' : '') + '</div>' +
      (o.link ? '<a class="link-more" href="' + o.link + '">' + (o.linkText || 'View all') + ' ' + U.icon('arrowUpRight', 13) + '</a>' : '') +
      '</div>';
  };

  UI.pcard = function (p, o) {
    o = o || {};
    var team = KD.team(p.t);
    var gxa = (p.st.xg90 || 0) + (p.st.xa90 || 0);
    var saved = UI.isSaved(p.id);
    return '<article class="pcard" data-reveal style="--i:' + (o.i || 0) + '">' +
      '<a class="pcard-media" href="#/player/' + p.id + '" aria-label="' + U.esc(p.n) + '">' +
      '<span class="pcard-score">' + U.icon('bolt', 11) + ' <b>' + p.ks + '</b></span>' +
      (p.age <= 21 ? '<span class="pcard-badge badge badge-brand">U21</span>' : p.pot - p.ks >= 12 ? '<span class="pcard-badge badge badge-sky">High ceiling</span>' : '') +
      UI.photo(p, 'face') +
      (team.logo ? '<img class="pcard-logo" src="' + team.logo + '" alt="" loading="lazy">' : '') +
      '</a>' +
      '<div class="pcard-body">' +
      '<a class="pcard-name" href="#/player/' + p.id + '">' + U.esc(p.n) + '</a>' +
      '<div class="pcard-meta"><span>' + U.esc(team.short || team.name) + '</span><span>·</span><span>' + p.pos + '</span><span>·</span><span>' + p.age + 'y</span></div>' +
      '<div class="pcard-stats">' +
      '<div><b>' + p.gl + '</b><span>Goals</span></div>' +
      '<div><b>' + p.as + '</b><span>Assists</span></div>' +
      '<div><b>' + gxa.toFixed(2) + '</b><span>xG+A/90</span></div>' +
      '</div>' +
      '<div class="pcard-tools">' +
      '<button class="mini-btn' + (saved ? ' on' : '') + '" data-save="' + p.id + '" title="Shortlist">' + U.icon('star', 13) + '</button>' +
      '<button class="mini-btn" data-cmp="' + p.id + '" title="Compare">' + U.icon('layers', 13) + '</button>' +
      '<span class="pcard-arch">' + U.esc(p.arch) + '</span>' +
      '</div>' +
      '</div></article>';
  };

  UI.prow = function (p, rank, metric) {
    var team = KD.team(p.t);
    var val = metric === 'val' ? U.money(p.val) : metric === 'pot' ? p.pot : p.gl + 'G ' + p.as + 'A';
    return '<a class="prow" href="#/player/' + p.id + '">' +
      (rank ? '<span class="rank">' + String(rank).padStart(2, '0') + '</span>' : '') +
      UI.photo(p, 'face') +
      '<div style="min-width:0"><div class="nm">' + U.esc(p.n) + '</div>' +
      '<div class="mt">' + U.esc(team.short) + ' · ' + p.pos + ' · ' + p.age + 'y</div></div>' +
      '<div class="end"><b>' + val + '</b><span>' + (metric === 'val' ? 'Value' : metric === 'pot' ? 'Potential' : 'Season') + '</span></div>' +
      '</a>';
  };

  UI.statCell = function (k, v, s) {
    return '<div class="stat-cell"><div class="k">' + k + '</div><div class="v">' + v + '</div>' + (s ? '<div class="s">' + s + '</div>' : '') + '</div>';
  };

  UI.pctRow = function (label, v, raw) {
    return '<div class="pct-row"><span class="lbl">' + label + '</span>' +
      '<span class="pct-track"><i class="pct-fill" data-w="' + U.clamp(v, 0, 100) + '" style="width:0"></i></span>' +
      '<span class="v">' + (raw != null ? raw : v) + '</span></div>';
  };

  UI.matchCard = function (f, o) {
    o = o || {};
    var lg = KD.league(f.l);
    var h = KD.team(f.h), a = KD.team(f.a);
    var time = f.ts ? new Date(f.ts).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '—';
    var live = !!f.live;
    var pred = o.pred || KD.predict(f.h, f.a, f.l);
    var bar = pred ? '<div class="prob-bar"><i class="h" style="width:' + (pred.p1 * 100).toFixed(1) + '%"></i>' +
      '<i class="d" style="width:' + (pred.px * 100).toFixed(1) + '%"></i>' +
      '<i class="a" style="width:' + (pred.p2 * 100).toFixed(1) + '%"></i></div>' +
      '<div class="prob-legend"><span class="h">1 <b>' + Math.round(pred.p1 * 100) + '%</b></span>' +
      '<span>X <b>' + Math.round(pred.px * 100) + '%</b></span>' +
      '<span class="a">2 <b>' + Math.round(pred.p2 * 100) + '%</b></span></div>' : '';
    if (f.fin && f.hg != null) {
      bar = '<div class="match-score"><b>' + f.hg + '</b><span>–</span><b>' + f.ag + '</b></div>';
    }
    if (live) {
      bar = '<div class="match-score live-score"><b>' + (f.hg == null ? 0 : f.hg) + '</b><span>:</span><b>' + (f.ag == null ? 0 : f.ag) + '</b></div>';
    }
    return '<div class="card hoverlift match-card' + (live ? ' is-live' : '') + '" data-reveal style="--i:' + (o.i || 0) + '">' +
      '<div class="match-top"><span>' + U.esc(lg.short) + '</span><span>' + (live ? '<span class="match-live"><i></i>' + U.esc(f.minute || 'LIVE') + '</span>' : U.date(f.d) + ' · ' + time) + '</span></div>' +
      '<div class="match-teams">' +
      '<a class="match-side" href="#/team/' + h.id + '">' + UI.teamBadge(h.id, 26) + '<span class="nm">' + U.esc(h.short) + '</span></a>' +
      '<div class="match-time">' + (live ? 'LIVE' : f.fin ? 'FT' : 'vs') + '</div>' +
      '<a class="match-side away" href="#/team/' + a.id + '"><span class="nm">' + U.esc(a.short) + '</span>' + UI.teamBadge(a.id, 26) + '</a>' +
      '</div>' + bar + '</div>';
  };

  UI.liveBand = function (list, extra) {
    list = (list || []).filter(function (f) { return f && f.live; });
    /* Matches carried by the public feed but absent from the indexed fixture
       list (playoff ties) are rendered with the same shape. */
    (extra || []).forEach(function (m) {
      if (!m || m.state !== 'live') return;
      list.push({
        id: m.id, l: m.l, live: true, minute: m.minute || '',
        h: m.h && m.h.id, a: m.a && m.a.id,
        hg: m.h ? m.h.score : null, ag: m.a ? m.a.score : null
      });
    });
    list = list.slice(0, 5);
    if (!list.length) return '';
    return '<div class="live-band" data-live-band><div class="live-band-head"><div class="live-band-label"><span class="live-dot"></span><b>Live now</b><span class="badge">' + list.length + ' in play</span></div>' +
      '<a class="live-band-link" href="#/live">Live centre ' + U.icon('arrowUpRight', 13) + '</a></div>' +
      '<div class="live-band-track">' + list.map(function (f) {
        var h = KD.teamById[f.h] || KD.team(f.h), a = KD.teamById[f.a] || KD.team(f.a), lg = KD.leagueById[f.l] || KD.league(f.l);
        return '<a class="live-mini" href="#/live"><div class="lm-top"><span class="lm-lg">' + U.esc((lg && lg.short) || '') + '</span><em>' + U.esc(f.minute || 'LIVE') + '</em></div>' +
          '<div class="lm-line"><span class="lm-team">' + UI.teamBadge(h.id, 18) + U.esc(h.short) + '</span><b>' + (f.hg == null ? 0 : f.hg) + '</b></div>' +
          '<div class="lm-line"><span class="lm-team">' + UI.teamBadge(a.id, 18) + U.esc(a.short) + '</span><b>' + (f.ag == null ? 0 : f.ag) + '</b></div></a>';
      }).join('') + '</div></div>';
  };

  UI.tabs = function (items, active, id) {
    return '<div class="tabs" id="' + (id || 'tabs') + '">' + items.map(function (t) {
      return '<button data-tab="' + t.k + '" class="' + (t.k === active ? 'on' : '') + '">' + t.label + '</button>';
    }).join('') + '</div>';
  };

  UI.empty = function (title, text) {
    return '<div class="empty"><div style="font-size:26px;margin-bottom:8px;opacity:.35">' + U.icon('search', 30) + '</div><b>' + title + '</b>' + (text || '') + '</div>';
  };

  UI.skeleton = function (n) {
    var out = '';
    for (var i = 0; i < (n || 4); i++) out += '<div class="pcard" style="height:330px"><div class="sk" style="height:218px;border-radius:0"></div><div class="pcard-body"><div class="sk" style="height:14px;width:60%"></div><div class="sk" style="height:10px;width:40%;margin-top:8px"></div></div></div>';
    return out;
  };

  /* ---------------- shortlist / compare state ---------------- */
  UI.lists = function () {
    var l = U.store.get('lists', null);
    if (!l || !l.length) {
      l = [{ id: 'default', name: 'My shortlist', players: [] }];
      U.store.set('lists', l);
    }
    return l;
  };
  UI.saveLists = function (l) { U.store.set('lists', l); };
  UI.isSaved = function (pid) {
    return UI.lists().some(function (l) {
      return l.players.some(function (x) { return String(x) === String(pid); });
    });
  };
  UI.addTo = function (pid, listId) {
    pid = Number(pid) || pid;
    var l = UI.lists();
    var target = l.find(function (x) { return x.id === (listId || 'default'); }) || l[0];
    if (!target.players.some(function (x) { return x === pid; })) {
      target.players.unshift(pid);
      UI.saveLists(l);
      U.toast('Added to ' + target.name);
    } else {
      target.players = target.players.filter(function (x) { return x !== pid; });
      UI.saveLists(l);
      U.toast('Removed from ' + target.name);
    }
    UI.syncSaveButtons(pid);
  };
  UI.syncSaveButtons = function (pid) {
    var on = UI.isSaved(pid);
    U.$$('[data-save="' + pid + '"]').forEach(function (b) { b.classList.toggle('on', on); });
  };

  UI.compare = function () { return U.store.get('compare', []); };
  UI.toggleCompare = function (pid) {
    var c = UI.compare();
    if (c.indexOf(pid) > -1) c = c.filter(function (x) { return x !== pid; });
    else {
      if (c.length >= 4) { U.toast('Compare holds up to 4 players', 'partial'); return; }
      c.push(pid);
    }
    U.store.set('compare', c);
    UI.renderTray();
    U.$$('[data-cmp="' + pid + '"]').forEach(function (b) { b.classList.toggle('on', c.indexOf(pid) > -1); });
  };
  UI.renderTray = function () {
    var c = UI.compare();
    var root = U.$('#tray-root');
    if (!root) return;
    document.body.classList.toggle('tray-open', c.length > 0);
    if (!c.length) { root.innerHTML = ''; return; }
    var faces = c.map(function (id) {
      var p = KD.playerById[id];
      if (!p) return '';
      return '<a href="#/player/' + id + '" title="' + U.esc(p.n) + '"><img src="' + KD.photo(p) + '" alt="' + U.esc(p.n) + '" onerror="this.src=\'' + U.avatar(p.n, p.t) + '\'"></a>';
    }).join('');
    root.innerHTML = '<div class="tray"><div class="tray-inner"><div class="tray-faces">' + faces +
      '<span class="tray-count">' + c.length + '/4</span></div>' +
      '<button class="btn btn-ghost btn-sm" data-tray-clear>Clear</button>' +
      '<a class="btn btn-brand btn-sm" href="#/compare">Compare ' + U.icon('arrow', 14) + '</a></div></div>';
  };

  UI.initDelegation = function () {
    document.addEventListener('click', function (e) {
      var save = e.target.closest('[data-save]');
      if (save) { e.preventDefault(); UI.addTo(Number(save.getAttribute('data-save'))); return; }
      var cmp = e.target.closest('[data-cmp]');
      if (cmp) { e.preventDefault(); UI.toggleCompare(Number(cmp.getAttribute('data-cmp'))); return; }
      var clr = e.target.closest('[data-tray-clear]');
      if (clr) { U.store.set('compare', []); UI.renderTray(); U.$$('[data-cmp].on').forEach(function (b) { b.classList.remove('on'); }); }
    });
  };

  /* small helpers */
  UI.flagOrNat = function (p) { return UI.nat(p); };
  UI.posColor = function (g) {
    return g === 'GK' ? 'var(--gold)' : g === 'DEF' ? 'var(--sky)' : g === 'MID' ? 'var(--brand)' : 'var(--coral)';
  };

  global.KUI = UI;
})(window);
