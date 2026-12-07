/* ==========================================================================
   KESTREL — application shell, router, palette, theme
   ========================================================================== */
(function (global) {
  'use strict';
  var U = global.KIT;
  var KD = global.KD;
  var App = {};

  var ROUTES = [
    { re: /^\/?$/, key: 'home' },
    { re: /^\/competitions$/, key: 'competitions' },
    { re: /^\/competitions\/new$/, key: 'competitionsNew' },
    { re: /^\/league\/(\d+)$/, key: 'league' },
    { re: /^\/team\/(\d+)$/, key: 'team' },
    { re: /^\/fixtures$/, key: 'fixtures' },
    { re: /^\/players$/, key: 'players' },
    { re: /^\/player\/(\d+)$/, key: 'player' },
    { re: /^\/compare$/, key: 'compare' },
    { re: /^\/discover$/, key: 'discover' },
    { re: /^\/predictions$/, key: 'predictions' },
    { re: /^\/trends$/, key: 'trends' },
    { re: /^\/shortlist$/, key: 'shortlist' },
    { re: /^\/reports(?:\/(\d+))?$/, key: 'reports' },
    { re: /^\/builder$/, key: 'builder' },
    { re: /^\/copilot$/, key: 'copilot' },
    { re: /^\/live$/, key: 'live' },
    { re: /^\/world$/, key: 'world' },
    { re: /^\/analytics$/, key: 'analytics' },
    { re: /^\/ai$/, key: 'ai' },
    { re: /^\/pricing$/, key: 'pricing' },
    { re: /^\/account$/, key: 'account' },
    { re: /^\/apps$/, key: 'apps' },
    { re: /^\/ops$/, key: 'ops' },
    { re: /^\/admin$/, key: 'ops' }
  ];

  var NAV_MAP = {
    home: 'home', competitions: 'competitions', competitionsNew: 'competitions', league: 'competitions', team: 'competitions',
    fixtures: 'competitions', players: 'players', player: 'players', compare: 'players',
    discover: 'discover', predictions: 'predictions', live: 'live', world: 'live',
    analytics: 'analytics', ai: 'ai', account: 'account'
  };

  var TITLES = {
    home: 'Football Intelligence', competitions: 'Competitions', competitionsNew: 'Competition workspace', league: 'Competition',
    team: 'Club', fixtures: 'Fixtures', players: 'Player Database', player: 'Player Profile',
    compare: 'Comparison', discover: 'Discovery Lab', predictions: 'Match Predictions',
    trends: 'Match Trends', shortlist: 'Shortlists', reports: 'Scout Reports',
    builder: 'XI Builder', copilot: 'Scout Copilot', live: 'Live Centre', world: 'World Coverage',
    analytics: 'Intelligence Lab', ai: 'AI Scout', pricing: 'Pricing', apps: 'Kestrel Mobile',
    account: 'Account', ops: 'Operations'
  };

  App.parse = function () {
    var raw = location.hash.replace(/^#/, '') || '/';
    var qi = raw.indexOf('?');
    var path = qi > -1 ? raw.slice(0, qi) : raw;
    var q = new URLSearchParams(qi > -1 ? raw.slice(qi + 1) : '');
    return { path: path, q: q };
  };

  App.go = function (hash, replace) {
    if (replace) history.replaceState(null, '', '#' + hash.replace(/^#/, ''));
    else location.hash = hash.replace(/^#/, '');
  };

  function resolve(path) {
    for (var i = 0; i < ROUTES.length; i++) {
      var m = path.match(ROUTES[i].re);
      if (m) return { key: ROUTES[i].key, args: m.slice(1) };
    }
    return null;
  }

  var LOCKED = { players: 1, player: 1, compare: 1, discover: 1, predictions: 1, trends: 1, shortlist: 1, reports: 1, builder: 1, copilot: 1, live: 1, analytics: 1, ai: 1 };
  function locked(key) { return !!LOCKED[key]; }

  App.render = function () {
    var p = App.parse();
    var r = resolve(p.path);
    var view = U.$('#view');
    if (!r || !global.KV || !global.KV[r.key]) {
      view.innerHTML = '<div class="page-head"><div class="shell"><h1>Page not found</h1><p class="sub">That route does not exist. Head back to the home page.</p><div style="margin-top:20px"><a class="btn btn-brand" href="#/">Back home</a></div></div></div>';
      return;
    }
    if (locked(r.key) && (!global.KB || !global.KB.isPremium())) {
      view.innerHTML = '<div class="shell" style="padding-top:44px">' + global.KB.paywall(
        'The workbench opens with a plan.',
        'Player intelligence, live models, AI Scout, the Intelligence Lab, reports and shortlists are available to members. Choose a plan to unlock your account.'
      ) + '</div>';
      document.title = 'Membership — Kestrel';
      App.current = r.key;
      window.scrollTo({ top: 0, behavior: 'instant' in document.documentElement.style ? 'instant' : 'auto' });
      return;
    }
    var mod = global.KV[r.key]({ args: r.args, q: p.q, key: r.key });
    view.innerHTML = mod.html || '';
    view.classList.remove('view-enter');
    void view.offsetWidth;
    view.classList.add('view-enter');
    if (mod.mount) {
      try { mod.mount(view); } catch (e) { console.error(e); }
    }
    global.KM.init(view);
    global.KUI.renderTray();

    var navKey = NAV_MAP[r.key] || '';
    U.$$('.nav [data-route], .mnav-panel [data-route]').forEach(function (a) {
      var on = a.getAttribute('data-route') === navKey;
      a.classList.toggle('active', on);
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    U.$('#toolsDrop') && U.$('#toolsDrop').classList.remove('open');

    var titleKeys = { home: 'title.home', competitions: 'title.competitions', players: 'title.players', player: 'title.player', account: 'title.account', pricing: 'title.pricing' };
    document.title = (mod.title || (titleKeys[r.key] ? U.t(titleKeys[r.key]) : TITLES[r.key]) || 'Kestrel') + ' — Kestrel';
    document.body.classList.toggle('ops-mode', r.key === 'ops');
    App.current = r.key;
    if (r.key !== 'ops' && r.key !== 'account' && global.fetch) {
      try { fetch('/api/track', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: p.path }) }); } catch (e) {}
    }
    U.$$('#mnav').forEach(function (m) { m.classList.remove('open'); });
    document.body.style.overflow = '';
    window.scrollTo({ top: 0, behavior: 'instant' in document.documentElement.style ? 'instant' : 'auto' });
    App.closePalette();
  };

  /* ---------------- loader ---------------- */
  function setLoader(p) {
    var b = U.$('#loaderBar');
    if (b) b.style.width = Math.round(p) + '%';
  }

  function loadChunks(progress) {
    return new Promise(function (resolve) {
      var files = global.KDB_FILES || [];
      if (global.KDB && !global.KDB.players) global.KDB.players = [];
      var meta = (global.KDB && global.KDB.meta) || {};
      var dataVersion = meta.v || meta.generated || '';
      var i = 0;
      if (!files.length) return resolve();
      (function next() {
        if (i >= files.length) return resolve();
        var s = document.createElement('script');
        var suffix = files[i] === 'global.js'
          ? '?v=global4'
          : (dataVersion ? '?v=' + encodeURIComponent(dataVersion) : '');
        s.src = 'assets/js/data/' + files[i] + (/\.js$/.test(files[i]) ? '' : '.js') + suffix;
        s.async = false;
        s.onload = s.onerror = function () { i++; progress(i / files.length); next(); };
        document.head.appendChild(s);
      })();
    });
  }

  /* ---------------- theme ---------------- */
  function applyTheme(t) {
    document.documentElement.setAttribute('data-theme', t);
    U.store.set('theme', t);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', t === 'light' ? '#f5f4ee' : '#07080a');
  }
  App.toggleTheme = function (origin) {
    var next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    if (global.KM && global.KM.themeTransition) {
      global.KM.themeTransition(function () { applyTheme(next); }, origin);
    } else applyTheme(next);
    U.toast(next === 'light' ? 'Light mode' : 'Dark mode');
    setTimeout(function () { window.dispatchEvent(new Event('kestrel:theme')); }, 30);
  };

  /* ---------------- navigation ---------------- */
  var MENU = [
    { grp: 'nav.groupExplore' },
    { href: '#/', label: 'nav.home' },
    { href: '#/competitions', label: 'nav.competitions' },
    { href: '#/players', label: 'nav.players' },
    { href: '#/discover', label: 'nav.discovery' },
    { href: '#/predictions', label: 'nav.predictions' },
    { href: '#/live', label: 'nav.live' },
    { href: '#/world', label: 'nav.world' },
    { grp: 'nav.groupWorkbench' },
    { href: '#/analytics', label: 'nav.analytics' },
    { href: '#/ai', label: 'nav.ai' },
    { href: '#/trends', label: 'nav.trends' },
    { href: '#/shortlist', label: 'nav.shortlist' },
    { href: '#/builder', label: 'nav.builder' },
    { href: '#/reports', label: 'nav.reports' },
    { href: '#/copilot', label: 'nav.copilot' },
    { grp: 'nav.groupMembership' },
    { href: '#/pricing', label: 'nav.pricing' },
    { href: '#/account', label: 'nav.myAccount' },
    { href: '#/apps', label: 'nav.mobile' }
  ];

  function initNav() {
    var mnav = U.$('#mnavLinks');
    if (mnav) {
      mnav.innerHTML = MENU.map(function (m) {
        if (m.grp) return '<div class="grp">' + U.esc(U.t(m.grp)) + '</div>';
        return '<a href="' + m.href + '" data-route="' + (m.href === '#/' ? 'home' : '') + '">' + U.esc(U.t(m.label)) + '</a>';
      }).join('');

      U.$$('#mnav [data-route]').forEach(function (a) {
        var href = a.getAttribute('href').replace('#', '');
        a.setAttribute('data-route', href === '/' ? 'home' : href.split('/')[1]);
      });
    }
    U.$('#menuBtn').addEventListener('click', function () {
      U.$('#mnav').classList.add('open');
      document.body.style.overflow = 'hidden';
    });
    U.$$('[data-mnav-close]').forEach(function (b) {
      b.addEventListener('click', function () {
        U.$('#mnav').classList.remove('open');
        document.body.style.overflow = '';
      });
    });

    var drop = U.$('#toolsDrop');
    if (drop) {
      drop.querySelector('button').addEventListener('click', function (e) {
        e.stopPropagation();
        drop.classList.toggle('open');
        this.setAttribute('aria-expanded', drop.classList.contains('open') ? 'true' : 'false');
      });
      document.addEventListener('click', function () { drop.classList.remove('open'); });
    }

    U.$('#themeBtn').addEventListener('click', function (e) {
      var r = this.getBoundingClientRect();
      App.toggleTheme({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
    });

    U.$$('[data-method]').forEach(function (b) { b.addEventListener('click', App.methodology); });
  }

  function footer() {
    var f = U.$('#footer');
    if (!f) return;
    f.innerHTML = '<div class="shell"><div class="footer-inner">' +
      '<div class="footer-brand"><a class="brand" href="#/">' + U.mark(32) + '<span class="brand-word">Kestrel<small>Football Intelligence</small></span></a>' +
      '<p class="brand-note">One decision surface for scouting, valuation and match modelling. Built on public competition data, made legible.</p>' +
      '<div class="footer-stores"><a class="store-mini" href="#/apps" aria-label="Kestrel on the App Store — join the beta"><svg viewBox="0 0 24 24" width="19" height="19" fill="currentColor"><path d="M16.7 12.8c0-2.4 2-3.6 2.1-3.7-1.1-1.6-2.9-1.8-3.5-1.9-1.5-.2-2.9.9-3.6.9-.8 0-1.9-.9-3.1-.9-1.6 0-3.1 1-4 2.4-1.7 3-.4 7.4 1.2 9.8.8 1.2 1.8 2.5 3.1 2.4 1.2-.1 1.7-.8 3.2-.8 1.5 0 1.9.8 3.2.8 1.3 0 2.2-1.2 3-2.4 1-1.4 1.4-2.8 1.4-2.9-.1 0-2.9-1.1-3-4.1zM14.3 5.2c.7-.8 1.2-2 1-3.2-1 .1-2.2.7-2.9 1.5-.7.8-1.3 2-1.1 3.2 1.2.1 2.3-.6 3-1.5z"/></svg><span><small>App Store</small><b>Join the beta</b></span></a>' +
      '<a class="store-mini" href="#/apps" aria-label="Kestrel on Google Play — join the beta"><svg viewBox="0 0 24 24" width="19" height="19" fill="currentColor"><path d="M3.6 2.4 14 12 3.6 21.6c-.3-.2-.5-.6-.5-1V3.4c0-.4.2-.8.5-1zm11.6 10.8 2.6 2.5-8.2 4.7 5.6-7.2zm2.6-2.5-2.6 2.5-5.6-7.2 8.2 4.7zM17.8 9l2.9 1.7c.7.4.7 1.4 0 1.8l-2.9 1.7-3-2.6 3-2.6z"/></svg><span><small>Google Play</small><b>Join the beta</b></span></a></div></div>' +
      '<div><h5>Product</h5><a href="#/players">Player database</a><a href="#/live">Live centre</a><a href="#/analytics">Intelligence Lab</a><a href="#/ai">AI Scout</a><a href="#/predictions">Match models</a></div>' +
      '<div><h5>Workbench</h5><a href="#/shortlist">Shortlists</a><a href="#/reports">Scout reports</a><a href="#/builder">XI builder</a><a href="#/compare">Compare players</a><a href="#/copilot">Scout copilot</a></div>' +
      '<div><h5>Kestrel</h5><a href="#/pricing">Plans & pricing</a><a href="#/apps">Mobile apps</a><a href="#/competitions">' + KD.leagues.length + ' competitions</a><a href="#/fixtures">' + U.num(KD.fixtures.length) + ' fixtures</a><button data-method style="padding:4px 0;color:var(--text-2);font-size:12.5px">Methodology</button><span style="display:block;padding:4px 0;color:var(--muted);font-size:12.5px">Season 2026/27</span></div>' +
      '</div><div class="footer-base"><span>© 2026 Kestrel Intelligence</span><span>' + U.num(KD.players.length) + ' players · ' + KD.teams.length + ' clubs · ' + KD.leagues.length + ' competitions</span><span>Data: public competition feeds</span></div></div>';
    U.$$('[data-method]', f).forEach(function (b) { b.addEventListener('click', App.methodology); });
  }

  /* ---------------- command palette ---------------- */
  var paletteOpen = false, sel = 0, results = [];

  App.openPalette = function () {
    paletteOpen = true;
    U.$('#cmdk').classList.add('open');
    var input = U.$('#cmdkInput');
    input.value = '';
    input.focus();
    document.body.style.overflow = 'hidden';
    renderPalette('');
  };
  App.closePalette = function () {
    paletteOpen = false;
    var c = U.$('#cmdk');
    if (c) c.classList.remove('open');
    if (c) document.body.style.overflow = '';
  };

  function renderPalette(q) {
    q = q.trim().toLowerCase();
    var out = [];
    var pages = [
      { t: 'Player database', s: 'Filter 15,000+ players', href: '#/players' },
      { t: 'Discovery lab', s: 'Two-axis scatter', href: '#/discover' },
      { t: 'Competitions', s: '20 leagues', href: '#/competitions' },
      { t: 'Match predictions', s: 'Poisson model', href: '#/predictions' },
      { t: 'Shortlists', s: 'Your saved players', href: '#/shortlist' },
      { t: 'XI builder', s: 'Build a formation', href: '#/builder' },
      { t: 'Scout reports', s: 'Printable dossiers', href: '#/reports' },
      { t: 'Scout copilot', s: 'Ask in plain English', href: '#/copilot' },
      { t: 'Methodology', s: 'How the models work', href: '#method' }
    ];
    pages.filter(function (p) { return !q || p.t.toLowerCase().indexOf(q) > -1 || p.s.toLowerCase().indexOf(q) > -1; })
      .slice(0, 4).forEach(function (p) { out.push({ t: p.t, s: p.s, href: p.href, kind: 'Page' }); });

    if (q) {
      KD.search(q, 7).forEach(function (p) {
        out.push({
          t: p.n, s: KD.team(p.t).name + ' · ' + p.pos + ' · ' + p.age + 'y',
          href: '#/player/' + p.id, img: KD.photo(p), kind: 'Player'
        });
      });
      KD.teams.filter(function (t) { return t.name.toLowerCase().indexOf(q) > -1; }).slice(0, 4).forEach(function (t) {
        out.push({ t: t.name, s: KD.league(t.l).name, href: '#/team/' + t.id, img: t.logo, kind: 'Club', sq: true });
      });
      KD.leagues.filter(function (l) { return l.name.toLowerCase().indexOf(q) > -1; }).slice(0, 3).forEach(function (l) {
        out.push({ t: l.name, s: l.cc + ' · ' + l.season, href: '#/league/' + l.id, img: l.logo, kind: 'League', sq: true });
      });
    }
    results = out;
    sel = 0;
    if (!out.length) {
      U.$('#cmdkResults').innerHTML = '<div class="empty" style="padding:30px"><b>No matches</b>Try a club, a player surname or a competition.</div>';
      return;
    }
    U.$('#cmdkResults').innerHTML = out.map(function (r, i) {
      return '<div class="cmdk-item ' + (i === 0 ? 'on' : '') + '" data-idx="' + i + '">' +
        (r.img ? '<img src="' + r.img + '" alt="" loading="lazy" style="' + (r.sq ? 'object-fit:contain;border-radius:6px' : '') + '" onerror="this.style.visibility=\'hidden\'">' : '<span style="width:26px;height:26px;display:grid;place-items:center;color:var(--muted)">' + U.icon('arrowUpRight', 14) + '</span>') +
        '<div><div class="t">' + U.esc(r.t) + '</div><div class="s">' + U.esc(r.s) + '</div></div>' +
        '<span class="k">' + r.kind + '</span></div>';
    }).join('');
    U.$$('#cmdkResults .cmdk-item').forEach(function (el) {
      el.addEventListener('click', function () { pick(Number(el.getAttribute('data-idx'))); });
      el.addEventListener('mouseenter', function () { setSel(Number(el.getAttribute('data-idx'))); });
    });
  }

  function setSel(i) {
    sel = U.clamp(i, 0, results.length - 1);
    U.$$('#cmdkResults .cmdk-item').forEach(function (el, k) { el.classList.toggle('on', k === sel); });
    var el = U.$$('#cmdkResults .cmdk-item')[sel];
    if (el) el.scrollIntoView({ block: 'nearest' });
  }

  function pick(i) {
    var r = results[i];
    if (!r) return;
    App.closePalette();
    if (r.href === '#method') return App.methodology();
    App.go(r.href);
  }

  function initPalette() {
    U.$('#searchBtn').addEventListener('click', App.openPalette);
    var input = U.$('#cmdkInput');
    input.addEventListener('input', U.debounce(function () { renderPalette(input.value); }, 120));
    input.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown') { e.preventDefault(); setSel(sel + 1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); setSel(sel - 1); }
      else if (e.key === 'Enter') { e.preventDefault(); pick(sel); }
      else if (e.key === 'Escape') { App.closePalette(); }
    });
    U.$$('[data-cmdk-close]').forEach(function (b) { b.addEventListener('click', App.closePalette); });

    document.addEventListener('keydown', function (e) {
      var tag = (document.activeElement && document.activeElement.tagName) || '';
      var typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        paletteOpen ? App.closePalette() : App.openPalette();
      } else if (e.key === '/' && !typing && !paletteOpen) {
        e.preventDefault(); App.openPalette();
      } else if (e.key === 'Escape') {
        if (paletteOpen) App.closePalette();
        else if (U.$('#modal-root').innerHTML) U.closeModal();
        else if (U.$('#mnav').classList.contains('open')) {
          U.$('#mnav').classList.remove('open'); document.body.style.overflow = '';
        }
      }
    });
  }

  /* ---------------- methodology ---------------- */
  App.methodology = function () {
    U.modal('<div class="modal-head"><div><div class="eyebrow">Transparency</div><h2 style="font-size:24px;letter-spacing:-.04em;margin-top:6px">How Kestrel works</h2></div>' +
      '<button class="icon-btn" data-close aria-label="Close">' + U.icon('close', 18) + '</button></div>' +
      '<div class="modal-body" style="font-size:13px;line-height:1.65;color:var(--text-2)">' +
      '<p>Kestrel ingests public competition data for <b>' + U.num(KD.players.length) + ' professional players</b> across ' + KD.leagues.length + ' leagues: squads, minutes, goals, assists, cards, ratings, market values, contracts, heights, preferred foot and fixture results. Player portraits, club crests and competition marks are cached locally from public image feeds.</p>' +
      '<h4 style="margin-top:18px;font-family:var(--font-mono);font-size:9.5px;letter-spacing:.16em;text-transform:uppercase;color:var(--muted)">Kestrel Score</h4>' +
      '<p>A 0–99 composite. Counting stats are normalised per 90, converted to percentile ranks inside a player’s position group, then weighted by role: attacking output, creation, progression, defensive work, duels and availability. Goalkeepers use a separate weighting. Scores are career-form indicators, not transfer advice.</p>' +
      '<h4 style="margin-top:18px;font-family:var(--font-mono);font-size:9.5px;letter-spacing:.16em;text-transform:uppercase;color:var(--muted)">Model value & surplus</h4>' +
      '<p>Model value anchors to the player’s market value where available, then adjusts for Kestrel Score, the age curve and a scoring premium. Surplus = model value − market value; a positive gap flags under-priced production. It is a screening signal, not a valuation opinion.</p>' +
      '<h4 style="margin-top:18px;font-family:var(--font-mono);font-size:9.5px;letter-spacing:.16em;text-transform:uppercase;color:var(--muted)">Match model</h4>' +
      '<p>Independent Poisson goals, calibrated on each league’s scoring environment and each side’s attack/defence rates, with a home adjustment. Outputs are 1X2, BTTS, over 2.5 and correct-score probabilities.</p>' +
      '<h4 style="margin-top:18px;font-family:var(--font-mono);font-size:9.5px;letter-spacing:.16em;text-transform:uppercase;color:var(--muted)">Honest limitations</h4>' +
      '<p>Advanced per-90 metrics (xG, xA, progressive actions, duels) are <b>model-estimated</b> where the public feed does not publish them per player; they are derived from position, output and minutes, and should be read as directional. Deep profiles (contract, value history) cover the top ~1,100 players. Always verify before acting.</p>' +
      '</div>');
    U.$$('#modal-root [data-close]').forEach(function (b) { b.addEventListener('click', U.closeModal); });
  };

  /* ---------------- dataset freshness ---------------- */
  function showDataNotice(nextVersion) {
    if (U.$('#dataNotice')) return;
    var el = document.createElement('button');
    el.id = 'dataNotice';
    el.className = 'data-notice';
    el.setAttribute('aria-live', 'polite');
    el.innerHTML = '<span class="data-notice-dot"></span><span><b>Fresh data is ready</b><small>New squads, values and results have landed.</small></span><span class="data-notice-act">Reload</span>';
    el.addEventListener('click', function () { location.reload(); });
    document.body.appendChild(el);
    el.dataset.version = nextVersion;
  }

  function watchData() {
    var meta = (global.KDB && global.KDB.meta) || {};
    var current = String(meta.v || meta.generated || '');
    var stopped = false;

    function check() {
      if (stopped || !global.fetch) return;
      fetch('/api/data-version', { cache: 'no-store' })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (j) {
          if (!j || !j.version) return;
          var next = String(j.version);
          if (!current) { current = next; return; }
          if (next !== current) {
            stopped = true;
            showDataNotice(next);
          }
        })
        .catch(function () {});
    }

    setTimeout(check, 8000);
    setInterval(check, 180000);
  }

  /* ---------------- boot ---------------- */
  async function boot() {
    setLoader(6);
    try {
      await loadChunks(function (p) { setLoader(6 + p * 60); });
    } catch (e) {}
    setLoader(72);
    if (!global.KDB || !global.KDB.players || !global.KDB.players.length) {
      U.$('#view').innerHTML = '<div class="page-head"><div class="shell"><h1>Data not loaded</h1><p class="sub">Run <code>node tools/scrape.js</code> to generate the dataset, then reload.</p></div></div>';
      U.$('#loader').classList.add('done');
      return;
    }
    KD.init();
    global.KLV && global.KLV.start();
    global.KB && global.KB.init();
    setLoader(84);
    global.KUI.initDelegation();
    initNav();
    initPalette();
    footer();
    global.KM.scroll();
    setLoader(94);
    if (!location.hash) history.replaceState(null, '', '#/');
    App.render();
    watchData();
    setLoader(100);
    setTimeout(function () {
      U.$('#loader').classList.add('done');
      document.body.classList.add('ready');
      setTimeout(function () { var l = U.$('#loader'); if (l) l.remove(); }, 700);
    }, 260);
  }

  global.addEventListener('hashchange', function () {
    if (global.KDB && global.KDB.players) App.render();
  });
  global.addEventListener('kestrel:access', function () {
    if (global.KB && global.KB.ready && locked(App.current)) App.render();
  });

  global.KAPP = App;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(window);
