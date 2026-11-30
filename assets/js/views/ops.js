/* ==========================================================================
   KESTREL — owner operations console (private route)
   ========================================================================== */
(function (global) {
  'use strict';
  var U = global.KIT, KV = global.KV = global.KV || {};
  var state = { data: null, tab: 'overview', waitlist: null, shell: false, filter: { q: '', platform: 'all', status: 'all' } };
  function root() { return U.$('#opsRoot'); }
  function esc(v) { return U.esc(v == null ? '' : String(v)); }
  function num(v) { return Number(v || 0).toLocaleString('en-GB'); }
  function money(v) { return '€' + num(v); }
  function date(v) {
    if (!v) return '—';
    return new Date(v).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  }
  function shortDate(v) { return new Date(v).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }); }
  function country(code) {
    if (!code || !/^[A-Z]{2}$/.test(code)) return 'Unknown';
    try { return new Intl.DisplayNames(['en'], { type: 'region' }).of(code) || code; } catch (e) { return code; }
  }
  function flag(code) {
    if (!code || !/^[A-Z]{2}$/.test(code)) return '·';
    return String.fromCodePoint.apply(null, code.split('').map(function (c) { return 127397 + c.charCodeAt(0); }));
  }
  function planName(id) { return id && id.indexOf('club') === 0 ? 'Club' : 'Pro'; }
  function statusBadge(status) {
    var label = status === 'sent' ? 'Sent' : status === 'failed' ? 'Failed' : status === 'joined' ? 'Joined' : status === 'invited' ? 'Invited' : status === 'queued' ? 'Queued' : 'New';
    return '<span class="ops-state is-' + esc(status) + '"><i></i>' + label + '</span>';
  }
  function copy(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { U.toast('Copied'); }).catch(function () { U.toast('Could not copy', 'error'); });
    } else { U.toast(text); }
  }
  function toastError(e) { U.toast(e && e.message ? e.message : 'Something went wrong', 'error'); }

  /* ---------------- sign in ---------------- */
  function renderLogin(message) {
    state.shell = false;
    var r = root();
    if (!r) return;
    r.innerHTML = '<div class="ops-login"><div class="ops-login-art"><a class="ops-brand" href="#/"><span class="ops-brand-mark">' + U.mark(38) + '</span><span><b>Kestrel</b><small>Football Intelligence</small></span></a>' +
      '<div class="ops-login-copy"><div class="eyebrow">Private operations</div><h1>Control room.<br>Owner only.</h1><p>Beta requests, members, geography and email delivery in one surface. This page is not linked from the public site and is never shown to members.</p></div>' +
      '<div class="ops-login-foot"><span>Kestrel operations</span><span>Restricted access</span></div></div>' +
      '<div class="ops-login-panel"><div class="ops-login-form"><div class="eyebrow no-rule">Owner sign-in</div><h2>Enter your passphrase.</h2><p>Use the private operations password configured for this deployment.</p><form id="opsLogin"><div class="field"><label for="opsPass">Passphrase</label><input id="opsPass" type="password" required autocomplete="current-password" placeholder="••••••••••••"></div><button class="btn btn-brand btn-block" type="submit">Open control room</button><p class="fine" id="opsLoginMsg">' + (message ? '<span style="color:var(--coral)">' + esc(message) + '</span>' : 'No public sign-up. No member access.') + '</p></form></div><button class="link-btn ops-theme" id="opsTheme">' + U.icon('spark', 14) + ' Switch light / dark</button></div></div>';
    var form = U.$('#opsLogin');
    if (form) form.addEventListener('submit', function (e) {
      e.preventDefault();
      var pass = (U.$('#opsPass') || {}).value || '';
      var msg = U.$('#opsLoginMsg');
      var button = form.querySelector('button[type=submit]');
      button.disabled = true; button.textContent = 'Checking…';
      fetch('/api/admin/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: pass }) })
        .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, data: d }; }); })
        .then(function (res) {
          if (!res.ok || !res.data.ok) throw new Error(res.data.error || 'Incorrect password');
          U.toast('Owner session opened');
          load();
        }).catch(function (err) {
          button.disabled = false; button.textContent = 'Open control room';
          if (msg) msg.innerHTML = '<span style="color:var(--coral)">' + esc(err.message) + '</span>';
        });
    });
    var theme = U.$('#opsTheme');
    if (theme) theme.addEventListener('click', function () { global.KAPP.toggleTheme(theme); });
  }

  /* ---------------- shell ---------------- */
  function shell(data) {
    var r = root();
    if (!r) return;
    r.innerHTML = '<div class="ops-app"><aside class="ops-side" id="opsSide"><div class="ops-side-top"><a class="ops-brand" href="#/"><span class="ops-brand-mark">' + U.mark(32) + '</span><span><b>Kestrel</b><small>Operations</small></span></a><button class="icon-btn ops-side-close" id="opsSideClose" aria-label="Close">✕</button></div>' +
      '<div class="ops-owner"><span class="ops-avatar">O</span><div><b>Owner console</b><small>Private surface</small></div></div>' +
      '<nav class="ops-nav"><button data-ops-tab="overview" class="on">' + U.icon('grid', 16) + '<span>Overview</span></button>' +
      '<button data-ops-tab="beta">' + U.icon('users', 16) + '<span>Beta list</span><em id="opsNavBeta">' + num(data.beta.total) + '</em></button>' +
      '<button data-ops-tab="members">' + U.icon('crown', 16) + '<span>Members</span><em id="opsNavMembers">' + num(data.members.active) + '</em></button>' +
      '<button data-ops-tab="email">' + U.icon('mail', 16) + '<span>Email</span><em id="opsNavEmail">' + num(data.email.outbox.queued) + '</em></button>' +
      '<button data-ops-tab="setup">' + U.icon('sliders', 16) + '<span>Setup</span></button></nav>' +
      '<div class="ops-side-bottom"><a href="#/" class="ops-side-link">' + U.icon('external', 14) + ' View public site</a><button class="ops-side-link" id="opsTheme">' + U.icon('spark', 14) + ' Light / dark</button><button class="ops-side-link" id="opsLogout">' + U.icon('logout', 14) + ' Sign out</button><small>Owner-only · noindex</small></div></aside>' +
      '<div class="ops-main"><header class="ops-top"><button class="icon-btn ops-menu" id="opsMenu" aria-label="Menu">☰</button><div><div class="eyebrow no-rule" id="opsEyebrow">Operations</div><h1 id="opsTitle">Overview</h1></div><div class="ops-top-actions"><span class="ops-live"><i></i>Live</span><button class="btn btn-sm" id="opsRefresh">' + U.icon('refresh', 13) + ' Refresh</button><a class="icon-btn" href="#/" aria-label="View site">' + U.icon('external', 15) + '</a></div></header><div class="ops-panel" id="opsPanel"></div></div></div>';
    state.shell = true;
    U.$$('[data-ops-tab]').forEach(function (b) { b.addEventListener('click', function () { state.tab = b.getAttribute('data-ops-tab'); renderTab(); U.$('#opsSide').classList.remove('open'); }); });
    var logout = U.$('#opsLogout');
    if (logout) logout.addEventListener('click', function () {
      fetch('/api/admin/logout', { method: 'POST' }).then(function () { state.data = null; renderLogin(); U.toast('Signed out'); });
    });
    var refresh = U.$('#opsRefresh');
    if (refresh) refresh.addEventListener('click', function () { refresh.disabled = true; refresh.textContent = 'Refreshing…'; load().then(function () { refresh.disabled = false; refresh.innerHTML = U.icon('refresh', 13) + ' Refresh'; }); });
    U.$$('#opsTheme').forEach(function (b) { b.addEventListener('click', function () { global.KAPP.toggleTheme(b); }); });
    var menu = U.$('#opsMenu');
    if (menu) menu.addEventListener('click', function () { U.$('#opsSide').classList.toggle('open'); });
    var close = U.$('#opsSideClose');
    if (close) close.addEventListener('click', function () { U.$('#opsSide').classList.remove('open'); });
    renderTab();
  }

  function renderTab() {
    if (!state.data) return;
    var d = state.data;
    U.$$('[data-ops-tab]').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-ops-tab') === state.tab); });
    var meta = { overview: ['Operations', 'Overview'], beta: ['Private beta', 'Beta list'], members: ['Membership', 'Members'], email: ['Delivery', 'Email'], setup: ['Configuration', 'Setup'] }[state.tab] || ['Operations', 'Overview'];
    if (U.$('#opsEyebrow')) U.$('#opsEyebrow').textContent = meta[0];
    if (U.$('#opsTitle')) U.$('#opsTitle').textContent = meta[1];
    var panel = U.$('#opsPanel');
    if (!panel) return;
    panel.onclick = null;
    if (state.tab === 'beta') return renderBeta(panel, d);
    if (state.tab === 'members') return renderMembers(panel, d);
    if (state.tab === 'email') return renderEmail(panel, d);
    if (state.tab === 'setup') return renderSetup(panel, d);
    renderOverview(panel, d);
  }

  /* ---------------- overview ---------------- */
  function renderOverview(panel, d) {
    var max = Math.max.apply(null, d.traffic.series.map(function (s) { return Math.max(s.visits, s.signups); }).concat([1]));
    var bars = d.traffic.series.map(function (s) {
      var show = d.traffic.series.indexOf(s) % 2 === 0 || s === d.traffic.series[d.traffic.series.length - 1];
      return '<div class="ops-col" title="' + s.date + ' · ' + s.visits + ' visits · ' + s.signups + ' beta requests"><div class="ops-col-bars"><i class="v" style="height:' + Math.max(3, Math.round(s.visits / max * 100)) + '%"></i><i class="s" style="height:' + Math.max(s.signups ? 4 : 0, Math.round(s.signups / max * 100)) + '%"></i></div><em>' + (show ? shortDate(s.date) : '') + '</em></div>';
    }).join('');
    var countries = d.traffic.countries.map(function (c) {
      var width = d.traffic.countries[0] ? Math.max(3, Math.round((c.count + c.signups) / Math.max(1, d.traffic.countries[0].count + d.traffic.countries[0].signups) * 100)) : 0;
      return '<div class="ops-country"><span class="ops-flag">' + flag(c.code) + '</span><div><b>' + esc(country(c.code)) + '</b><small>' + num(c.signups) + ' beta · ' + num(c.members) + ' members</small></div><div class="ops-country-bar"><i style="width:' + width + '%"></i></div><em>' + num(c.count) + '</em></div>';
    }).join('') || '<div class="ops-empty">Country signal appears as visitors arrive. Cloudflare geo headers are read server-side.</div>';
    var recent = d.beta.recent.slice(0, 6).map(function (w) {
      return '<div class="ops-row"><div class="ops-person"><span class="ops-init">' + esc((w.name || w.email).slice(0, 1).toUpperCase()) + '</span><div><b>' + esc(w.name || w.email.split('@')[0]) + '</b><small>' + esc(w.email) + '</small></div></div><div class="ops-row-meta"><span>' + flag(w.country) + ' ' + esc(w.country || '—') + '</span><span>' + (w.platform === 'android' ? 'Android' : 'iOS') + '</span><span>' + shortDate(w.at) + '</span>' + statusBadge(w.status) + '</div></div>';
    }).join('') || '<div class="ops-empty">No beta requests yet. Share the mobile page to start the list.</div>';
    var requests = d.requests.length ? d.requests.map(function (r) {
      return '<div class="ops-row"><div class="ops-person"><span class="ops-init is-gold">€</span><div><b>' + esc(r.name || r.email) + '</b><small>' + esc(r.email) + ' · ' + esc(r.plan) + '</small></div></div><div class="ops-row-meta"><span>' + esc(r.country || '—') + '</span><span>' + shortDate(r.at) + '</span><button class="btn btn-sm" data-req-grant="' + esc(r.email) + '" data-plan="' + esc(r.plan) + '">Activate</button></div></div>';
    }).join('') : '<div class="ops-empty">No payment requests waiting.</div>';
    var iosPct = Math.min(100, Math.round(d.beta.ios / d.beta.seats * 100));
    var androidPct = Math.min(100, Math.round(d.beta.android / d.beta.seats * 100));
    panel.innerHTML = '<div class="ops-alert-row">' +
      (!d.email.configured ? '<div class="ops-alert">' + U.icon('mail', 15) + '<div><b>Email delivery is not connected.</b><span>Add a Resend API key in Render to send confirmations and owner notifications automatically. Requests are still saved and queued.</span><a href="#/ops" data-ops-tab="email">Open email setup</a></div></div>' : '') +
      (!d.integrations.stripe ? '<div class="ops-alert is-soft">' + U.icon('shield', 15) + '<div><b>Checkout is in private-link mode.</b><span>Set Stripe keys to take card payments automatically, or send a payment link from the owner console. No member can self-activate while checkout is unconfigured.</span></div></div>' : '') +
      '</div>' +
      '<div class="ops-kpis"><div class="ops-kpi"><span>Beta requests</span><b>' + num(d.beta.total) + '</b><small>+' + num(d.beta.today) + ' today · +' + num(d.beta.week) + ' this week</small><i class="ops-spark">' + U.icon('users', 17) + '</i></div>' +
      '<div class="ops-kpi"><span>Active members</span><b>' + num(d.members.active) + '</b><small>' + num(d.members.mrr) + '€ MRR · ' + num(d.members.total) + ' accounts</small><i class="ops-spark is-brand">' + U.icon('crown', 17) + '</i></div>' +
      '<div class="ops-kpi"><span>Active today</span><b>' + num(d.members.activeToday) + '</b><small>' + num(d.traffic.visitsToday) + ' page views today</small><i class="ops-spark is-sky">' + U.icon('trendUp', 17) + '</i></div>' +
      '<div class="ops-kpi"><span>Countries</span><b>' + num(d.traffic.countries.length) + '</b><small>' + num(d.members.visitors7) + ' unique visitors this week</small><i class="ops-spark is-gold">' + U.icon('globe', 17) + '</i></div></div>' +
      '<div class="ops-grid-2"><section class="ops-card ops-chart-card"><div class="ops-card-head"><div><div class="eyebrow no-rule">Last 14 days</div><h2>Demand & traffic.</h2></div><div class="ops-legend"><span><i class="v"></i>Visits</span><span><i class="s"></i>Beta requests</span></div></div><div class="ops-chart">' + bars + '</div><div class="ops-chart-foot"><span>Daily visits</span><span>Beta list growth</span></div></section>' +
      '<section class="ops-card"><div class="ops-card-head"><div><div class="eyebrow no-rule">Waitlist capacity</div><h2>Two platforms, 500 seats.</h2></div></div><div class="ops-capacity"><div><div class="ops-cap-top"><span>iOS · TestFlight</span><b>' + num(d.beta.ios) + ' / ' + num(d.beta.seats) + '</b></div><div class="ops-progress"><i style="width:' + iosPct + '%"></i></div><small>' + num(Math.max(0, d.beta.seats - d.beta.ios)) + ' seats left</small></div><div><div class="ops-cap-top"><span>Android · Play internal</span><b>' + num(d.beta.android) + ' / ' + num(d.beta.seats) + '</b></div><div class="ops-progress is-sky"><i style="width:' + androidPct + '%"></i></div><small>' + num(Math.max(0, d.beta.seats - d.beta.android)) + ' seats left</small></div></div><div class="ops-mini-stats"><div><b>' + num(d.beta.invited) + '</b><span>Invited</span></div><div><b>' + num(d.beta.joined) + '</b><span>Joined</span></div><div><b>' + num(d.beta.new) + '</b><span>To review</span></div></div></section></div>' +
      '<div class="ops-grid-2 is-bottom"><section class="ops-card"><div class="ops-card-head"><div><div class="eyebrow no-rule">Where they are</div><h2>Geography.</h2></div><a class="link-btn" href="#/ops" data-ops-tab="beta">Full list</a></div><div class="ops-countries">' + countries + '</div></section>' +
      '<section class="ops-card"><div class="ops-card-head"><div><div class="eyebrow no-rule">Latest</div><h2>New beta requests.</h2></div><a class="link-btn" href="#/ops" data-ops-tab="beta">Manage</a></div><div class="ops-list">' + recent + '</div></section></div>' +
      '<div class="ops-grid-2 is-bottom"><section class="ops-card"><div class="ops-card-head"><div><div class="eyebrow no-rule">Revenue desk</div><h2>Payment requests.</h2></div><span class="badge">' + num(d.requests.length) + ' open</span></div><div class="ops-list">' + requests + '</div></section>' +
      '<section class="ops-card"><div class="ops-card-head"><div><div class="eyebrow no-rule">Delivery</div><h2>Email pulse.</h2></div><a class="link-btn" href="#/ops" data-ops-tab="email">Open</a></div><div class="ops-system"><div><span>Provider</span><b>' + (d.email.configured ? 'Resend · connected' : 'Not connected') + '</b></div><div><span>Owner inbox</span><b>' + esc(d.email.owner || 'Not set') + '</b></div><div><span>Queued</span><b>' + num(d.email.outbox.queued) + '</b></div><div><span>Sent</span><b>' + num(d.email.outbox.sent) + '</b></div><div><span>Failed</span><b>' + num(d.email.outbox.failed) + '</b></div></div></section></div>';
    bindOverview(panel);
  }

  function bindOverview(panel) {
    panel.querySelectorAll('[data-ops-tab]').forEach(function (b) { b.addEventListener('click', function (e) { e.preventDefault(); state.tab = b.getAttribute('data-ops-tab'); renderTab(); }); });
    panel.querySelectorAll('[data-req-grant]').forEach(function (b) {
      b.addEventListener('click', function () { openGrant(b.getAttribute('data-req-grant'), b.getAttribute('data-plan')); });
    });
  }

  /* ---------------- beta list ---------------- */
  function renderBeta(panel, d) {
    panel.innerHTML = '<div class="ops-section-head"><div><div class="eyebrow no-rule">Private beta</div><h2>The request list.</h2><p>Every email is saved server-side. Invite a tester to send the direct TestFlight or Play link; the public site never exposes this list.</p></div><a class="btn" href="/api/admin/export">' + U.icon('download', 14) + ' Export CSV</a></div>' +
      '<div class="ops-toolbar"><div class="ops-search">' + U.icon('search', 15) + '<input id="opsBetaSearch" type="search" placeholder="Search email, name or country"></div><select id="opsBetaPlatform"><option value="all">All platforms</option><option value="ios">iOS</option><option value="android">Android</option></select><select id="opsBetaStatus"><option value="all">All statuses</option><option value="new">New</option><option value="invited">Invited</option><option value="joined">Joined</option></select><span class="ops-result" id="opsBetaCount">' + num(d.beta.total) + ' requests</span></div>' +
      '<section class="ops-card ops-table-card"><div class="ops-table-wrap"><table class="ops-table"><thead><tr><th>Tester</th><th>Platform</th><th>Country</th><th>Requested</th><th>Status</th><th>Actions</th></tr></thead><tbody id="opsBetaBody"><tr><td colspan="6"><div class="ops-empty">Loading the list…</div></td></tr></tbody></table></div></section>';
    U.$('#opsBetaSearch').addEventListener('input', function (e) { state.filter.q = e.target.value.toLowerCase(); renderBetaRows(); });
    U.$('#opsBetaPlatform').addEventListener('change', function (e) { state.filter.platform = e.target.value; renderBetaRows(); });
    U.$('#opsBetaStatus').addEventListener('change', function (e) { state.filter.status = e.target.value; renderBetaRows(); });
    panel.onclick = function (e) {
      var invite = e.target.closest('[data-invite]');
      if (invite) return openInvite(invite.getAttribute('data-invite'));
      var joined = e.target.closest('[data-joined]');
      if (joined) return markJoined(joined.getAttribute('data-joined'));
      var copyEmail = e.target.closest('[data-copy]');
      if (copyEmail) return copy(copyEmail.getAttribute('data-copy'));
    };
    if (!state.waitlist) fetchWaitlist(); else renderBetaRows();
  }
  function renderBetaRows() {
    var rows = state.waitlist || state.data.beta.recent || [];
    var f = state.filter;
    rows = rows.filter(function (w) {
      if (f.platform !== 'all' && w.platform !== f.platform) return false;
      if (f.status !== 'all' && w.status !== f.status) return false;
      if (f.q && (w.email + ' ' + (w.name || '') + ' ' + (w.country || '')).toLowerCase().indexOf(f.q) === -1) return false;
      return true;
    });
    var body = U.$('#opsBetaBody');
    if (!body) return;
    var count = U.$('#opsBetaCount');
    if (count) count.textContent = num(rows.length) + ' shown';
    if (!rows.length) {
      body.innerHTML = '<tr><td colspan="6"><div class="ops-empty">No request matches this filter.</div></td></tr>';
      return;
    }
    body.innerHTML = rows.map(function (w) {
      return '<tr><td><div class="ops-person"><span class="ops-init">' + esc((w.name || w.email).slice(0, 1).toUpperCase()) + '</span><div><b>' + esc(w.name || w.email.split('@')[0]) + '</b><small>' + esc(w.email) + '</small></div></div></td>' +
        '<td><span class="ops-platform">' + (w.platform === 'android' ? 'Android' : 'iOS') + '</span></td>' +
        '<td><span class="ops-country-cell">' + flag(w.country) + ' ' + esc(w.country ? country(w.country) : 'Unknown') + '</span></td>' +
        '<td><span class="ops-date">' + date(w.at) + '</span></td>' +
        '<td>' + statusBadge(w.status) + '</td>' +
        '<td><div class="ops-actions"><button class="btn btn-sm" data-invite="' + esc(w.email) + '">' + (w.status === 'invited' ? 'Resend' : 'Invite') + '</button><button class="link-btn" data-copy="' + esc(w.email) + '">Copy</button><button class="link-btn" data-joined="' + esc(w.email) + '">Mark joined</button></div></td></tr>';
    }).join('');
  }
  function fetchWaitlist() {
    return fetch('/api/admin/waitlist', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (d) {
      if (!d.ok) throw new Error(d.error || 'Could not load list');
      state.waitlist = d.rows;
      renderBetaRows();
    }).catch(function (e) { if (U.$('#opsBetaBody')) U.$('#opsBetaBody').innerHTML = '<tr><td colspan="6"><div class="ops-empty">' + esc(e.message) + '</div></td></tr>'; });
  }
  function openInvite(email) {
    var entry = (state.waitlist || []).filter(function (w) { return w.email === email; })[0] || { email: email, platform: 'ios' };
    var stores = (state.data.settings && state.data.settings.storeUrls) || {};
    var direct = stores[entry.platform] || '';
    U.modal('<div class="modal-head"><div><div class="eyebrow">Beta invite</div><h2 style="font-size:26px;letter-spacing:-.05em;margin-top:6px">Send the build.</h2><p class="sub" style="margin-top:8px">' + esc(email) + ' · ' + (entry.platform === 'android' ? 'Android · Play internal test' : 'iOS · TestFlight') + '</p></div><button class="icon-btn" data-close>✕</button></div>' +
      '<div class="field"><label for="inviteUrl">Direct install link (optional)</label><input id="inviteUrl" type="url" placeholder="https://testflight.apple.com/join/…" value="' + esc(direct) + '"><p class="fine">Leave empty to send the Kestrel mobile page. Add the store link in Setup for one-click invites.</p></div>' +
      '<div class="demo-note">' + U.icon('mail', 16) + '<div><b>' + (state.data.email.configured ? 'Email is ready.' : 'Email provider not connected.') + '</b><span>' + (state.data.email.configured ? 'The tester receives a branded invite with the direct link.' : 'The invite will be queued in the Email tab until RESEND_API_KEY is configured.') + '</span></div></div>' +
      '<div class="modal-actions"><button class="btn btn-brand" id="inviteSend">Send invite</button><button class="btn" data-close>Cancel</button></div>');
    U.$$('#modal-root [data-close]').forEach(function (b) { b.addEventListener('click', U.closeModal); });
    var send = U.$('#inviteSend');
    if (send) send.addEventListener('click', function () {
      send.disabled = true; send.textContent = 'Sending…';
      fetch('/api/admin/invite', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: email, platform: entry.platform, url: (U.$('#inviteUrl') || {}).value || '' }) })
        .then(function (r) { return r.json(); }).then(function (d) {
          if (!d.ok) throw new Error(d.error || 'Invite failed');
          U.closeModal();
          U.toast(d.sent ? 'Invite sent' : (d.queued ? 'Invite queued — connect email to send' : 'Invite saved'));
          state.waitlist = null; load();
        }).catch(function (e) { send.disabled = false; send.textContent = 'Try again'; toastError(e); });
    });
  }
  function markJoined(email) {
    fetch('/api/admin/mark', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: email, status: 'joined' }) })
      .then(function (r) { return r.json(); }).then(function (d) { if (!d.ok) throw new Error(d.error || 'Could not update'); U.toast('Marked as joined'); state.waitlist = null; load(); }).catch(toastError);
  }

  /* ---------------- members ---------------- */
  function renderMembers(panel, d) {
    var rows = d.members.list.map(function (m) {
      return '<tr><td><div class="ops-person"><span class="ops-init is-brand">' + esc((m.name || m.email).slice(0, 1).toUpperCase()) + '</span><div><b>' + esc(m.name || m.email.split('@')[0]) + '</b><small>' + esc(m.email) + '</small></div></div></td>' +
        '<td><span class="ops-platform is-plan">' + planName(m.plan) + '</span></td><td>' + flag(m.country) + ' ' + esc(m.country ? country(m.country) : '—') + '</td><td><span class="ops-date">' + date(m.renewsAt) + '</span></td><td>' + (m.cancelAtPeriodEnd ? '<span class="ops-state is-queued"><i></i>Cancels</span>' : '<span class="ops-state is-active"><i></i>Active</span>') + '</td><td><div class="ops-actions"><button class="link-btn" data-copy="' + esc(m.email) + '">Copy</button><button class="link-btn" data-revoke="' + esc(m.email) + '">Revoke</button></div></td></tr>';
    }).join('') || '<tr><td colspan="6"><div class="ops-empty">No active members yet. Activate a payment request or grant access manually.</div></td></tr>';
    panel.innerHTML = '<div class="ops-section-head"><div><div class="eyebrow no-rule">Membership</div><h2>Members.</h2><p>Active plans, renewal dates and geography. Access is granted only after a confirmed payment or a deliberate owner grant.</p></div><a class="btn" href="/api/admin/export">' + U.icon('download', 14) + ' Export beta CSV</a></div>' +
      '<div class="ops-grid-2 is-top"><section class="ops-card"><div class="ops-card-head"><div><div class="eyebrow no-rule">Manual access</div><h2>Activate a member.</h2></div></div><form id="opsGrant" class="ops-grant-form"><div class="field"><label for="grantEmail">Email</label><input id="grantEmail" type="email" required placeholder="member@club.com"></div><div class="field"><label for="grantName">Name (optional)</label><input id="grantName" type="text" placeholder="Full name"></div><div class="field"><label for="grantPlan">Plan</label><select id="grantPlan"><option value="pro-monthly">Pro monthly · €19</option><option value="pro-yearly">Pro annual · €180</option><option value="club-monthly">Club monthly · €49</option></select></div><button class="btn btn-brand" type="submit">Activate access</button><p class="fine">Use after a bank transfer or private payment link. The member receives a sign-in email.</p></form></section>' +
      '<section class="ops-card ops-summary-card"><div class="eyebrow no-rule">Member pulse</div><div class="ops-big">' + num(d.members.active) + '<small>active</small></div><div class="ops-system"><div><span>Accounts seen</span><b>' + num(d.members.total) + '</b></div><div><span>Projected MRR</span><b>' + money(d.members.mrr) + '</b></div><div><span>Active today</span><b>' + num(d.members.activeToday) + '</b></div><div><span>Visitors this week</span><b>' + num(d.members.visitors7) + '</b></div></div></section></div>' +
      '<section class="ops-card ops-table-card"><div class="ops-card-head"><div><div class="eyebrow no-rule">Active plans</div><h2>Member directory.</h2></div><span class="badge">' + num(d.members.active) + ' active</span></div><div class="ops-table-wrap"><table class="ops-table"><thead><tr><th>Member</th><th>Plan</th><th>Country</th><th>Renews</th><th>Status</th><th>Actions</th></tr></thead><tbody>' + rows + '</tbody></table></div></section>';
    var form = U.$('#opsGrant');
    if (form) form.addEventListener('submit', function (e) {
      e.preventDefault();
      var button = form.querySelector('button[type=submit]');
      button.disabled = true; button.textContent = 'Activating…';
      fetch('/api/admin/grant', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: (U.$('#grantEmail') || {}).value, name: (U.$('#grantName') || {}).value, plan: (U.$('#grantPlan') || {}).value }) })
        .then(function (r) { return r.json(); }).then(function (res) { if (!res.ok) throw new Error(res.error || 'Could not activate'); U.toast('Member activated'); load(); }).catch(function (err) { button.disabled = false; button.textContent = 'Activate access'; toastError(err); });
    });
    panel.onclick = function (e) {
      var c = e.target.closest('[data-copy]'); if (c) return copy(c.getAttribute('data-copy'));
      var r = e.target.closest('[data-revoke]'); if (r) return revoke(r.getAttribute('data-revoke'));
    };
  }
  function revoke(email) {
    U.modal('<div class="modal-head"><div><div class="eyebrow">Membership</div><h2 style="font-size:26px;letter-spacing:-.05em;margin-top:6px">Revoke access?</h2><p class="sub" style="margin-top:8px">' + esc(email) + ' loses the workbench immediately. The record is kept for your export.</p></div><button class="icon-btn" data-close>✕</button></div><div class="modal-actions"><button class="btn" data-close>Keep access</button><button class="btn btn-brand" id="revokeYes">Revoke</button></div>');
    U.$$('#modal-root [data-close]').forEach(function (b) { b.addEventListener('click', U.closeModal); });
    U.$('#revokeYes').addEventListener('click', function () {
      fetch('/api/admin/revoke', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: email }) })
        .then(function (r) { return r.json(); }).then(function (d) { if (!d.ok) throw new Error(d.error || 'Could not revoke'); U.closeModal(); U.toast('Access revoked'); load(); }).catch(toastError);
    });
  }
  function openGrant(email, plan) {
    U.modal('<div class="modal-head"><div><div class="eyebrow">Activate member</div><h2 style="font-size:26px;letter-spacing:-.05em;margin-top:6px">Open the workbench.</h2><p class="sub" style="margin-top:8px">' + esc(email) + '</p></div><button class="icon-btn" data-close>✕</button></div><div class="field"><label for="reqPlan">Plan</label><select id="reqPlan"><option value="pro-monthly"' + (plan === 'pro-monthly' ? ' selected' : '') + '>Pro monthly · €19</option><option value="pro-yearly"' + (plan === 'pro-yearly' ? ' selected' : '') + '>Pro annual · €180</option><option value="club-monthly"' + (plan === 'club-monthly' ? ' selected' : '') + '>Club monthly · €49</option></select></div><div class="modal-actions"><button class="btn btn-brand" id="reqActivate">Activate access</button><button class="btn" data-close>Cancel</button></div>');
    U.$$('#modal-root [data-close]').forEach(function (b) { b.addEventListener('click', U.closeModal); });
    U.$('#reqActivate').addEventListener('click', function () {
      fetch('/api/admin/grant', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: email, plan: (U.$('#reqPlan') || {}).value }) })
        .then(function (r) { return r.json(); }).then(function (d) { if (!d.ok) throw new Error(d.error || 'Could not activate'); U.closeModal(); U.toast('Member activated'); load(); }).catch(toastError);
    });
  }
  /* ---------------- email ---------------- */
  function renderEmail(panel, d) {
    var rows = d.email.recent.map(function (m) {
      return '<tr><td><b class="ops-mail-subject">' + esc(m.subject) + '</b><small class="ops-mail-kind">' + esc(m.kind) + '</small></td><td>' + esc(m.to) + '</td><td>' + statusBadge(m.status) + '</td><td><span class="ops-date">' + date(m.at) + '</span>' + (m.error ? '<small class="ops-error">' + esc(m.error) + '</small>' : '') + '</td></tr>';
    }).join('') || '<tr><td colspan="4"><div class="ops-empty">No email has been queued yet.</div></td></tr>';
    panel.innerHTML = '<div class="ops-section-head"><div><div class="eyebrow no-rule">Transactional email</div><h2>Delivery desk.</h2><p>Owner notifications, beta confirmations, invites and member sign-in links. Secrets live in the hosting environment, never in this UI.</p></div><button class="btn" id="opsTestEmail">' + U.icon('mail', 14) + ' Send test email</button></div>' +
      '<div class="ops-grid-3"><section class="ops-card ops-status-card"><span class="ops-status-icon ' + (d.email.configured ? 'is-on' : '') + '">' + U.icon('mail', 18) + '</span><div class="eyebrow no-rule">Provider</div><h3>' + (d.email.configured ? 'Resend connected' : 'Not connected') + '</h3><p>' + (d.email.configured ? 'Transactional delivery is live from your verified sender.' : 'Requests are saved. Add RESEND_API_KEY to send automatically.') + '</p><span class="ops-pill ' + (d.email.configured ? 'is-good' : 'is-warn') + '">' + (d.email.configured ? 'Live' : 'Queued only') + '</span></section>' +
      '<section class="ops-card ops-status-card"><span class="ops-status-icon">' + U.icon('crown', 18) + '</span><div class="eyebrow no-rule">Owner inbox</div><h3>' + esc(d.email.owner || 'Not set') + '</h3><p>New beta requests, payment requests and test messages are delivered here.</p><a class="link-btn" href="#/ops" data-ops-tab="setup">Change in Setup</a></section>' +
      '<section class="ops-card ops-status-card"><span class="ops-status-icon">' + U.icon('mail', 18) + '</span><div class="eyebrow no-rule">Sender</div><h3>' + esc(d.email.from || 'Not set') + '</h3><p>Reply-to: ' + esc(d.email.replyTo || '--') + '</p><span class="ops-pill">' + (d.email.configured ? 'Verified domain required' : 'Configure before launch') + '</span></section></div>' +
      '<div class="ops-grid-2 is-bottom"><section class="ops-card ops-table-card"><div class="ops-card-head"><div><div class="eyebrow no-rule">Outbox</div><h2>Recent delivery.</h2></div><span class="badge">' + num(d.email.outbox.queued) + ' queued · ' + num(d.email.outbox.sent) + ' sent</span></div><div class="ops-table-wrap"><table class="ops-table"><thead><tr><th>Message</th><th>Recipient</th><th>Status</th><th>Date</th></tr></thead><tbody>' + rows + '</tbody></table></div></section>' +
      '<section class="ops-card"><div class="ops-card-head"><div><div class="eyebrow no-rule">Setup</div><h2>Make delivery live.</h2></div></div><ol class="ops-steps"><li><b>Create a Resend account</b><span>resend.com -- the free tier is enough for the beta.</span></li><li><b>Verify your sending domain</b><span>Add the DNS records, then set a sender such as beta@yourdomain.com.</span></li><li><b>Add the API key in Render</b><span>Environment -> RESEND_API_KEY. Redeploy or restart the service.</span></li><li><b>Set your inbox</b><span>Setup -> Notification email. Every new request is then delivered automatically.</span></li></ol><div class="demo-note">' + U.icon('shield', 16) + '<div><b>No secrets in the browser.</b><span>The API key is read only on the server. The owner console never displays it.</span></div></div></section></div>';
    U.$$('#opsPanel [data-ops-tab]').forEach(function (b) { b.addEventListener('click', function (e) { e.preventDefault(); state.tab = b.getAttribute('data-ops-tab'); renderTab(); }); });
    var test = U.$('#opsTestEmail');
    if (test) test.addEventListener('click', function () {
      test.disabled = true; test.textContent = 'Sending...';
      fetch('/api/admin/test-email', { method: 'POST' }).then(function (r) { return r.json(); }).then(function (res) {
        if (!res.ok) throw new Error(res.error || (res.queued ? 'Email provider not connected; test queued' : 'Could not send'));
        U.toast('Test email sent'); load();
      }).catch(function (e) { test.disabled = false; test.innerHTML = U.icon('mail', 14) + ' Send test email'; toastError(e); });
    });
  }

  /* ---------------- setup ---------------- */
  function renderSetup(panel, d) {
    var s = d.settings || {};
    var stores = s.storeUrls || {};
    panel.innerHTML = '<div class="ops-section-head"><div><div class="eyebrow no-rule">Configuration</div><h2>Owner setup.</h2><p>Identity, store links and the rules of the private beta. Changes are saved server-side and apply immediately.</p></div></div>' +
      '<form id="opsSetup" class="ops-setup"><section class="ops-card"><div class="ops-card-head"><div><div class="eyebrow no-rule">Contact</div><h2>Your professional inbox.</h2></div></div><div class="ops-form-grid"><div class="field"><label for="setupOwner">Notification email</label><input id="setupOwner" type="email" placeholder="you@yourdomain.com" value="' + esc(s.adminEmail || '') + '"><p class="fine">Beta requests and payment requests arrive here.</p></div><div class="field"><label for="setupReply">Reply-to</label><input id="setupReply" type="email" placeholder="beta@yourdomain.com" value="' + esc(s.replyTo || '') + '"></div><div class="field"><label for="setupSupport">Public support email</label><input id="setupSupport" type="email" placeholder="support@yourdomain.com" value="' + esc(s.supportEmail || '') + '"><p class="fine">Shown on the mobile beta page. Leave empty to hide it.</p></div><div class="field span-2"><label for="setupFrom">Sender identity</label><input id="setupFrom" type="text" placeholder="Kestrel &lt;beta@yourdomain.com&gt;" value="' + esc(s.fromEmail || '') + '"><p class="fine">Must be a verified sender in Resend. A branded address reads as professional in every inbox.</p></div></div></section>' +
      '<section class="ops-card"><div class="ops-card-head"><div><div class="eyebrow no-rule">Store links</div><h2>Direct installs.</h2></div></div><div class="ops-form-grid"><div class="field"><label for="setupIos">App Store / TestFlight URL</label><input id="setupIos" type="url" placeholder="https://testflight.apple.com/join/..." value="' + esc(stores.ios || '') + '"></div><div class="field"><label for="setupAndroid">Google Play / internal test URL</label><input id="setupAndroid" type="url" placeholder="https://play.google.com/apps/testing/..." value="' + esc(stores.android || '') + '"></div><div class="field"><label for="setupSeats">Seats per platform</label><input id="setupSeats" type="number" min="1" max="5000" value="' + esc(s.betaSeats || 500) + '"></div><div class="field"><label for="setupPay">Private payment link</label><input id="setupPay" type="url" placeholder="https://buy.stripe.com/..." value="' + esc(s.paymentLink || '') + '"><p class="fine">Used when Stripe API keys are not configured. Paste a Stripe Payment Link or invoice page.</p></div></div></section>' +
      '<section class="ops-card"><div class="ops-card-head"><div><div class="eyebrow no-rule">Infrastructure</div><h2>Deployment truth.</h2></div></div><div class="ops-system"><div><span>Public URL</span><b>' + esc(location.origin) + '</b></div><div><span>Email</span><b>' + (d.email.configured ? 'Resend connected' : 'Not connected') + '</b></div><div><span>Card checkout</span><b>' + (d.integrations.stripe ? 'Stripe connected' : (d.integrations.paymentLink ? 'Payment link mode' : 'Private requests')) + '</b></div><div><span>Owner passphrase</span><b>KESTREL_ADMIN_PASSWORD (host env)</b></div><div><span>Data store</span><b>' + (d.storage && d.storage.durable ? 'Postgres · durable' : 'Private JSON · ephemeral') + '</b></div><div><span>Beta list</span><b>' + num(d.beta.total) + ' records · CSV export</b></div></div>' + (d.storage && d.storage.durable ? '<div class="demo-note">' + U.icon('shield', 16) + '<div><b>Durable storage is on.</b><span>Beta requests, members and analytics survive restarts and redeploys.' + (d.storage.expiresAt ? ' The free database expires on ' + esc(d.storage.expiresAt) + ' — upgrade before then.' : '') + '</span></div></div>' : '<div class="demo-note is-warn">' + U.icon('info', 16) + '<div><b>Free hosting is ephemeral.</b><span>Download the CSV before a redeploy or restart. For durable production storage, set DATABASE_URL to a managed Postgres.</span></div></div>') + '</section>' +
      '<div class="ops-setup-actions"><button class="btn btn-brand" type="submit">Save setup</button><a class="btn" href="#/ops">Back to overview</a></div></form>';
    var form = U.$('#opsSetup');
    if (form) form.addEventListener('submit', function (e) {
      e.preventDefault();
      var button = form.querySelector('button[type=submit]');
      button.disabled = true; button.textContent = 'Saving...';
      var payload = {
        adminEmail: (U.$('#setupOwner') || {}).value || '',
        supportEmail: (U.$('#setupSupport') || {}).value || '',
        replyTo: (U.$('#setupReply') || {}).value || '',
        fromEmail: (U.$('#setupFrom') || {}).value || '',
        storeUrls: { ios: (U.$('#setupIos') || {}).value || '', android: (U.$('#setupAndroid') || {}).value || '' },
        betaSeats: Number((U.$('#setupSeats') || {}).value || 500),
        paymentLink: (U.$('#setupPay') || {}).value || ''
      };
      fetch('/api/admin/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
        .then(function (r) { return r.json(); }).then(function (res) {
          if (!res.ok) throw new Error(res.error || 'Could not save');
          U.toast('Setup saved'); load();
        }).catch(function (err) { button.disabled = false; button.textContent = 'Save setup'; toastError(err); });
    });
  }
  /* ---------------- loading ---------------- */
  function load() {
    return fetch('/api/admin/summary', { cache: 'no-store' }).then(function (r) {
      if (r.status === 401) { renderLogin('Your owner session has expired.'); throw new Error('Owner sign-in required'); }
      return r.json();
    }).then(function (d) {
      if (!d.ok) throw new Error(d.error || 'Could not load operations');
      state.data = d;
      if (!state.shell) shell(d);
      else {
        var b = U.$('#opsNavBeta'), m = U.$('#opsNavMembers'), e = U.$('#opsNavEmail');
        if (b) b.textContent = num(d.beta.total);
        if (m) m.textContent = num(d.members.active);
        if (e) e.textContent = num(d.email.outbox.queued);
        renderTab();
      }
      return d;
    }).catch(function (err) {
      if (String(err.message).indexOf('sign-in') === -1) toastError(err);
    });
  }
  function boot() {
    var r = root();
    if (!r) return;
    r.innerHTML = '<div class="ops-boot"><span></span><p>Opening the control room...</p></div>';
    fetch('/api/admin/me', { cache: 'no-store' }).then(function (res) {
      if (!res.ok) throw new Error('auth');
      return load();
    }).catch(function () { renderLogin(); });
  }
  KV.ops = function () {
    return {
      title: 'Operations',
      html: '<div id="opsRoot"></div>',
      mount: boot
    };
  };
})(window);
