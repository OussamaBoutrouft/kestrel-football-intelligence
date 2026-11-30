/* ==========================================================================
   KESTREL — member account
   ========================================================================== */
(function (global) {
  'use strict';
  var U = global.KIT, KB = global.KB, KV = global.KV = global.KV || {};
  function crumb(label) { return '<div class="crumb"><a href="#/">Kestrel</a><span style="opacity:.5">/</span><span>' + label + '</span></div>'; }
  function euro(v) { return '€' + v; }
  function date(value) {
    if (!value) return '—';
    return new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  }
  function planName(id) { return id && id.indexOf('club') === 0 ? 'Club' : 'Pro'; }
  function planAmount(id) {
    var p = KB.plan(id);
    return p ? euro(p.amount) + '/' + (p.interval === 'year' ? 'year' : 'month') : '';
  }
  function signInCard() {
    return '<div class="acct-card"><div class="eyebrow no-rule">Sign in elsewhere</div><h3>Email me a sign-in link</h3><p>Use the email on your membership. The link is valid for 30 minutes and opens this account on any device.</p>' +
      '<form id="magicForm" class="acct-form"><input id="magicEmail" type="email" autocomplete="email" placeholder="you@club.com" required><button class="btn" type="submit">Send link</button></form><p class="fine" id="magicMsg">No password to remember.</p></div>';
  }
  function activeHtml(data, config) {
    var s = data.subscription || {};
    var u = data.user || {};
    var stores = (config && config.storeUrls) || {};
    var when = s.cancelAtPeriodEnd ? 'Access ends' : 'Next renewal';
    return '<div class="page-head acct-head"><div class="shell">' + crumb('Account') +
      '<div class="acct-hero"><div><div class="eyebrow">Member account</div><h1>Welcome back' + (u.name ? ', ' + U.esc(u.name.split(' ')[0]) : '') + '.</h1><p class="lab-lede">Your Kestrel workspace is active. The player database, live models, AI Scout, Intelligence Lab and reports are open on this account.</p></div>' +
      '<div class="acct-seal"><span class="status-dot"></span><b>' + planName(s.plan) + ' member</b><small>Active</small></div></div></div></div>' +
      '<div class="shell acct-body"><div class="acct-grid">' +
      '<div class="acct-card acct-plan"><div class="acct-card-top"><div class="eyebrow no-rule">Membership</div><span class="badge">' + (s.active ? 'Active' : 'Inactive') + '</span></div><div class="acct-price">' + planAmount(s.plan) + '</div><p class="acct-muted">' + (s.cancelAtPeriodEnd ? 'Cancelled. Your access remains open until ' + date(s.endsAt) + '.' : 'Renews automatically. Cancel any time before the next period.') + '</p><div class="acct-rows"><div><span>Plan</span><b>' + planName(s.plan) + '</b></div><div><span>' + when + '</span><b>' + date(s.endsAt) + '</b></div><div><span>Member since</span><b>' + date(s.startedAt) + '</b></div></div><div class="acct-actions"><button class="btn btn-brand" id="acctBilling">Manage billing</button>' + (s.cancelAtPeriodEnd ? '' : '<button class="btn" id="acctCancel">Cancel plan</button>') + '</div></div>' +
      '<div class="acct-card"><div class="eyebrow no-rule">Identity</div><h3>' + U.esc(u.email || 'Email not set') + '</h3><div class="acct-rows"><div><span>Name</span><b>' + U.esc(u.name || '—') + '</b></div><div><span>Country</span><b>' + U.esc(u.country || '—') + '</b></div><div><span>Account ID</span><b class="mono">' + U.esc(String(u.id || '').slice(0, 12)) + '</b></div></div><p class="acct-muted">This email is your key to the account. Keep it current; receipts and sign-in links go here.</p></div>' +
      '<div class="acct-card"><div class="eyebrow no-rule">Mobile</div><h3>Kestrel in your pocket.</h3><p class="acct-muted">Install the private build, then sign in with the same email.</p><div class="acct-store-row">' +
      '<a class="btn" href="' + (stores.ios ? U.esc(stores.ios) : '#/apps') + '" target="' + (stores.ios ? '_blank' : '_self') + '" rel="noopener">App Store' + (stores.ios ? '' : ' · beta') + '</a>' +
      '<a class="btn" href="' + (stores.android ? U.esc(stores.android) : '#/apps') + '" target="' + (stores.android ? '_blank' : '_self') + '" rel="noopener">Google Play' + (stores.android ? '' : ' · beta') + '</a></div><a class="acct-link" href="#/apps">About the mobile app ' + U.icon('external', 12) + '</a></div>' +
      signInCard() +
      '<div class="acct-card acct-quiet"><div class="eyebrow no-rule">Session</div><h3>Sign out of this browser.</h3><p class="acct-muted">Your membership stays active. Use a sign-in link to return.</p><button class="btn" id="acctLogout">Sign out</button></div>' +
      '</div></div>';
  }
  function inactiveHtml(data, config) {
    var u = (data && data.user) || {};
    var payment = (config && config.paymentLink) || '';
    return '<div class="page-head acct-head"><div class="shell">' + crumb('Account') +
      '<div class="acct-hero"><div><div class="eyebrow">Member account</div><h1>The workbench is one plan away.</h1><p class="lab-lede">There is no active membership on this browser. Choose a plan to open the analysis, or sign in with the email you used at checkout.</p></div>' +
      '<div class="acct-seal is-off"><span class="status-dot"></span><b>No active plan</b><small>Locked</small></div></div></div></div>' +
      '<div class="shell acct-body"><div class="acct-grid">' +
      '<div class="acct-card acct-plan"><div class="eyebrow no-rule">Membership</div><h3>Unlock the workbench.</h3><p class="acct-muted">One membership opens the full player database, live match layer, AI Scout, Intelligence Lab, shortlists and reports.</p><div class="acct-actions"><a class="btn btn-brand" href="#/pricing">' + (payment ? 'Choose a plan' : 'View plans & activate') + '</a><a class="btn" href="#/apps">Mobile beta</a></div><p class="fine">Already paid? Use the sign-in link on the right with your checkout email.</p></div>' +
      '<div class="acct-card"><div class="eyebrow no-rule">Current browser</div><h3>' + U.esc(u.email || 'No email linked yet') + '</h3><div class="acct-rows"><div><span>Status</span><b>Not active</b></div><div><span>Account ID</span><b class="mono">' + U.esc(String(u.id || '').slice(0, 12)) + '</b></div></div><p class="acct-muted">If your payment used another browser, sign in with that email below. We will reconnect this browser to the membership.</p></div>' +
      signInCard() +
      '<div class="acct-card acct-quiet"><div class="eyebrow no-rule">Private beta</div><h3>Waiting for a mobile build?</h3><p class="acct-muted">The beta list is separate from paid web access. Join it to receive a direct TestFlight or Google Play link.</p><a class="btn" href="#/apps">Join the beta</a></div>' +
      '</div></div>';
  }
  function bind(active) {
    var magic = U.$('#magicForm');
    if (magic) magic.addEventListener('submit', function (e) {
      e.preventDefault();
      var email = (U.$('#magicEmail') || {}).value || '';
      var msg = U.$('#magicMsg');
      fetch('/api/auth/magic', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: email }) })
        .then(function (r) { return r.json(); }).then(function (d) {
          if (!d.ok) throw new Error(d.error || 'Could not send link');
          if (msg) msg.innerHTML = '<b style="color:var(--brand)">Check your inbox.</b> ' + U.esc(d.message || 'The link is on its way.');
          U.toast('Sign-in link requested');
        }).catch(function (err) { if (msg) msg.innerHTML = '<span style="color:var(--coral)">' + U.esc(err.message) + '</span>'; });
    });
    var logout = U.$('#acctLogout');
    if (logout) logout.addEventListener('click', function () {
      fetch('/api/logout', { method: 'POST' }).then(function () { location.hash = '#/'; location.reload(); });
    });
    var cancel = U.$('#acctCancel');
    if (cancel) cancel.addEventListener('click', function () {
      U.modal('<div class="modal-head"><div><div class="eyebrow">Membership</div><h2 style="font-size:26px;letter-spacing:-.05em;margin-top:6px">Cancel at the period end?</h2><p class="sub" style="margin-top:8px">Your access stays open until the renewal date. You can reactivate later.</p></div><button class="icon-btn" data-close>✕</button></div><div class="modal-actions"><button class="btn" data-close>Keep access</button><button class="btn btn-brand" id="acctCancelYes">Cancel plan</button></div>');
      U.$$('#modal-root [data-close]').forEach(function (b) { b.addEventListener('click', U.closeModal); });
      var yes = U.$('#acctCancelYes');
      if (yes) yes.addEventListener('click', function () {
        yes.disabled = true; yes.textContent = 'Cancelling…';
        fetch('/api/cancel', { method: 'POST' }).then(function (r) { return r.json(); }).then(function (d) {
          if (!d.ok) throw new Error(d.error || 'Could not cancel');
          KB.apply(d); U.closeModal(); U.toast('Cancelled — access continues until the renewal date');
          if (global.KAPP) global.KAPP.render();
        }).catch(function (e) { yes.disabled = false; yes.textContent = 'Try again'; U.toast(e.message, 'error'); });
      });
    });
    var billing = U.$('#acctBilling');
    if (billing) billing.addEventListener('click', function () {
      billing.disabled = true; billing.textContent = 'Opening…';
      fetch('/api/billing/portal', { method: 'POST' }).then(function (r) { return r.json(); }).then(function (d) {
        if (!d.ok) throw new Error(d.error || 'Billing portal unavailable');
        location.href = d.url;
      }).catch(function (e) { billing.disabled = false; billing.textContent = 'Manage billing'; U.toast(e.message, 'error'); });
    });
  }
  KV.account = function () {
    return {
      title: 'Member Account',
      html: '<div class="shell" id="accountRoot" style="padding-top:44px"><div class="acct-loading"><span></span><p>Checking your membership…</p></div></div>',
      mount: function () {
        var root = U.$('#accountRoot');
        Promise.all([
          fetch('/api/me', { cache: 'no-store' }).then(function (r) { return r.json(); }),
          fetch('/api/public-config', { cache: 'no-store' }).then(function (r) { return r.json(); }).catch(function () { return {}; })
        ]).then(function (results) {
          var data = results[0] || {};
          var config = results[1] || {};
          if (!data.ok) throw new Error('Could not load account');
          KB.apply(data);
          root.outerHTML = data.subscription && data.subscription.active ? activeHtml(data, config) : inactiveHtml(data, config);
          bind();
          if (new URLSearchParams(location.search).get('auth') === 'invalid') U.toast('That sign-in link is invalid or expired', 'error');
        }).catch(function (e) {
          root.innerHTML = '<div class="acct-card"><div class="eyebrow">Account</div><h3>Could not load your account.</h3><p class="acct-muted">' + U.esc(e.message) + '</p><a class="btn" href="#/pricing">View plans</a></div>';
        });
      }
    };
  };
})(window);