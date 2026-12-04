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
  function planName(id) { return id === 'demo' ? 'Demo' : id === 'founder' ? 'Founder' : id && id.indexOf('club') === 0 ? 'Club' : 'Pro'; }
  function planAmount(id) {
if (id === 'demo') return 'Free · 7 days';
if (id === 'founder') return 'Complimentary';
    var p = KB.plan(id);
    return p ? euro(p.amount) + '/' + (p.interval === 'year' ? 'year' : 'month') : '';
  }
  function founderCard(data) {
var configured = !!(data && data.founderConfigured);
return '<details class="acct-card acct-founder"><summary><span class="eyebrow no-rule">Founder access</span><b>Unlock the owner workspace</b></summary>' +
(configured ? '<p class="acct-muted">Private lifetime access for the Kestrel founder. Enter the owner code once on this browser. It opens every plan feature, including competition creation, without a payment method.</p>' +
'<form id="founderForm" class="acct-form"><input id="founderCode" type="password" autocomplete="off" placeholder="Founder code" required><input id="founderName" type="text" autocomplete="name" placeholder="Your name"><input id="founderEmail" type="email" autocomplete="email" placeholder="you@club.com" value="' + U.esc((data.user && data.user.email) || '') + '"><button class="btn btn-brand" type="submit">Unlock founder</button></form><p class="fine" id="founderMsg">Lifetime access · no card · private to you.</p>' : '<p class="acct-muted">Founder access is not configured on this installation. The owner must set <span class="mono">KESTREL_OWNER_CODE</span> in the environment.</p>') +
'</details>';
}
function signInCard(data) {
    if (!data || data.emailProvider !== 'resend') {
      return '<div class="acct-card acct-quiet"><div class="eyebrow no-rule">Session</div><h3>This browser is signed in.</h3><p class="acct-muted">Email delivery is not connected on this installation, so there is no sign-in link to wait for. Keep this browser to stay signed in. The owner can restore this account directly if needed.</p></div>';
    }
    return '<div class="acct-card"><div class="eyebrow no-rule">Sign in elsewhere</div><h3>Email me a sign-in link</h3><p>Use the email on your membership. The link is valid for 30 minutes and opens this account on any device.</p>' +
      '<form id="magicForm" class="acct-form"><input id="magicEmail" type="email" autocomplete="email" placeholder="you@club.com" required><button class="btn" type="submit">Send link</button></form><p class="fine" id="magicMsg">No password to remember.</p></div>';
  }
  function emailCard(data) {
    var u = (data && data.user) || {};
    var complete = !!(u.email && u.country && u.club && u.division && u.role);
    var form = '<form class="acct-form is-profile" id="acctProfileForm">' +
      '<div class="field span-2"><label for="acctEmail">' + U.esc(U.t('account.email')) + '</label><input class="input" id="acctEmail" type="email" autocomplete="email" placeholder="you@club.com" required value="' + U.esc(u.email || '') + '"></div>' +
      '<div class="field"><label for="acctCountry">' + U.esc(U.t('account.country')) + '</label><select class="select" id="acctCountry" required>' + U.countryOptions(u.country || '') + '</select></div>' +
      '<div class="field"><label for="acctClub">' + U.esc(U.t('account.club')) + '</label><input class="input" id="acctClub" type="text" maxlength="120" placeholder="' + U.esc(U.t('demo.clubPlaceholder')) + '" value="' + U.esc(u.club || '') + '"></div>' +
      '<div class="field"><label for="acctDivision">' + U.esc(U.t('account.division')) + '</label><select class="select" id="acctDivision"><option value="">' + U.esc(U.t('demo.choose')) + '</option>' + U.optionList('division', ['professional','semiPro','academy','amateur','youth','other'], u.division || '') + '</select></div>' +
      '<div class="field"><label for="acctRole">' + U.esc(U.t('account.role')) + '</label><select class="select" id="acctRole"><option value="">' + U.esc(U.t('demo.choose')) + '</option>' + U.optionList('role', ['player','coach','scout','analyst','director','fan','other'], u.role || '') + '</select></div>' +
      '<button class="btn btn-brand acct-submit" type="submit">' + U.esc(U.t('account.save')) + '</button>' +
      '<p class="fine" id="acctEmailMsg">' + U.esc(U.t('account.fine')) + '</p></form>';
    if (complete) {
      return '<details class="acct-card acct-profile-edit"><summary><span class="eyebrow no-rule">' + U.esc(U.t('account.profile')) + '</span><b>' + U.esc(U.t('account.editProfile', null, 'Edit profile')) + '</b></summary>' +
        '<p class="acct-muted">' + U.esc(U.t('account.editSub', null, 'Keep your country, club, level and role current. Changes apply immediately.')) + '</p>' + form + '</details>';
    }
    return '<section class="acct-card acct-demo" aria-label="Complete account profile"><div class="acct-card-top"><div><div class="eyebrow no-rule">' + U.esc(U.t('account.profile')) + '</div><h3>' + U.esc(U.t('account.completeTitle')) + '</h3></div><span class="badge">' + U.esc(U.t('account.badge')) + '</span></div>' +
      '<p class="acct-muted">' + U.esc(U.t('account.completeSub')) + '</p>' + form + '</section>';
  }
  function activeHtml(data, config) {
    var s = data.subscription || {};
    var u = data.user || {};
    var stores = (config && config.storeUrls) || {};
    var free = data.billing === 'unconfigured' || data.demoPayments;
    var founder = s.plan === 'founder';
    var demo = s.plan === 'demo';
    var days = Math.max(0, Number(s.daysLeft) || 0);
    var when = demo ? 'Demo ends' : s.cancelAtPeriodEnd ? 'Access ends' : 'Next renewal';
    var planLabel = planName(s.plan);
    var sealNote = demo ? days + (days === 1 ? ' day left' : ' days left') : founder ? 'Lifetime' : free ? 'Test phase' : 'Active';
    var intro = demo ? 'Every workbench feature is open for ' + days + (days === 1 ? ' more day' : ' more days') + '. No card, no charge. When the demo ends, the existing plans appear here.' : 'Your Kestrel workspace is active. The player database, live models, AI Scout, Intelligence Lab and reports are open on this account.';
    var membershipText = demo ? 'Free 7-day demo. No card, no charge. The full workbench is open. When the demo ends, the existing plans appear here.' : founder ? 'Complimentary founder access. Every feature is unlocked, including competition creation. No billing, no renewal, no cancellation.' : free ? 'Test phase. No charge, no card, no renewal, nothing to cancel.' : (s.cancelAtPeriodEnd ? 'Cancelled. Your access remains open until ' + date(s.endsAt) + '.' : 'Renews automatically. Cancel any time before the next period.');
    return '<div class="page-head acct-head"><div class="shell">' + crumb('Account') +
      '<div class="acct-hero"><div><div class="eyebrow">Member account</div><h1>' + (demo ? 'Your 7-day demo is live' : 'Welcome back' + (u.name ? ', ' + U.esc(u.name.split(' ')[0]) : '') + '.') + '</h1><p class="lab-lede">' + intro + '</p></div>' +
      '<div class="acct-seal"><span class="status-dot"></span><b>' + (demo ? 'Demo access' : planLabel + ' member') + '</b><small>' + sealNote + '</small></div></div></div></div>' +
      '<div class="shell acct-body"><div class="acct-grid">' +
      emailCard(data) +
      '<div class="acct-card acct-plan"><div class="acct-card-top"><div class="eyebrow no-rule">Membership</div><span class="badge">' + (s.active ? 'Active' : 'Inactive') + '</span></div><div class="acct-price">' + (demo ? 'Free · 7 days' : founder ? 'Lifetime' : planAmount(s.plan)) + '</div><p class="acct-muted">' + membershipText + '</p><div class="acct-rows"><div><span>Plan</span><b>' + planLabel + '</b></div>' + (demo ? '<div><span>Demo ends</span><b>' + date(s.endsAt) + '</b></div>' : founder ? '<div><span>Access</span><b>Lifetime</b></div>' : free ? '<div><span>Phase</span><b>Test phase</b></div>' : '<div><span>' + when + '</span><b>' + date(s.endsAt) + '</b></div>') + '<div><span>Member since</span><b>' + date(s.startedAt) + '</b></div></div><div class="acct-actions">' + (demo ? '<a class="btn btn-brand" href="#/players">Open the workbench</a>' : founder ? '<a class="btn btn-brand" href="#/competitions/new">Create a competition</a>' : free ? '<a class="btn btn-brand" href="#/pricing">View plans</a>' : '<button class="btn btn-brand" id="acctBilling">Manage billing</button>' + (s.cancelAtPeriodEnd ? '' : '<button class="btn" id="acctCancel">Cancel plan</button>')) + '</div></div>' +
      '<div class="acct-card"><div class="eyebrow no-rule">' + U.esc(U.t('account.identity')) + '</div><h3>' + U.esc(u.email || '—') + '</h3><div class="acct-rows"><div><span>' + U.esc(U.t('account.name')) + '</span><b>' + U.esc(u.name || '—') + '</b></div><div><span>' + U.esc(U.t('account.country')) + '</span><b>' + U.esc(u.country ? U.countryName(u.country) : '—') + '</b></div>' + (u.club ? '<div><span>' + U.esc(U.t('account.club')) + '</span><b>' + U.esc(u.club) + '</b></div>' : '') + (u.division ? '<div><span>' + U.esc(U.t('account.division')) + '</span><b>' + U.esc(U.optionLabel('division', u.division)) + '</b></div>' : '') + (u.role ? '<div><span>' + U.esc(U.t('account.role')) + '</span><b>' + U.esc(U.optionLabel('role', u.role)) + '</b></div>' : '') + '<div><span>Account ID</span><b class="mono">' + U.esc(String(u.id || '').slice(0, 12)) + '</b></div></div><p class="acct-muted">' + (data.emailProvider === 'resend' ? 'This email is your key to the account. Keep it current; receipts and sign-in links go here.' : 'This email identifies your account and is how we match your billing details to this membership.') + '</p></div>' +
      '<div class="acct-card"><div class="eyebrow no-rule">Mobile</div><h3>Kestrel in your pocket.</h3><p class="acct-muted">Install the private build, then sign in with the same email.</p><div class="acct-store-row">' +
      '<a class="btn" href="' + (stores.ios ? U.esc(stores.ios) : '#/apps') + '" target="' + (stores.ios ? '_blank' : '_self') + '" rel="noopener">App Store' + (stores.ios ? '' : ' · beta') + '</a>' +
      '<a class="btn" href="' + (stores.android ? U.esc(stores.android) : '#/apps') + '" target="' + (stores.android ? '_blank' : '_self') + '" rel="noopener">Google Play' + (stores.android ? '' : ' · beta') + '</a></div><a class="acct-link" href="#/apps">About the mobile app ' + U.icon('external', 12) + '</a></div>' +
      founderCard(data) +
      signInCard(data) +
      '<div class="acct-card acct-quiet"><div class="eyebrow no-rule">Session</div><h3>Sign out of this browser.</h3><p class="acct-muted">Your membership stays active. Use a sign-in link to return.</p><button class="btn" id="acctLogout">Sign out</button></div>' +
      '</div></div>';
  }
  function inactiveHtml(data, config) {
    var u = (data && data.user) || {};
    var sub = (data && data.subscription) || {};
    var payment = (config && config.paymentLink) || '';
    var liveBilling = !!(data && (data.billing === 'paddle' || data.billing === 'stripe'));
    var pending = !!(u.request && u.request.status === 'pending');
    var canEmail = !!(data && data.emailProvider === 'resend');
    var requested = pending ? planName(u.request.plan) : '';
    var demoUsed = !!(u.demoUsed || sub.plan === 'demo');
    var demoEnded = demoUsed && !sub.active;
    var demoAvailable = !demoUsed && data.demoAvailable !== false;
    var proM = KB.plan('pro-monthly'), proY = KB.plan('pro-yearly'), clubP = KB.plan('club-monthly');
    var priceRows = '<div class="acct-rows"><div><span>Pro</span><b>' + euro(proM.amount) + '/' + proM.interval + '</b></div><div><span>Pro annual</span><b>' + euro(proY.amount) + '/' + proY.interval + '</b></div><div><span>Club</span><b>' + euro(clubP.amount) + '/' + clubP.interval + '</b></div></div>';
    var demoBanner = demoAvailable ? '<section class="acct-card acct-demo" aria-label="Free demo access"><div class="acct-card-top"><div><div class="eyebrow no-rule">Demo access</div><h3>Try Kestrel free for 7 days.</h3></div><span class="badge">No card</span></div><p class="acct-muted">This is a separate demo entry, not a pricing plan. Open the full workbench free for 7 days. When the demo expires, it closes automatically and the existing plans appear here.</p><div class="acct-actions"><button class="btn btn-brand" id="demoBtn" type="button">Ask for a demo</button><span class="fine" id="demoMsg">Email required · one 7-day demo per account · no charge.</span></div></section>' : '';
    return '<div class="page-head acct-head"><div class="shell">' + crumb('Account') +
      '<div class="acct-hero"><div><div class="eyebrow">Member account</div><h1>' + (demoEnded ? 'Your 7-day demo has ended.' : pending ? 'Your account is ready.' : 'The workbench is one plan away.') + '</h1><p class="lab-lede">' + (demoEnded ? 'Your free demo is closed. Choose one of the plans below to reopen the full workbench.' : pending ? 'Your ' + U.esc(requested) + ' plan request is saved on this browser. No email is needed; the workbench opens automatically.' : canEmail ? 'There is no active membership on this browser. Choose a plan to open the analysis, ask for a 7-day demo, or sign in with the email you used at checkout.' : 'There is no active membership on this browser. Choose a plan, ask for a 7-day demo, and the full workbench opens immediately. No charge. Your account stays signed in here.') + '</p></div>' +
      '<div class="acct-seal ' + (pending ? 'is-pending' : 'is-off') + '"><span class="status-dot"></span><b>' + (demoEnded ? 'Demo ended' : pending ? requested + ' saved' : 'No active plan') + '</b><small>' + (demoEnded ? 'Choose a plan' : pending ? 'Opening automatically' : 'Locked') + '</small></div></div></div></div>' +
      '<div class="shell acct-body">' +
      demoBanner +
      '<div class="acct-grid">' +
      emailCard(data) +
      '<div class="acct-card acct-plan"><div class="eyebrow no-rule">Membership</div><h3>' + (demoEnded ? 'Choose a plan to continue.' : pending ? 'Access is being prepared.' : 'Unlock the workbench.') + '</h3><p class="acct-muted">' + (demoEnded ? 'Your 7-day demo has ended. The plans already available on Kestrel are below; choose one to reopen the workbench.' : pending ? 'Your account and plan are saved. Access opens automatically on this browser; there is no approval queue.' : 'One plan opens the full player database, live match layer, AI Scout, Intelligence Lab, shortlists and reports. It opens immediately during the test phase. No charge. Or ask for a free 7-day demo first.') + '</p>' + priceRows + '<div class="acct-actions"><a class="btn btn-brand" href="#/pricing">' + (demoEnded ? 'Choose a plan' : pending ? 'Review plans' : (payment ? 'Choose a plan' : 'View plans')) + '</a>' + (pending ? '<button class="btn" id="acctRefresh" type="button">Check status</button>' : '<a class="btn" href="#/apps">Mobile beta</a>') + '</div><p class="fine">' + (demoEnded ? 'Your demo is over. Pick any plan to continue.' : pending ? 'No email is sent. Your account is already signed in here.' : canEmail ? 'Already paid? Use the sign-in link on the right with your checkout email.' : 'Choose a plan to open the workbench. No card and no email are required during the test phase.') + '</p></div>' +
      '<div class="acct-card"><div class="eyebrow no-rule">Current browser</div><h3>' + U.esc(u.email || 'No email linked yet') + '</h3><div class="acct-rows"><div><span>Status</span><b>' + (demoEnded ? 'Demo ended' : pending ? 'Opening automatically' : 'Not active') + '</b></div>' + (pending ? '<div><span>Plan</span><b>' + U.esc(requested) + '</b></div>' : '') + '<div><span>Account ID</span><b class="mono">' + U.esc(String(u.id || '').slice(0, 12)) + '</b></div></div><p class="acct-muted">' + (demoEnded ? 'The demo closed automatically after 7 days. Your account remains here; choose a plan when you are ready.' : pending ? 'This account is tied to this browser. No email delivery or manual approval is required.' : canEmail ? 'If your payment used another browser, sign in with that email below. We will reconnect this browser to the membership.' : 'This account is tied to this browser. No email delivery is configured; choose a plan to continue.') + '</p></div>' +
      founderCard(data) +
      signInCard(data) +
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
    var profileForm = U.$('#acctProfileForm');
    if (profileForm) profileForm.addEventListener('submit', function (e) {
      e.preventDefault();
      var msg = U.$('#acctEmailMsg');
      var btn = profileForm.querySelector('button[type="submit"]');
      var mail = (U.$('#acctEmail') || {}).value || '';
      var country = (U.$('#acctCountry') || {}).value || '';
      if (!mail) { U.toast(U.t('demo.errorEmail'), 'error'); return; }
      if (!country) { U.toast(U.t('demo.errorCountry'), 'error'); return; }
      var payload = {
        email: mail, country: country,
        club: (U.$('#acctClub') || {}).value || '',
        division: (U.$('#acctDivision') || {}).value || '',
        role: (U.$('#acctRole') || {}).value || ''
      };
      try { payload.locale = navigator.language || ''; } catch (err) {}
      btn.disabled = true; btn.textContent = U.t('account.saving');
      fetch('/api/profile', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
        .then(function (r) { return r.json(); }).then(function (d) {
          if (!d.ok) throw new Error(d.error || 'Could not save your profile');
          KB.apply(d);
          U.toast(U.t('account.saved', null, 'Profile saved'));
          if (global.KAPP) global.KAPP.render();
        }).catch(function (err) {
          btn.disabled = false; btn.textContent = U.t('account.save');
          if (msg) msg.innerHTML = '<span style="color:var(--coral)">' + U.esc(err.message) + '</span>';
        });
    });
    var demoBtn = U.$('#demoBtn');
    if (demoBtn) demoBtn.addEventListener('click', function () {
      KB.promptDemo({
        after: function () { if (global.KAPP) global.KAPP.render(); },
        onUsed: function () { if (global.KAPP) global.KAPP.render(); }
      });
    });
    var founderForm = U.$('#founderForm');
if (founderForm) founderForm.addEventListener('submit', function (e) {
e.preventDefault();
var btn = founderForm.querySelector('button');
var msg = U.$('#founderMsg');
btn.disabled = true; btn.textContent = 'Unlocking…';
fetch('/api/founder', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: (U.$('#founderCode') || {}).value || '', name: (U.$('#founderName') || {}).value || '', email: (U.$('#founderEmail') || {}).value || '' }) })
.then(function (r) { return r.json(); }).then(function (d) {
if (!d.ok) throw new Error(d.error || 'Could not unlock founder access');
KB.apply(d);
if (msg) msg.innerHTML = '<b style="color:var(--brand)">Founder access active.</b> Lifetime workspace unlocked.';
U.toast('Founder access unlocked');
setTimeout(function () { if (global.KAPP) global.KAPP.render(); }, 300);
}).catch(function (err) { btn.disabled = false; btn.textContent = 'Unlock founder'; if (msg) msg.innerHTML = '<span style="color:var(--coral)">' + U.esc(err.message) + '</span>'; });
});
var refresh = U.$('#acctRefresh');
    if (refresh) refresh.addEventListener('click', function () {
      refresh.disabled = true; refresh.textContent = 'Checking…';
      fetch('/api/me', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (d) {
        if (d.ok && d.subscription && d.subscription.active) { KB.apply(d); location.reload(); return; }
        refresh.disabled = false; refresh.textContent = 'Check status';
        U.toast('Still pending — no email needed. Check back here.');
      }).catch(function () { refresh.disabled = false; refresh.textContent = 'Check status'; U.toast('Could not check status', 'error'); });
    });
    if (refresh) {
      var pendingWatch = setInterval(function () {
        if (!document.body.contains(refresh)) { clearInterval(pendingWatch); return; }
        fetch('/api/me', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (d) {
          if (d.ok && d.subscription && d.subscription.active) { clearInterval(pendingWatch); KB.apply(d); location.reload(); }
        }).catch(function () {});
      }, 20000);
    }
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
      (KB.billing === 'paddle' ? fetch('/api/paddle/portal', { method: 'POST' }) : fetch('/api/billing/portal', { method: 'POST' })).then(function (r) { return r.json(); }).then(function (d) {
        if (!d.ok) throw new Error(d.error || 'Billing portal unavailable');
        location.href = d.url;
      }).catch(function (e) { billing.disabled = false; billing.textContent = 'Manage billing'; U.toast(e.message, 'error'); });
    });
  }
  KV.account = function () {
    return {
      title: U.t('title.account'),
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