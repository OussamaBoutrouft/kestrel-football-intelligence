/* ==========================================================================
KESTREL — Paddle.js: localized prices and overlay checkout
Environment, client token, price IDs and visitor country come from the server.
No API key reaches the browser. Every amount is Paddle's formatted string;
there is deliberately no price math or Intl formatting in this file.
========================================================================== */
(function (global) {
'use strict';
var U = global.KIT;
var KB = global.KB = global.KB || {};
var CDN = 'https://cdn.paddle.com/paddle/v2/paddle.js';
var PREF = 'kestrel:billingCycle';
var P = KB.paddle = { config: null, sdk: null, ready: false, prices: {}, loading: false, error: '', cycle: 'month' };

function loadScript() {
if (P.sdk) return Promise.resolve(P.sdk);
if (global.Paddle) { P.sdk = global.Paddle; return Promise.resolve(P.sdk); }
return new Promise(function (resolve, reject) {
var script = document.createElement('script');
script.src = CDN;
script.async = true;
script.onload = function () {
if (!global.Paddle) { reject(new Error('Paddle.js did not load')); return; }
P.sdk = global.Paddle;
resolve(P.sdk);
};
script.onerror = function () { reject(new Error('Paddle.js could not be downloaded')); };
document.head.appendChild(script);
});
}

function boot() {
return fetch('/api/paddle/config', { cache: 'no-store' })
.then(function (r) { return r.json(); })
.then(function (cfg) {
P.config = cfg || {};
if (!cfg || !cfg.clientToken || !cfg.environment) return null;
return loadScript().then(function (sdk) {
sdk.Environment.set(cfg.environment);
sdk.Initialize({
token: cfg.clientToken,
eventCallback: function (event) {
if (!event || !event.name) return;
if (event.name === 'checkout.completed') {
try {
var tx = event.data && event.data.transaction_id;
if (tx) localStorage.setItem('kestrel_paddle_txn', tx);
} catch (e) {}
}
}
});
P.ready = true;
try { P.cycle = localStorage.getItem(PREF) === 'year' ? 'year' : 'month'; } catch (e) {}
return sdk;
});
});
}

function previewRequest() {
var plans = (P.config && P.config.plans) || [];
var items = plans.filter(function (p) { return !!p.priceId; }).map(function (p) {
return { priceId: p.priceId, quantity: 1 };
});
if (!items.length) return null;
var req = { items: items };
var country = String(P.config.country || '');
if (/^[A-Za-z]{2}$/.test(country)) req.address = { countryCode: country.toUpperCase() };
return req;
}

function cycleSuffix(el, planId) {
var fine = el.parentNode && el.parentNode.querySelector('[data-price-fine]');
if (fine) fine.textContent = 'Secure checkout by Paddle · cancel any time';
var period = planId === 'pro-yearly' ? ' / year' : ' / month';
return el.hasAttribute('data-plain') ? '' : period;
}

P.paint = function () {
var plans = (P.config && P.config.plans) || [];
U.$$('[data-price]').forEach(function (el) {
var id = el.getAttribute('data-price');
var plan = plans.filter(function (p) { return p.plan === id; })[0] || {};
var shown = P.prices[plan.priceId];
if (!shown) {
if (P.config && P.config.clientToken && P.config.environment) {
var suffix = cycleSuffix(el, id);
el.innerHTML = (P.loading ? '…' : '—') + (suffix ? '<small>' + suffix + '</small>' : '');
} else {
var fb = (KB.FALLBACK || []).filter(function (p) { return p.id === id; })[0];
var suffixF = cycleSuffix(el, id);
if (fb) {
el.innerHTML = '€' + fb.amount + (suffixF ? '<small>' + suffixF + '</small>' : '');
var fine1 = el.parentNode && el.parentNode.querySelector('[data-price-fine]');
if (fine1) fine1.textContent = '€' + fb.amount + '/' + fb.interval + ' · test phase · no charge today';
} else {
el.textContent = '—';
}
}
return;
}
var tail = cycleSuffix(el, id);
el.innerHTML = shown + (tail ? '<small>' + tail + '</small>' : '');
});
};

P.loadPrices = function () {
if (P._pricesPromise) return P._pricesPromise;
var req = previewRequest();
if (!req) return Promise.resolve({});
P.loading = true;
P.error = '';
P.paint();
P._pricesPromise = P.sdk.PricePreview(req).then(function (res) {
var lines = (res && res.data && res.data.details && res.data.details.lineItems) || [];
lines.forEach(function (item) {
var priceId = item.price && item.price.id;
if (!priceId) return;
P.prices[priceId] = item.formattedTotals && item.formattedTotals.total ? item.formattedTotals.total : '';
});
P.loading = false;
P.paint();
return P.prices;
}).catch(function (err) {
P.loading = false;
P._pricesPromise = null;
P.error = 'Prices could not be loaded for your location.';
P.paint();
return Promise.reject(err);
});
return P._pricesPromise;
};

P.setCycle = function (cycle, animate) {
P.cycle = cycle === 'year' ? 'year' : 'month';
try { localStorage.setItem(PREF, P.cycle); } catch (e) {}
U.$$('[data-cycle]').forEach(function (b) {
var on = b.getAttribute('data-cycle') === P.cycle;
b.classList.toggle('on', on);
b.setAttribute('aria-pressed', on ? 'true' : 'false');
});
var yearly = P.cycle === 'year';
U.$$('[data-kb-plan]').forEach(function (card) {
var id = card.getAttribute('data-kb-plan');
if (id === 'club-monthly') return;
card.classList.toggle('cycle-hidden', yearly !== (id === 'pro-yearly'));
});
var grid = U.$('#priceGrid');
if (grid) { grid.classList.toggle('cycle-year', yearly); grid.classList.add('cycle-two'); }
var hint = U.$('#billingHint');
if (hint) hint.textContent = yearly ? 'Annual Pro · one payment per season' : 'Monthly Pro · cancel any time';
if (P.error && hint) hint.textContent = P.error;
if (animate) P.paint();
};

P.openCheckout = function (planId, email) {
return P.init().then(function () {
if (!P.ready) throw new Error('Paddle checkout is not configured.');
var plans = (P.config && P.config.plans) || [];
var plan = plans.filter(function (p) { return p.plan === planId; })[0];
if (!plan || !plan.priceId) throw new Error('This plan is not available yet.');
if (!P.config.userId) throw new Error('Refresh the page so checkout can be linked to your account.');
var payload = {
customData: { user_id: P.config.userId, plan: planId },
items: [{ priceId: plan.priceId, quantity: 1 }],
settings: {
displayMode: 'overlay',
variant: 'one-page',
successUrl: location.origin + '/welcome'
}
};
var mail = String(email || '').trim();
if (mail) payload.customer = { email: mail };
return new Promise(function (resolve, reject) {
try {
P.sdk.Checkout.open(payload);
resolve({ opened: true });
} catch (err) {
reject(err);
}
});
});
};

P.init = function () {
if (P._boot) return P._boot;
P._boot = boot().then(function (sdk) {
if (!sdk) return null;
P.setCycle(P.cycle);
return P.loadPrices().then(function () { return sdk; }, function () { return sdk; });
}).catch(function (err) {
P.error = err && err.message ? err.message : 'Paddle could not be initialised.';
return null;
});
return P._boot;
};

KB.openPaddleCheckout = function (planId, email) {
return P.openCheckout(planId, email);
};

global.addEventListener('kestrel:access', function () { if (P.config) P.setCycle(P.cycle); });
})(window);
