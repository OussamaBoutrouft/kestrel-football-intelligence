/* ==========================================================================
   KESTREL — motion layer
   ========================================================================== */
(function (global) {
  'use strict';
  var U = global.KIT;
  var M = {};
  var io = null;

  M.reveal = function (root) {
    var els = U.$$('[data-reveal]', root || document);
    if (!('IntersectionObserver' in window)) {
      els.forEach(function (e) { e.classList.add('in'); });
      return;
    }
    if (!io) {
      io = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          if (en.isIntersecting) {
            en.target.classList.add('in');
            io.unobserve(en.target);
          }
        });
      }, { rootMargin: '0px 0px -8% 0px', threshold: 0.04 });
    }
    els.forEach(function (e) {
      if (e.classList.contains('in')) return;
      var r = e.getBoundingClientRect();
      if (r.top < window.innerHeight && r.bottom > 0) {
        setTimeout(function () { e.classList.add('in'); }, 30);
      } else io.observe(e);
    });
  };

  M.counters = function (root) {
    U.$$('[data-count]', root || document).forEach(function (el) {
      if (el.dataset.done) return;
      var target = parseFloat(el.getAttribute('data-count'));
      var dec = parseInt(el.getAttribute('data-dec') || '0', 10);
      var dur = parseInt(el.getAttribute('data-dur') || '1300', 10);
      var start = null;
      function final() {
        el.textContent = target.toLocaleString('en-GB', { minimumFractionDigits: dec, maximumFractionDigits: dec });
        el.dataset.done = '1';
      }
      if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) { final(); return; }
      function tick(ts) {
        if (!start) start = ts;
        var t = Math.min(1, (ts - start) / dur);
        var e = 1 - Math.pow(1 - t, 3);
        el.textContent = (target * e).toLocaleString('en-GB', { minimumFractionDigits: dec, maximumFractionDigits: dec });
        if (t < 1) requestAnimationFrame(tick);
        else el.dataset.done = '1';
      }
      var begun = false;
      function begin() {
        if (begun) return;
        begun = true;
        requestAnimationFrame(tick);
      }
      var obs = new IntersectionObserver(function (en) {
        if (en[0].isIntersecting) { begin(); obs.disconnect(); }
      }, { threshold: .3 });
      obs.observe(el);
      setTimeout(function () {
        if (!begun && el.getBoundingClientRect().top < window.innerHeight * .92) begin();
      }, 800);
      setTimeout(function () { if (!el.dataset.done) final(); }, dur + 1200);
    });
  };

  M.bars = function (root) {
    U.$$('.pct-fill', root || document).forEach(function (el) {
      if (el.dataset.go) return;
      el.dataset.go = '1';
      setTimeout(function () { el.style.width = el.getAttribute('data-w') + '%'; }, 120);
    });
  };

  M.tilt = function (root) {
    U.$$('[data-tilt]', root || document).forEach(function (el) {
      if (el.dataset.tilted) return;
      el.dataset.tilted = '1';
      el.addEventListener('mousemove', function (e) {
        var r = el.getBoundingClientRect();
        var x = (e.clientX - r.left) / r.width - .5;
        var y = (e.clientY - r.top) / r.height - .5;
        el.style.transform = 'perspective(900px) rotateX(' + (-y * 5).toFixed(2) + 'deg) rotateY(' + (x * 5).toFixed(2) + 'deg) translateY(-2px)';
      });
      el.addEventListener('mouseleave', function () { el.style.transform = ''; });
    });
  };

  M.spotlight = function (root) {
    U.$$('.spot', root || document).forEach(function (el) {
      if (el.dataset.spot) return;
      el.dataset.spot = '1';
      el.addEventListener('mousemove', function (e) {
        var r = el.getBoundingClientRect();
        el.style.setProperty('--mx', (e.clientX - r.left) + 'px');
        el.style.setProperty('--my', (e.clientY - r.top) + 'px');
      });
    });
  };

  M.marquee = function (el) {
    if (!el || el.dataset.dup) return;
    el.dataset.dup = '1';
    el.innerHTML = el.innerHTML + el.innerHTML;
  };

  M.scroll = function () {
    var bar = U.$('#progress');
    var top = U.$('#topbar');
    function onScroll() {
      var h = document.documentElement.scrollHeight - window.innerHeight;
      var p = h > 0 ? (window.scrollY / h) * 100 : 0;
      if (bar) bar.style.width = p + '%';
      if (top) top.classList.toggle('scrolled', window.scrollY > 12);
    }
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  };

  M.themeTransition = function (fn) {
    fn();
  };

  M.init = function (root) {
    M.reveal(root);
    M.counters(root);
    M.bars(root);
    M.tilt(root);
    M.spotlight(root);
  };

  global.KM = M;
})(window);
