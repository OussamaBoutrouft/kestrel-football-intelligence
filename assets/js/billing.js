/* ==========================================================================
   KESTREL — access, trial and billing
   ========================================================================== */
(function (global) {
  'use strict';
  var U = global.KIT;
  var KB = global.KB = {};
  KB.state = null;
  KB.ready = false;
  KB.demo = true;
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
  KB.sub = function () { return (KB.state && KB.state.subscription) || { status: 'trialing', trial: true, daysLeft: 7, active: false, expired: false }; };
  KB.isPremium = function () { var s = KB.sub(); return !!(s.active || s.trial); };

  KB.apply = function (data) {
    if (!data || !data.ok) return;
    KB.state = data;
    KB.ready = true;
    var s = data.subscription || {};
    var btn = U.$('#trialBtn');
    var label = U.$('#trialLabel');
    if (btn) {
      btn.classList.remove('is-trial', 'is-active', 'is-expired');
      btn.classList.add(s.active ? 'is-active' : s.trial ? 'is-trial' : 'is-expired');
      if (label) label.textContent = s.active ? (s.plan && s.plan.indexOf('club') === 0 ? 'Club' : 'Pro') : s.trial ? 'Trial · ' + s.daysLeft + 'd' : 'Upgrade';
      btn.title = s.active ? 'Subscription active' : s.trial ? s.daysLeft + ' days left in your free trial' : 'Your trial has ended';
    }
    btn && btn.setAttribute('aria-label', (s.active ? 'Subscription active' : s.trial ? 'Free trial, ' + s.daysLeft + ' days left' : 'Trial ended, upgrade') + ' — open membership');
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
      el.textContent = s.active ? 'Your ' + (s.plan.indexOf('club') === 0 ? 'Club' : 'Pro') + ' plan is active.' : s.trial ? 'Free trial · ' + s.daysLeft + ' days left.' : 'Your trial has ended.';
    });
    global.dispatchEvent(new Event('kestrel:access'));
  };

  KB.confirmStripe = function (sessionId) {
    return fetch('/api/stripe/confirm', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: sessionId })
    }).then(function (r) { return r.json(); }).then(function (data) {
      if (!data.ok) throw new Error(data.error || 'Could not confirm checkout');
      KB.apply(data);
      U.toast('Subscription active — welcome to Kestrel Pro');
      if (window.history && history.replaceState) history.replaceState(null, '', location.pathname + location.hash);
      return data;
    }).catch(function (e) { U.toast(e.message, 'error'); return null; });
  };

  KB.init = function () {
    var btn = U.$('#trialBtn');
    if (btn) btn.addEventListener('click', function () { KB.open(); });
    return fetch('/api/me', { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (data) {
        KB.demo = !data.billing || data.billing !== 'stripe';
        KB.apply(data);
        var q = new URLSearchParams(location.search || '');
        if (q.get('billing') === 'success' && q.get('session_id')) return KB.confirmStripe(q.get('session_id'));
        return data;
      })
      .catch(function () { KB.ready = false; return null; });
  };

  KB.checkout = function (planId, email) {
    return fetch('/api/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ plan: planId, email: email || '' })
    }).then(function (r) { return r.json(); }).then(function (data) {
      if (!data.ok) throw new Error(data.error || 'Checkout unavailable');
      if (data.url) { location.href = data.url; return; }
      KB.demo = true;
      KB.demoCheckout(data.plan, email);
    });
  };

  KB.demoCheckout = function (plan, email) {
    U.modal('<div class="modal-head"><div><div class="eyebrow">Test checkout</div><h2 style="font-size:26px;letter-spacing:-.045em;margin-top:6px">' + plan.name + ' · ' + euro(plan.amount) + '/' + plan.interval + '</h2></div><button class="icon-btn" data-close aria-label="Close">✕</button></div>' +
      '<div class="checkout-summary"><div><span>Plan</span><b>' + plan.label + '</b></div><div><span>Billing</span><b>' + (plan.interval === 'year' ? 'Annual' : 'Monthly') + '</b></div><div><span>Today</span><b>' + (KB.sub().trial ? '€0 — trial still active' : euro(plan.amount)) + '</b></div></div>' +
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
          KB.apply(d); U.closeModal(); U.toast(plan.name + ' access activated');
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
    var status = s.active ? 'You are on ' + (s.plan.indexOf('club') === 0 ? 'Club' : 'Pro') + (s.cancelAtPeriodEnd ? '. Access ends on ' + until + '.' : '.') : s.trial ? s.daysLeft + ' days of full access remain.' : 'Your trial has ended. Unlock the workbench.';
    var cancelUI = s.active ? (s.cancelAtPeriodEnd ? '<span class="fine">Cancels on ' + until + '</span>' : '<button class="link-btn" id="kbCancel" type="button">Cancel subscription</button>') : '';
    U.modal('<div class="modal-head"><div><div class="eyebrow">Kestrel access</div><h2 style="font-size:28px;letter-spacing:-.05em;margin-top:6px">Seven days free.<br>Then the edge.</h2><p class="sub" style="margin-top:8px">' + status + '</p></div><button class="icon-btn" data-close aria-label="Close">✕</button></div>' +
      '<div class="upgrade-grid"><div class="upgrade-card"><div class="eyebrow">Pro</div><div class="up-price">' + euro(proM.amount) + '<small>/month</small></div><p>For independent scouts and analysts.</p><ul><li>Full player database + exports</li><li>Live centre and match models</li><li>AI Scout and Intelligence Lab</li><li>Unlimited shortlists and reports</li></ul><button class="btn btn-brand btn-block" data-buy="' + proM.id + '">Choose Pro</button>' + (proY ? '<button class="link-btn" data-buy="' + proY.id + '">or ' + euro(proY.amount) + '/year — save ' + Math.round((1 - proY.amount / (proM.amount * 12)) * 100) + '%</button>' : '') + '</div>' +
      '<div class="upgrade-card featured"><div class="eyebrow">Club</div><div class="up-price">' + euro(club ? club.amount : 49) + '<small>/month</small></div><p>For recruitment rooms and agencies.</p><ul><li>Everything in Pro</li><li>Shared shortlists and report workspace</li><li>Priority data refresh</li><li>Up to 5 seats</li></ul><button class="btn btn-block" data-buy="' + (club ? club.id : 'club-monthly') + '">Choose Club</button></div></div>' +
      '<div class="upgrade-foot"><span>' + U.icon('shield', 14) + ' Cancel anytime. Secure hosted checkout.</span><span>' + (KB.demo ? 'Test mode — no charge' : 'Stripe secure checkout') + '</span></div>' +
      (cancelUI ? '<div class="upgrade-cancel">' + cancelUI + '</div>' : ''));
    U.$$('#modal-root [data-close]').forEach(function (b) { b.addEventListener('click', U.closeModal); });
    U.$$('#modal-root [data-buy]').forEach(function (b) { b.addEventListener('click', function () { var id = b.getAttribute('data-buy'); b.disabled = true; b.textContent = 'Opening…'; KB.checkout(id).catch(function (e) { b.disabled = false; b.textContent = 'Try again'; U.toast(e.message, 'error'); }); }); });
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
    return '<div class="paywall"><div class="paywall-mark">' + U.mark(42) + '</div><div><div class="eyebrow">Membership</div><h2>' + U.esc(title || 'This is where the workbench begins.') + '</h2><p>' + U.esc(text || 'Your seven-day trial has ended. Keep the live layer, AI Scout, reports and the full database with a Pro plan.') + '</p></div><div class="paywall-actions"><button class="btn btn-brand" data-upgrade>Upgrade to Pro</button><a class="btn" href="#/pricing">Compare plans</a></div></div>';
  };

  global.addEventListener('kestrel:upgrade', function () { KB.open(); });
  document.addEventListener('click', function (e) {
    var u = e.target.closest('[data-upgrade]');
    if (u) { e.preventDefault(); KB.open(); }
  });
})(window);