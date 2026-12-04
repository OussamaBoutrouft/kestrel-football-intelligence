/* ==========================================================================
   KESTREL — pricing and mobile apps
   ========================================================================== */
(function (global) {
  'use strict';
  var U = global.KIT, KD = global.KD, KB = global.KB, KV = global.KV = global.KV || {};
  function crumb(label) { return '<div class="crumb"><a href="#/">Kestrel</a><span style="opacity:.5">/</span><span>' + label + '</span></div>'; }
  function euro(v) { return '€' + v; }
  function rows() {
    return [
      ['Player database & exports', 'Full', 'Full'],
      ['Live centre & match models', 'Included', 'Included'],
      ['Intelligence Lab & AI Scout', 'Included', 'Included'],
      ['Shortlists & scout reports', 'Unlimited', 'Unlimited'],
      ['Shared recruitment workspace', '—', 'Included'],
['Competition creation', '—', 'Up to 24 private'],
['Competition workspace', '—', 'Club & Founder'],
      ['Seats', '1', 'Up to 5'],
      ['Data refresh', 'Nightly', 'Priority'],
      ['Support', 'Email', 'Priority']
    ];
  }

  KV.pricing = function (ctx) {
    var html = '<div class="page-head pricing-head"><div class="shell">' + crumb('Pricing') +
      '<div class="pricing-intro"><div><div class="eyebrow">Membership</div><h1>Choose your edge.</h1></div><p class="lab-lede" id="pricingLede">The public site shows the product. The workbench is private: 15,000+ player profiles, live match models, AI Scout, Intelligence Lab and report tools. Choose a plan, create your account and the full workbench opens immediately. Plans are priced in euros: Pro at €19/month or €180/year, Club at €49/month. Payment is waived during the test phase.</p></div>' +
      '<div class="trial-status" data-kb-state>Checking your access…</div></div></div>' +
      '<div class="shell pricing-body">' +
      '<section class="acct-card acct-demo pricing-demo" id="pricingDemo" aria-label="7-day demo"><div class="acct-card-top"><div><div class="eyebrow no-rule">Demo · 7 days</div><h3>Start with a 7-day demo.</h3></div><span class="badge">No card</span></div><p class="acct-muted">The demo is not a pricing plan. It opens the full workbench free for 7 days, with no payment and no approval. After 7 days it closes automatically and the plans below appear so you can choose one.</p><div class="acct-actions"><button class="btn btn-brand" id="pricingDemoBtn" type="button">Go for demo ' + U.icon('arrow', 16) + '</button><span class="fine" id="pricingDemoMsg">7 days free · no card · one demo per account.</span></div></section>' +
      '<div class="billing-toggle" role="group" aria-label="Billing period" hidden><button type="button" class="on" data-cycle="month">Monthly</button><button type="button" data-cycle="year">Yearly</button><span class="billing-toggle-hint" id="billingHint">Prices shown in your local currency</span></div><div class="price-grid" id="priceGrid">' +
      '<div class="price-card" data-kb-plan="pro-monthly"><div class="price-top"><span class="eyebrow no-rule">Pro</span><span class="badge">Individual</span></div><div class="price-num" data-price="pro-monthly">€19<small>/month</small></div><p>For scouts, analysts and independent recruitment.</p><ul><li>15,000+ player profiles</li><li>Live centre and post-match layer</li><li>AI Scout and Intelligence Lab</li><li>Unlimited shortlists, reports and exports</li></ul><button class="btn btn-block" data-buy="pro-monthly" data-kb-plan="pro-monthly">Choose Pro</button><span class="price-fine" data-price-fine>€19/month · test phase · no charge today</span></div>' +
      '<div class="price-card featured" data-kb-plan="pro-yearly"><div class="price-flag">Best value</div><div class="price-top"><span class="eyebrow no-rule">Pro annual</span><span class="badge">Season</span></div><div class="price-num" data-price="pro-yearly" data-plain>€180<small>/year</small></div><p>The full workbench for a season.</p><ul><li>Everything in Pro monthly</li><li>One account for the season</li><li>Priority model updates</li><li>Export-ready scout reports</li></ul><button class="btn btn-brand btn-block" data-buy="pro-yearly" data-kb-plan="pro-yearly">Choose annual</button><span class="price-fine" data-price-fine>€180/year · test phase · no charge today</span></div>' +
      '<div class="price-card" data-kb-plan="club-monthly"><div class="price-top"><span class="eyebrow no-rule">Club</span><span class="badge">Teams</span></div><div class="price-num" data-price="club-monthly">€49<small>/month</small></div><p>For recruitment rooms, agencies and federations.</p><ul><li>Everything in Pro</li><li>Shared shortlists and reports</li><li>Up to five seats</li><li>Priority data refresh</li></ul><button class="btn btn-block" data-buy="club-monthly" data-kb-plan="club-monthly">Choose Club</button><span class="price-fine" data-price-fine>€49/month · test phase · no charge today</span></div>' +
      '</div>' +
      '<div class="section"><div class="acct-card acct-plan" style="margin-top:18px;background:linear-gradient(135deg,rgba(216,178,92,.08),transparent 62%)"><div class="acct-card-top"><div><div class="eyebrow no-rule">Federation</div><h3 style="margin-top:4px">Run an entire league on Kestrel.</h3></div><span class="badge">Custom</span></div><div class="acct-price">From €249<small>/month</small></div><p class="acct-muted">For leagues, national associations and multi-club groups. A custom workspace with competition creation, shared recruitment rooms, federation-level reporting and onboarding for every club.</p><div class="acct-rows"><div><span>Workspace</span><b>Federation-wide</b></div><div><span>Competitions</span><b>Unlimited private competitions</b></div><div><span>Seats</span><b>Agreed per organisation</b></div><div><span>Contract</span><b>Annual, invoiced</b></div></div><p class="fine">Quoted per organisation. Pro at €19/month and Club at €49/month stay unchanged; federation pricing is agreed directly with the Kestrel owner.</p></div></div>' +
'<div class="pricing-note" id="pricingNote"><span>' + U.icon('shield', 16) + ' No card during testing</span><span>' + U.icon('zap', 15) + ' Instant workbench access</span><span>' + U.icon('check', 15) + ' No approval queue</span><span>' + U.icon('lock', 15) + ' Private member workspace</span></div>' +
      '<div class="pricing-member"><span>Already a member?</span> <a href="#/account">Open your account ' + U.icon('external', 12) + '</a><span class="pricing-member-sep">·</span><a href="#/apps">Get the mobile beta</a></div>' +
      '<div class="section"><div class="section-head"><div><div class="eyebrow">Compare</div><h2>What is included.</h2></div><span class="badge">Pro vs Club</span></div>' +
      '<div class="compare-table"><div class="compare-head"><span>Capability</span><span>Pro</span><span>Club</span></div>' + rows().map(function (r) { return '<div class="compare-row"><span>' + r[0] + '</span><b>' + r[1] + '</b><b>' + r[2] + '</b></div>'; }).join('') + '</div></div>' +
      '<div class="section pricing-faq"><div class="section-head"><div><div class="eyebrow">Questions</div><h2>The practical bit.</h2></div></div>' +
      '<details><summary>What happens after I choose a plan?</summary><p>Your account is created on this browser and the full workbench opens immediately: player database, live centre, AI Scout, Intelligence Lab, shortlists and reports. No card and no approval are required during the test phase.</p></details>' +
      '<details><summary>Is any payment taken now?</summary><p>The plans are priced at €19/month, €180/year and €49/month. During the test phase the price is waived, so the workbench opens with no card. Paid billing can be connected later without changing your workflow.</p></details>' +
      '<details><summary>Can my club share one account?</summary><p>Club includes five seats and a shared workspace for shortlists and reports. For leagues and national associations, the Federation plan adds unlimited private competitions and federation-wide reporting.</p></details>' +
'<details><summary>How does competition creation work?</summary><p>Competition creation is included with Club and Founder access. Create up to 24 private competitions, then attach squads, fixtures and reports. Pro keeps full player intelligence and AI Scout.</p></details>' +
      '<details><summary>How do I cancel?</summary><p>There is nothing to cancel during the test phase. When billing is enabled, cancellation will be available from your account in one click.</p></details>' +
      '<details><summary>Is this a betting product?</summary><p>No. Kestrel is a scouting and analysis workspace. Match probabilities are model outputs for decision support, not betting advice.</p></details>' +
      '</div></div>';

    return {
      title: 'Pricing', html: html,
      mount: function () {
          var P0 = KB.paddle;
    function paddleLive() { return KB.billing === 'paddle' && P0 && typeof P0.init === 'function'; }
    function paintCycle() {
      if (!paddleLive() || !P0.ready) return;
      var grid = U.$('#priceGrid');
      if (grid) grid.classList.add('cycle-two');
      var toggle = U.$('.billing-toggle');
      if (toggle) toggle.hidden = false;
    }
    function paintDemo() {
      var card = U.$('#pricingDemo');
      if (!card) return;
      var s = KB.sub();
      var u = KB.state && KB.state.user;
      card.hidden = !!(s.active || (u && u.demoUsed));
    }
    function startPricingDemo() {
      var btn = U.$('#pricingDemoBtn');
      var msg = U.$('#pricingDemoMsg');
      var card = U.$('#pricingDemo');
      if (!btn) return;
      if (KB.sub().active) { location.hash = '#/players'; return; }
      if (KB.state && KB.state.user && KB.state.user.demoUsed) {
        if (card) card.hidden = true;
        U.toast('The 7-day demo has already been used. Choose a plan below.');
        var usedGrid = U.$('#priceGrid');
        if (usedGrid) usedGrid.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
      btn.disabled = true; btn.textContent = 'Opening…';
      KB.startDemo().then(function () {
        U.toast('Demo active — 7 days free');
        location.hash = '#/players';
      }).catch(function (err) {
        btn.disabled = false; btn.textContent = 'Go for demo';
        if (/already has access/i.test(err.message)) { location.hash = '#/players'; return; }
        if (/already been used/i.test(err.message)) {
          if (card) card.hidden = true;
          U.toast(err.message);
          var grid = U.$('#priceGrid');
          if (grid) grid.scrollIntoView({ behavior: 'smooth', block: 'start' });
          return;
        }
        if (msg) msg.innerHTML = '<span style="color:var(--coral)">' + U.esc(err.message) + '</span>';
      });
    }
function bind() {
if (KB.paintPricing) KB.paintPricing();
      if (paddleLive()) { if (P0._boot) P0._boot.then(paintCycle); else paintCycle(); }
      U.$$('[data-cycle]').forEach(function (t) {
        if (t._bound) return; t._bound = true;
        t.addEventListener('click', function () {
          if (!paddleLive() || !P0.ready) return;
          P0.setCycle(t.getAttribute('data-cycle'), true);
          paintCycle();
          if (!Object.keys(P0.prices || {}).length) P0.loadPrices().catch(function () {});
        });
      });
U.$$('[data-buy]').forEach(function (b) {
            if (b._bound) return; b._bound = true;
            b.addEventListener('click', function () {
              if (!KB.ready) {
                U.toast('Checking your access…');
                KB.init().then(function () { return KB.checkout(b.getAttribute('data-buy')); }).catch(function (e) { U.toast(e.message || 'Checkout unavailable', 'error'); });
                return;
              }
              if (KB.sub().active) { location.hash = '#/account'; return; }
              b.disabled = true;
              KB.checkout(b.getAttribute('data-buy')).catch(function (e) {
                b.disabled = false;
                U.toast(e.message || 'Checkout unavailable', 'error');
              });
            });
          });
          var demoBtn = U.$('#pricingDemoBtn');
          if (demoBtn && !demoBtn._bound) {
            demoBtn._bound = true;
            demoBtn.addEventListener('click', function () {
              if (!KB.ready) {
                var msg = U.$('#pricingDemoMsg');
                demoBtn.disabled = true; demoBtn.textContent = 'Checking…';
                KB.init().then(function () {
                  demoBtn.disabled = false; demoBtn.textContent = 'Go for demo'; paintDemo(); startPricingDemo();
                }).catch(function (e) {
                  demoBtn.disabled = false; demoBtn.textContent = 'Go for demo';
                  if (msg) msg.innerHTML = '<span style="color:var(--coral)">' + U.esc(e.message || 'Could not start the demo') + '</span>';
                });
                return;
              }
              startPricingDemo();
            });
          }
          if (ctx.q.get('billing') === 'success') { U.toast('Payment received — refreshing access'); KB.init(); }
        }
        bind();
        KB.init().then(function () { bind(); paintDemo(); if (paddleLive()) P0.init().then(function () { P0.setCycle(P0.cycle); paintCycle(); }); });
      }
    };
  };

  KV.apps = function () {
    var marquee = KD.players.slice().sort(function (a, b) { return b.ks - a.ks; }).slice(0, 8);
    var lead = marquee[0] || KD.players[0];
    var html = '<div class="page-head apps-head"><div class="shell">' + crumb('Mobile') +
      '<div class="apps-intro"><div><div class="eyebrow">Kestrel mobile</div><h1>The edge,<br>in your pocket.</h1><p class="lab-lede">Live scores, shortlist alerts and the scouting index between matches. Built for the car park, the stand and the 6am flight. Private beta opens first on iOS, then Android.</p>' +
      '<div class="store-row"><button class="store-badge" data-wait="ios"><svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M16.7 12.8c0-2.4 2-3.6 2.1-3.7-1.1-1.6-2.9-1.8-3.5-1.9-1.5-.2-2.9.9-3.6.9-.8 0-1.9-.9-3.1-.9-1.6 0-3.1 1-4 2.4-1.7 3-.4 7.4 1.2 9.8.8 1.2 1.8 2.5 3.1 2.4 1.2-.1 1.7-.8 3.2-.8 1.5 0 1.9.8 3.2.8 1.3 0 2.2-1.2 3-2.4 1-1.4 1.4-2.8 1.4-2.9-.1 0-2.9-1.1-3-4.1zM14.3 5.2c.7-.8 1.2-2 1-3.2-1 .1-2.2.7-2.9 1.5-.7.8-1.3 2-1.1 3.2 1.2.1 2.3-.6 3-1.5z"/></svg><span><small>Download on the</small><b>App Store</b></span><em>Beta waitlist</em></button>' +
      '<button class="store-badge" data-wait="android"><svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M3.6 2.4 14 12 3.6 21.6c-.3-.2-.5-.6-.5-1V3.4c0-.4.2-.8.5-1zm11.6 10.8 2.6 2.5-8.2 4.7 5.6-7.2zm2.6-2.5-2.6 2.5-5.6-7.2 8.2 4.7zM17.8 9l2.9 1.7c.7.4.7 1.4 0 1.8l-2.9 1.7-3-2.6 3-2.6z"/></svg><span><small>Get it on</small><b>Google Play</b></span><em>Beta waitlist</em></button></div>' +
      '<p class="apps-fine" id="appsFine">Not yet in stores. Join the private beta and get the build first.</p></div>' +
      '<div class="phone-wrap"><div class="phone"><div class="phone-notch"></div><div class="phone-screen"><div class="app-top"><span class="app-mark">' + U.mark(18) + '</span><b>Kestrel</b><span class="app-live"><i></i>LIVE</span></div>' +
      '<div class="app-league">Premier League · 78’</div><div class="app-match"><span>ARS</span><b>2 – 1</b><span>LIV</span></div><div class="app-bar"><i></i><i></i><i></i></div><div class="app-prob"><span>1 <b>54%</b></span><span>X <b>24%</b></span><span>2 <b>22%</b></span></div>' +
      '<div class="app-divider"></div><div class="app-eyebrow">SHORTLIST ALERT</div><div class="app-player"><img src="' + (lead ? KD.photo(lead) : '') + '" alt=""><div><b>' + U.esc(lead ? lead.n : 'Kestrel target') + '</b><span>' + U.esc(lead ? (KD.team(lead.t) || {}).name || '' : '') + ' · ' + (lead ? lead.pos : '') + '</span></div><em>' + (lead ? lead.ks : '—') + '</em></div>' +
      '<div class="app-card"><span>MODEL READ</span><b>Positive value gap</b><small>Profile fits the U21 creator brief.</small></div></div></div>' +
      '<div class="phone-glow"></div></div></div></div>' +
      '<div class="shell apps-body"><div class="section-head"><div><div class="eyebrow">What ships</div><h2>Built for the touchline.</h2></div></div><div class="apps-features"><div class="app-feature"><span>01</span><h3>Live match layer</h3><p>Every match in your competitions, with clock, score and model probabilities that move with the game.</p></div><div class="app-feature"><span>02</span><h3>Shortlist alerts</h3><p>Know when a target scores, returns from injury or enters the final year of a contract.</p></div><div class="app-feature"><span>03</span><h3>Offline reports</h3><p>Download a scout report before the flight. It opens without a signal.</p></div></div>' +
      '<div class="waitlist-card" id="waitlistCard"><div><div class="eyebrow">Private beta</div><h2>Get the build first.</h2><p><span id="waitCapacity">500 seats per platform.</span> Leave an email and we will send the direct TestFlight or Play internal-test link.</p><div class="wait-seat-pills"><span id="waitIosLeft">iOS · open</span><span id="waitAndroidLeft">Android · open</span></div></div>' +
      '<form id="waitForm"><div class="wait-fields"><input id="waitName" type="text" placeholder="Name (optional)" autocomplete="name"><input id="waitEmail" type="email" required placeholder="you@club.com" autocomplete="email"></div><div class="wait-actions"><div class="wait-tabs"><button type="button" class="on" data-platform="ios">iOS</button><button type="button" data-platform="android">Android</button></div><button class="btn btn-brand" type="submit">Join beta</button></div><p class="fine" id="waitMsg">No spam. One email with your direct install link.</p></form></div>' +
      '</div>';

    return {
      title: 'Kestrel Mobile', html: html,
      mount: function () {
        var platform = 'ios', stores = {};
        function select(p) { platform = p; U.$$('#waitForm [data-platform]').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-platform') === p); }); }
        function paintStores() {
          U.$$('[data-wait]').forEach(function (b) {
            var url = stores[b.getAttribute('data-wait')];
            var em = b.querySelector('em');
            if (url) { b.setAttribute('data-store', url); if (em) em.textContent = 'Open'; }
          });
          var live = !!(stores.ios || stores.android);
          var fine = U.$('#appsFine');
          if (fine && live) fine.textContent = (stores.ios && stores.android) ? 'Available now on iOS and Android. Join the beta and we send your direct install link.' : (stores.ios ? 'iOS beta is open now. Android requests stay on the same list.' : 'Android beta is open now. iOS requests stay on the same list.');
        }
        fetch('/api/public-config', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (c) {
          stores = (c && c.storeUrls) || {};
          paintStores();
          var cap = U.$('#waitCapacity'), ios = U.$('#waitIosLeft'), android = U.$('#waitAndroidLeft');
          if (cap && c && c.seats) cap.textContent = c.seats + ' seats per platform.';
          if (ios && c && c.ios) ios.textContent = 'iOS · ' + c.ios.left + ' left';
          if (android && c && c.android) android.textContent = 'Android · ' + c.android.left + ' left';
        }).catch(function () {});
        U.$$('#waitForm [data-platform]').forEach(function (b) { b.addEventListener('click', function () { select(b.getAttribute('data-platform')); }); });
        U.$$('[data-wait]').forEach(function (b) { b.addEventListener('click', function () {
          var direct = b.getAttribute('data-store');
          if (direct) { location.href = direct; return; }
          select(b.getAttribute('data-wait'));
          var card = U.$('#waitlistCard'); if (card) { card.scrollIntoView({ behavior: 'smooth', block: 'center' }); setTimeout(function () { var e = U.$('#waitEmail'); if (e) e.focus(); }, 500); }
        }); });
        var form = U.$('#waitForm');
        if (form) form.addEventListener('submit', function (e) {
          e.preventDefault();
          var email = U.$('#waitEmail').value.trim();
          var name = (U.$('#waitName') || {}).value || '';
          var msg = U.$('#waitMsg');
          var button = form.querySelector('button[type=submit]');
          button.disabled = true; button.textContent = 'Saving…';
          fetch('/api/waitlist', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: email, name: name, platform: platform, source: 'apps' }) })
            .then(function (r) { return r.json(); }).then(function (d) {
              if (!d.ok) throw new Error(d.error || 'Could not join');
              var seatText = d.seats && d.seats.left !== undefined ? ' ' + d.seats.left + ' seats left on ' + (d.platform === 'ios' ? 'iOS' : 'Android') + '.' : '';
              msg.innerHTML = '<b style="color:var(--brand)">You’re in.</b> Seat #' + d.position + ' on the ' + (d.platform === 'ios' ? 'iOS' : 'Android') + ' list.' + seatText + ' ' + U.esc(d.message || 'We will email you when the build opens.');
              button.textContent = 'Seat confirmed';
              var leftEl = U.$(d.platform === 'ios' ? '#waitIosLeft' : '#waitAndroidLeft');
              if (leftEl && d.seats && d.seats.left !== undefined) leftEl.textContent = (d.platform === 'ios' ? 'iOS' : 'Android') + ' · ' + d.seats.left + ' left';
              U.toast(d.duplicate ? 'You already have a seat' : 'Seat confirmed');
            }).catch(function (err) { button.disabled = false; button.textContent = 'Join beta'; msg.innerHTML = '<span style="color:var(--coral)">' + U.esc(err.message) + '</span>'; });
        });
      }
    };
  };
})(window);