/* ==========================================================================
   KESTREL — access, membership and billing
   ========================================================================== */
(function (global) {
  'use strict';
  var U = global.KIT;
  var KB = global.KB = {};
  KB.state = null;
  KB.ready = false;
  KB.demo = false;
KB.billing = 'unconfigured';
  KB.FALLBACK = [
    { id: 'pro-monthly', name: 'Pro', amount: 19, currency: 'EUR', interval: 'month', days: 30 },
    { id: 'pro-yearly', name: 'Pro', amount: 180, currency: 'EUR', interval: 'year', days: 365 },
    { id: 'club-monthly', name: 'Club', amount: 49, currency: 'EUR', interval: 'month', days: 30 }
  ];

  function euro(v) { return '€' + v; }
  KB.plan = function (id) {
    var plans = (KB.state && KB.state.plans) || KB.FALLBACK;
    return plans.filter(function (p) { return p.id === id; })[0] || plans[0];
  };
  KB.sub = function () { return (KB.state && KB.state.subscription) || { status: 'inactive', trial: false, daysLeft: 0, active: false, expired: true }; };
  KB.isPremium = function () { var s = KB.sub(); return !!s.active; };

  KB.apply = function (data) {
    if (!data || !data.ok) return;
    var at = Number(data.serverTime) || Date.now();
    if (KB._stateAt && at < KB._stateAt) return;
    KB._stateAt = at;
    KB.state = data;
    KB.ready = true;
KB.billing = data.billing || KB.billing || 'unconfigured';
if (KB.paintPricing) KB.paintPricing();
    var s = data.subscription || {};
    var req = data.user && data.user.request;
    var pending = !!(req && req.status === 'pending');
    var btn = U.$('#trialBtn');
    var label = U.$('#trialLabel');
    if (btn) {
      btn.classList.remove('is-trial', 'is-active', 'is-expired');
      btn.classList.add(s.active ? 'is-active' : 'is-expired');
      if (label) label.textContent = s.active ? (s.plan === 'demo' ? 'Demo' : s.plan && s.plan.indexOf('club') === 0 ? 'Club' : 'Pro') : (pending ? 'Saved' : 'Membership');
      btn.title = s.active ? 'Membership active — open your account' : 'Unlock the Kestrel workbench';
    }
    btn && btn.setAttribute('aria-label', (s.active ? 'Membership active' : 'Membership options') + ' — open account');
    U.$$('[data-kb-plan]').forEach(function (el) { el.classList.toggle('current', s.active && s.plan === el.getAttribute('data-kb-plan')); });
    U.$$('[data-buy]').forEach(function (b) {
      if (!b._label) b._label = b.textContent;
      var cur = s.active && b.getAttribute('data-buy') === s.plan;
      b.disabled = cur;
      b.classList.toggle('is-current', cur);
      b.textContent = cur ? 'Current plan' : b._label;
    });
    var stateEls = U.$$('[data-kb-state]');
    stateEls.forEach(function (el) {
      el.textContent = s.active ? 'Your ' + (s.plan.indexOf('club') === 0 ? 'Club' : 'Pro') + ' plan is active.' : (pending ? 'Your ' + KB.plan(req.plan).label + ' plan is saved. Access opens automatically.' : 'No active plan. Choose a plan to unlock the workbench.');
    });
    global.dispatchEvent(new Event('kestrel:access'));
  };

  KB.paintPricing = function () {
var live = KB.billing === 'paddle' || KB.billing === 'stripe';
var paddle = KB.billing === 'paddle';
var lede = U.$('#pricingLede');
if (lede) lede.textContent = live
? 'The public site shows the product. The workbench is private: 15,000+ player profiles, live match models, AI Scout, Intelligence Lab and report tools. Choose a plan and unlock the full workbench. Checkout is secure, billed in euros, and you can cancel any time.'
: 'The public site shows the product. The workbench is private: 15,000+ player profiles, live match models, AI Scout, Intelligence Lab and report tools. Choose a plan, create your account and the full workbench opens immediately. Plans are priced at €19/month, €180/year and €49/month. Payment is waived during the test phase.';
U.$$('.price-card[data-kb-plan]').forEach(function (card) {
var plan = KB.plan(card.getAttribute('data-kb-plan'));
var amount = card.querySelector('.price-num');
var fine = card.querySelector('.price-fine');
    if (amount) amount.innerHTML = euro(plan.amount) + '<small>/' + plan.interval + '</small>';
if (fine) fine.textContent = live ? (paddle ? 'Secure checkout by Paddle · cancel any time' : 'Secure checkout by Stripe') : euro(plan.amount) + '/' + plan.interval + ' · test phase · no charge today';
});
var note = U.$('#pricingNote');
if (note) note.innerHTML = live
? U.icon('shield', 16) + ' Secure checkout by Paddle' + U.icon('zap', 15) + ' Instant workbench access' + U.icon('check', 15) + ' Cancel any time' + U.icon('lock', 15) + ' Private member workspace'
: note.innerHTML;
var faq = U.$$('.pricing-faq details');
if (faq[0]) { var p = faq[0].querySelector('p'); if (p) p.textContent = live ? 'Your account is created or refreshed and the full workbench opens as soon as Paddle confirms your payment: player database, live centre, AI Scout, Intelligence Lab, shortlists and reports.' : p.textContent; }
if (faq[1]) { var p2 = faq[1].querySelector('p'); if (p2) p2.textContent = live ? 'Yes. Your plan is billed securely by Paddle, our merchant of record, in euros. Paddle handles card details and tax; Kestrel never sees your card number.' : p2.textContent; }
if (faq[3]) { var p4 = faq[3].querySelector('p'); if (p4) p4.textContent = live ? 'Cancel from your account in one click or from the Paddle customer portal. Your access stays open until the end of the paid period.' : p4.textContent; }
};

KB.pollPaddle = function (attempts) {
var left = typeof attempts === 'number' ? attempts : 4;
function again() {
return fetch('/api/paddle/confirm', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({}) })
.then(function (r) { return r.json(); })
.then(function (data) {
if (data && data.ok) {
KB.apply(data);
try { localStorage.removeItem('kestrel_paddle_txn'); } catch (e) {}
U.toast('Subscription active — welcome to Kestrel');
if (window.history && history.replaceState) history.replaceState(null, '', location.pathname + '#/account');
if (window.KAPP && KAPP.render) KAPP.render();
return data;
}
if (left > 0) { left -= 1; setTimeout(again, 3000); return null; }
U.toast('Payment received. Access opens as soon as Paddle confirms it — refresh in a moment.');
return null;
}).catch(function () {
if (left > 0) { left -= 1; setTimeout(again, 3000); }
return null;
});
}
return again();
};
KB.confirmPaddle = function (transactionId) {
return fetch('/api/paddle/confirm', {
method: 'POST', headers: { 'Content-Type': 'application/json' },
body: JSON.stringify({ transactionId: transactionId || '' })
}).then(function (r) { return r.json(); }).then(function (data) {
if (!data.ok) throw new Error(data.error || 'Could not confirm checkout');
KB.apply(data);
try { localStorage.removeItem('kestrel_paddle_txn'); } catch (e) {}
U.toast('Subscription active — welcome to Kestrel');
if (window.history && history.replaceState) history.replaceState(null, '', location.pathname + '#/account');
return data;
}).catch(function (e) { U.toast(e.message, 'error'); return null; });
};
KB.confirmStripe = function (sessionId) {
    return fetch('/api/stripe/confirm', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: sessionId })
    }).then(function (r) { return r.json(); }).then(function (data) {
      if (!data.ok) throw new Error(data.error || 'Could not confirm checkout');
      KB.apply(data);
      U.toast('Subscription active — welcome to Kestrel Pro');
      if (window.history && history.replaceState) history.replaceState(null, '', location.pathname + '#/account');
      return data;
    }).catch(function (e) { U.toast(e.message, 'error'); return null; });
  };

  KB.startDemo = function (input) {
    var payload = typeof input === 'string' || !input ? { email: input || '' } : {
      email: input.email || '', country: input.country || '', club: input.club || '',
      division: input.division || '', role: input.role || ''
    };
    try {
      var language = navigator.language || '';
      payload.locale = language;
      payload.timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
      if (!payload.country && U.detectCountry) payload.country = U.detectCountry();
    } catch (e) {}
    return fetch('/api/demo', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
      .then(function (r) { return r.json(); }).then(function (data) {
        if (!data.ok) throw new Error(data.error || 'Could not start the demo');
        KB.apply(data);
        return data;
      });
  };

  KB.promptDemo = function (opts) {
    opts = opts || {};
    if (!KB.ready) {
      KB.init().then(function () { KB.promptDemo(opts); }).catch(function (err) { U.toast(err.message || 'Could not open the demo', 'error'); });
      return;
    }
    if (KB.sub().active) {
      U.toast('Your Kestrel access is already active.');
      location.hash = opts.activeHash || '#/players';
      return;
    }
    var user = KB.state && KB.state.user;
    if (user && user.demoUsed) {
      U.toast('The 7-day demo has already been used on this account. Choose a plan to continue.');
      if (opts.onUsed) opts.onUsed();
      return;
    }
    var email = (user && user.email) || '';
    var country = (user && user.country) || (U.detectCountry ? U.detectCountry() : '');
    var club = (user && user.club) || '';
    var division = (user && user.division) || '';
    var role = (user && user.role) || '';
    U.modal('<div class="modal-head"><div><div class="eyebrow">' + U.esc(U.t('demo.eyebrow')) + '</div><h2 style="font-size:28px;letter-spacing:-.05em;margin-top:6px">' + U.esc(U.t('demo.title')) + '</h2><p class="sub" style="margin-top:8px">' + U.esc(U.t('demo.sub')) + '</p></div><button class="icon-btn" data-close aria-label="Close">✕</button></div>' +
      '<form id="demoStartForm"><div class="modal-body"><div class="demo-fields">' +
      '<div class="field span-2"><label for="demoEmail">' + U.esc(U.t('demo.email')) + '</label><input id="demoEmail" class="input" type="email" placeholder="' + U.esc(U.t('demo.emailPlaceholder')) + '" autocomplete="email" required value="' + U.esc(email) + '"></div>' +
      '<div class="field"><label for="demoCountry">' + U.esc(U.t('demo.country')) + '</label><select id="demoCountry" class="select" required>' + U.countryOptions(country) + '</select></div>' +
      '<div class="field"><label for="demoClub">' + U.esc(U.t('demo.club')) + '</label><input id="demoClub" class="input" type="text" placeholder="' + U.esc(U.t('demo.clubPlaceholder')) + '" maxlength="120" value="' + U.esc(club) + '"></div>' +
      '<div class="field"><label for="demoDivision">' + U.esc(U.t('demo.division')) + '</label><select id="demoDivision" class="select"><option value="">' + U.esc(U.t('demo.choose')) + '</option>' + U.optionList('division', ['professional','semiPro','academy','amateur','youth','other'], division) + '</select></div>' +
      '<div class="field"><label for="demoRole">' + U.esc(U.t('demo.role')) + '</label><select id="demoRole" class="select"><option value="">' + U.esc(U.t('demo.choose')) + '</option>' + U.optionList('role', ['player','coach','scout','analyst','director','fan','other'], role) + '</select></div>' +
      '</div>' +
      '<div class="modal-actions"><button class="btn btn-brand" id="demoStartBtn" type="submit">' + U.esc(U.t('demo.start')) + '</button><button class="btn" data-close type="button">' + U.esc(U.t('demo.notNow')) + '</button></div>' +
      '<p class="fine" id="demoFormMsg">' + U.esc(U.t('demo.fine')) + '</p></div></form>');
    U.$$('#modal-root [data-close]').forEach(function (b) { b.addEventListener('click', U.closeModal); });
    var form = U.$('#demoStartForm');
    if (!form) return;
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var mail = (U.$('#demoEmail') || {}).value || '';
      var country = (U.$('#demoCountry') || {}).value || '';
      var club = (U.$('#demoClub') || {}).value || '';
      var division = (U.$('#demoDivision') || {}).value || '';
      var role = (U.$('#demoRole') || {}).value || '';
      var btn = U.$('#demoStartBtn');
      var msg = U.$('#demoFormMsg');
      if (!mail) { U.toast(U.t('demo.errorEmail'), 'error'); return; }
      if (!country) { U.toast(U.t('demo.errorCountry'), 'error'); return; }
      btn.disabled = true; btn.textContent = U.t('demo.working');
      KB.startDemo({ email: mail, country: country, club: club, division: division, role: role }).then(function () {
        U.closeModal();
        U.toast(U.t('demo.active'));
        if (opts.after) opts.after(); else location.hash = '#/players';
      }).catch(function (err) {
        btn.disabled = false; btn.textContent = U.t('demo.start');
        if (/already has access/i.test(err.message)) { U.closeModal(); location.hash = opts.activeHash || '#/players'; return; }
        if (/already been used/i.test(err.message)) { U.closeModal(); U.toast(err.message); if (opts.onUsed) opts.onUsed(); return; }
        if (msg) msg.innerHTML = '<span style="color:var(--coral)">' + U.esc(err.message) + '</span>';
      });
    });
  };

  KB.init = function () {
    var btn = U.$('#trialBtn');
    if (btn) btn.addEventListener('click', function () {
      if (KB.sub().active) location.hash = '#/account';
      else location.hash = '#/pricing';
    });
    return fetch('/api/me', { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (data) {
        KB.demo = !!data.demoPayments;
        KB.billing = data.billing || 'unconfigured';
        KB.apply(data);
        var q = new URLSearchParams(location.search || '');
        if (q.get('billing') === 'success' && KB.billing === 'paddle') {
if (KB.sub().active) {
if (window.history && history.replaceState) history.replaceState(null, '', location.pathname + '#/account');
return data;
}
var pendingTxn = '';
try { pendingTxn = localStorage.getItem('kestrel_paddle_txn') || ''; } catch (e) {}
KB.pollPaddle(4);
return data;
}
if (q.get('billing') === 'success' && q.get('session_id')) return KB.confirmStripe(q.get('session_id'));
        if (q.get('billing') === 'success' && !q.get('session_id')) U.toast('Payment received — refreshing access');
        return data;
      })
      .catch(function () { KB.ready = false; return null; });
  };

  KB.checkout = function (planId, email, name) {
    if (KB.billing === 'paddle' && KB.openPaddleCheckout && KB.paddle && KB.paddle.config && KB.paddle.config.enabled) return KB.openPaddleCheckout(planId, email);
    return fetch(KB.billing === 'paddle' ? '/api/paddle/checkout' : '/api/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ plan: planId, email: email || '', name: name || '' })
    }).then(function (r) { return r.json(); }).then(function (data) {
      if (!data.ok) {
        if (data.code === 'PAYMENT_SETUP') {
 if (KB.billing === 'paddle') throw new Error('Paddle checkout is not fully configured. Add all three price IDs in the owner environment.');
 KB.requestAccess(planId, email, name); return;
 }
        throw new Error(data.error || 'Checkout unavailable');
      }
      if (data.url) {
if (data.transactionId) { try { localStorage.setItem('kestrel_paddle_txn', data.transactionId); } catch (e) {} }
location.href = data.url; return;
}
      KB.demo = true;
      KB.demoCheckout(data.plan, email);
    });
  };

  KB.requestAccess = function (planId, email, name) {
    var plans = (KB.state && KB.state.plans) || KB.FALLBACK;
    var plan = plans.filter(function (p) { return p.id === planId; })[0] || plans[0];
    U.modal('<div class="modal-head"><div><div class="eyebrow">Member account</div><h2 style="font-size:28px;letter-spacing:-.05em;margin-top:6px">Create your account.</h2><p class="sub" style="margin-top:8px">The test phase has no charge: no card, no approval, no email link. Create your account on this browser and the full workbench opens immediately.</p></div><button class="icon-btn" data-close aria-label="Close">✕</button></div>' +
      '<div class="field"><label for="reqName">Name</label><input id="reqName" type="text" placeholder="Your name" autocomplete="name" value="' + U.esc(name || '') + '"></div>' +
      '<div class="field"><label for="reqEmail">Email</label><input id="reqEmail" type="email" placeholder="you@club.com" value="' + U.esc(email || '') + '" autocomplete="email"></div>' +
      '<div class="checkout-summary"><div><span>Plan</span><b>' + U.esc(plan.label) + '</b></div><div><span>Price</span><b>' + euro(plan.amount) + '/' + plan.interval + '</b></div><div><span>Phase</span><b>Test phase</b></div><div><span>Today</span><b>€0</b></div></div>' +
      '<div class="modal-actions"><button class="btn btn-brand" id="reqSend">Create my account</button><button class="btn" data-close>Not now</button></div>' +
      '<p class="fine">No payment is collected during the test phase. Your account stays signed in on this browser.</p>');
    U.$$('#modal-root [data-close]').forEach(function (b) { b.addEventListener('click', U.closeModal); });
    var send = U.$('#reqSend');
    if (send) send.addEventListener('click', function () {
      var mail = (U.$('#reqEmail') || {}).value || '';
      var name = (U.$('#reqName') || {}).value || '';
      if (!mail) { U.toast('Enter your email to create the account', 'error'); return; }
      send.disabled = true; send.textContent = 'Creating…';
      fetch('/api/access-request', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ plan: plan.id, email: mail, name: name }) })
        .then(function (r) { return r.json(); }).then(function (d) {
          if (!d.ok) throw new Error(d.error || 'Could not create the account');
          if (d.sent && !d.user) {
            send.disabled = false; send.textContent = 'Create my account';
            U.closeModal();
            U.toast(d.message || 'Check your inbox for a sign-in link');
            return;
          }
          KB.apply(d);
          U.closeModal();
          location.hash = '#/account';
          U.toast('Account created — workbench open');
        }).catch(function (e) { send.disabled = false; send.textContent = 'Create my account'; U.toast(e.message, 'error'); });
    });
  };

  KB.demoCheckout = function (plan, email) {
    U.modal('<div class="modal-head"><div><div class="eyebrow">Test access</div><h2 style="font-size:26px;letter-spacing:-.045em;margin-top:6px">' + plan.name + ' · ' + euro(plan.amount) + '/' + plan.interval + '</h2></div><button class="icon-btn" data-close aria-label="Close">✕</button></div>' +
      '<div class="checkout-summary"><div><span>Plan</span><b>' + plan.label + '</b></div><div><span>Billing</span><b>' + (plan.interval === 'year' ? 'Annual' : 'Monthly') + '</b></div><div><span>Today</span><b>' + euro(plan.amount) + '</b></div></div>' +
      '<div class="demo-note">' + U.icon('shield', 16) + '<div><b>Test mode — no charge.</b><span>Stripe keys are not configured on this installation, so no payment details are collected. Activating records an active subscription locally so the full product can be tested end to end.</span></div></div>' +
      '<div class="field"><label for="coEmail">Email for the receipt</label><input id="coEmail" type="email" placeholder="you@club.com" value="' + U.esc(email || '') + '"></div>' +
      '<div class="modal-actions"><button class="btn btn-brand" id="coActivate">Activate ' + plan.name + ' access</button><button class="btn" data-close>Cancel</button></div>' +
      '<p class="fine">With Stripe configured, this becomes a hosted Checkout session. Card data never touches Kestrel servers.</p>');
    U.$$('#modal-root [data-close]').forEach(function (b) { b.addEventListener('click', U.closeModal); });
    var act = U.$('#coActivate');
    if (act) act.addEventListener('click', function () {
      act.disabled = true; act.textContent = 'Activating…';
      fetch('/api/activate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ plan: plan.id, email: (U.$('#coEmail') || {}).value || '' }) })
        .then(function (r) { return r.json(); }).then(function (d) {
          if (!d.ok) throw new Error(d.error || 'Could not activate');
          KB.apply(d); U.closeModal(); U.toast(plan.name + ' access is open');
          location.hash = '#/account';
          if (global.KAPP) global.KAPP.render();
        }).catch(function (e) { act.disabled = false; act.textContent = 'Try again'; U.toast(e.message, 'error'); });
    });
  };

  KB.open = function (opts) {
    opts = opts || {};
    var s = KB.sub();
    if (!KB.ready) KB.init();
    var plans = (KB.state && KB.state.plans) || KB.FALLBACK;
    var proM = plans.filter(function (p) { return p.id === 'pro-monthly'; })[0] || plans[0];
    var proY = plans.filter(function (p) { return p.id === 'pro-yearly'; })[0];
    var club = plans.filter(function (p) { return p.id === 'club-monthly'; })[0];
    var until = s.endsAt ? new Date(s.endsAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
    var free = KB.billing === 'unconfigured' || KB.demo;
    var status = s.active ? 'You are on ' + (s.plan.indexOf('club') === 0 ? 'Club' : 'Pro') + (s.cancelAtPeriodEnd ? '. Access ends on ' + until + '.' : '.') : (free ? 'Test phase — prices are shown in euros and payment is currently waived. Choose a plan and the full workbench opens immediately.' : 'Your membership is not active. Choose a plan to unlock the workbench.');
    var contact = s.active ? '' : '<div class="checkout-identity"><div class="field"><label for="kbName">Name</label><input id="kbName" type="text" autocomplete="name" placeholder="Your name"></div><div class="field"><label for="kbEmail">Email</label><input id="kbEmail" type="email" autocomplete="email" placeholder="you@club.com"></div></div>';
var cancelUI = s.active ? (s.cancelAtPeriodEnd ? '<span class="fine">Cancels on ' + until + '</span>' : (free ? '' : '<button class="link-btn" id="kbCancel" type="button">Cancel subscription</button>')) : '';
    U.modal('<div class="modal-head"><div><div class="eyebrow">Kestrel access</div><h2 style="font-size:28px;letter-spacing:-.05em;margin-top:6px">Choose your edge.</h2><p class="sub" style="margin-top:8px">' + status + '</p></div><button class="icon-btn" data-close aria-label="Close">✕</button></div>' +
      contact + '<div class="upgrade-grid"><div class="upgrade-card"><div class="eyebrow">Pro</div><div class="up-price">' + euro(proM.amount) + '<small>/month</small></div><p>For independent scouts and analysts.</p><ul><li>Full player database + exports</li><li>Live centre and match models</li><li>AI Scout and Intelligence Lab</li><li>Unlimited shortlists and reports</li></ul><button class="btn btn-brand btn-block" data-buy="' + proM.id + '">Choose Pro</button>' + (proY ? '<button class="link-btn" data-buy="' + proY.id + '">' + (free ? 'or ' + euro(proY.amount) + '/year — test phase' : 'or ' + euro(proY.amount) + '/year — save ' + Math.round((1 - proY.amount / (proM.amount * 12)) * 100) + '%') + '</button>' : '') + '</div>' +
      '<div class="upgrade-card featured"><div class="eyebrow">Club</div><div class="up-price">' + euro(club ? club.amount : 49) + '<small>/month</small></div><p>For recruitment rooms and agencies.</p><ul><li>Everything in Pro</li><li>Shared shortlists and report workspace</li><li>Priority data refresh</li><li>Up to 5 seats</li></ul><button class="btn btn-block" data-buy="' + (club ? club.id : 'club-monthly') + '">Choose Club</button></div></div>' +
      '<div class="upgrade-foot"><span>' + U.icon('shield', 14) + (free ? ' Prices in EUR · test phase. No charge today.' : ' Cancel anytime. Secure hosted checkout.') + '</span><span>' + (free ? 'Test phase access' : (KB.billing === 'stripe' ? 'Stripe secure checkout' : (KB.state && KB.state.paymentLink ? 'Secure payment link' : 'Paddle secure checkout'))) + '</span></div>' +
      (cancelUI ? '<div class="upgrade-cancel">' + cancelUI + '</div>' : ''));
    U.$$('#modal-root [data-close]').forEach(function (b) { b.addEventListener('click', U.closeModal); });
    U.$$('#modal-root [data-buy]').forEach(function (b) { b.addEventListener('click', function () { var id = b.getAttribute('data-buy'); var cardName = (U.$('#kbName') || {}).value || ''; var cardEmail = (U.$('#kbEmail') || {}).value || ''; b.disabled = true; b.textContent = 'Opening…'; KB.checkout(id, cardEmail, cardName).catch(function (e) { b.disabled = false; b.textContent = 'Try again'; U.toast(e.message, 'error'); }); }); });
    var cancelBtn = U.$('#kbCancel');
    if (cancelBtn) cancelBtn.addEventListener('click', function () {
      cancelBtn.disabled = true; cancelBtn.textContent = 'Cancelling…';
      fetch('/api/cancel', { method: 'POST' }).then(function (r) { return r.json(); }).then(function (d) {
        if (!d.ok) throw new Error(d.error || 'Could not cancel');
        KB.apply(d); U.closeModal();
        U.toast('Subscription cancelled — access continues until ' + (d.subscription && d.subscription.endsAt ? new Date(d.subscription.endsAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : 'the end of the period'));
      }).catch(function (e) { cancelBtn.disabled = false; cancelBtn.textContent = 'Try again'; U.toast(e.message, 'error'); });
    });
  };

  KB.paywall = function (title, text) {
    return '<div class="paywall"><div class="paywall-mark">' + U.mark(42) + '</div><div><div class="eyebrow">Membership</div><h2>' + U.esc(title || 'This is where the workbench begins.') + '</h2><p>' + U.esc(text || 'Player intelligence, live models, AI Scout, reports and the full database open with a Kestrel plan.') + '</p></div><div class="paywall-actions"><a class="btn btn-brand" href="#/pricing">Choose a plan</a><a class="btn" href="#/account">My account</a></div></div>';
  };

  global.addEventListener('kestrel:upgrade', function () { KB.open(); });
  document.addEventListener('click', function (e) {
    var u = e.target.closest('[data-upgrade]');
    if (u) { e.preventDefault(); KB.open(); }
  });
})(window);