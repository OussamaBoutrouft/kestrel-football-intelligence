/* ==========================================================================
   KESTREL — utilities
   ========================================================================== */
(function (global) {
  'use strict';
  var U = {};

  U.$ = function (sel, root) { return (root || document).querySelector(sel); };
  U.$$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  U.esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  U.clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
  U.r1 = function (v) { return Math.round(v * 10) / 10; };
  U.debounce = function (fn, ms) {
    var t; return function () { var a = arguments, c = this; clearTimeout(t); t = setTimeout(function () { fn.apply(c, a); }, ms || 200); };
  };
  U.num = function (v, d) {
    if (v == null || isNaN(v)) return '—';
    return Number(v).toLocaleString('en-GB', { maximumFractionDigits: d == null ? 0 : d });
  };
  U.money = function (m) {
    if (m == null || !m) return '—';
    if (m >= 1000) return '€' + (m / 1000).toFixed(m >= 10000 ? 0 : 1) + 'bn';
    if (m >= 1) return '€' + (m % 1 === 0 ? m : m.toFixed(1)) + 'm';
    return '€' + Math.round(m * 1000) + 'k';
  };
  U.pct = function (v) { return v == null ? '—' : Math.round(v) + '%'; };
  U.date = function (iso, opt) {
    if (!iso) return '—';
    var d = new Date(iso + (iso.length === 10 ? 'T12:00:00' : ''));
    if (isNaN(d)) return iso;
    var o = opt || {};
    var months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    if (o.long) return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
    return d.getDate() + ' ' + months[d.getMonth()];
  };
  U.ageAt = function (dob) {
    if (!dob) return null;
    var d = new Date(dob), n = new Date();
    var a = n.getFullYear() - d.getFullYear();
    var m = n.getMonth() - d.getMonth();
    if (m < 0 || (m === 0 && n.getDate() < d.getDate())) a--;
    return a;
  };
  U.initials = function (name) {
    return String(name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(function (w) { return w[0]; }).join('').toUpperCase();
  };
  U.hashColor = function (str, sat, light) {
    var h = 0;
    for (var i = 0; i < String(str).length; i++) h = (h * 31 + String(str).charCodeAt(i)) % 360;
    return 'hsl(' + h + ',' + (sat || 42) + '%,' + (light || 38) + '%)';
  };
  U.avatar = function (name, seed) {
    var bg = U.hashColor(seed || name, 30, 26);
    var fg = 'rgba(255,255,255,.92)';
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">' +
      '<rect width="100" height="100" fill="' + bg + '"/>' +
      '<circle cx="50" cy="38" r="17" fill="' + fg + '" opacity=".22"/>' +
      '<path d="M18 92c4-18 16-28 32-28s28 10 32 28z" fill="' + fg + '" opacity=".22"/>' +
      '<text x="50" y="58" font-family="Inter,Arial" font-size="30" font-weight="700" fill="' + fg + '" text-anchor="middle">' + U.initials(name) + '</text>' +
      '</svg>';
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  };

  /* storage */
  var mem = {};
  U.store = {
    get: function (k, def) {
      try { var v = localStorage.getItem('kestrel:' + k); return v ? JSON.parse(v) : (k in mem ? mem[k] : def); }
      catch (e) { return def; }
    },
    set: function (k, v) {
      mem[k] = v;
      try { localStorage.setItem('kestrel:' + k, JSON.stringify(v)); } catch (e) {}
    },
    del: function (k) { try { localStorage.removeItem('kestrel:' + k); } catch (e) {} }
  };

  /* icons */
  var ICONS = {
    search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
    arrow: '<path d="M5 12h14"/><path d="m13 6 6 6-6 6"/>',
    arrowUpRight: '<path d="M7 17 17 7"/><path d="M8 7h9v9"/>',
    chevron: '<path d="m9 18 6-6-6-6"/>',
    chevronDown: '<path d="m6 9 6 6 6-6"/>',
    close: '<path d="M18 6 6 18M6 6l12 12"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
    star: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    check: '<path d="m20 6-11 11-5-5"/>',
    download: '<path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/>',
    print: '<path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M6 15h12v6H6z"/>',
    filter: '<path d="M3 5h18l-7 8v6l-4 2v-8z"/>',
    sort: '<path d="M8 4v16M4 8l4-4 4 4"/><path d="M16 20V4M12 16l4 4 4-4"/>',
    target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
    spark: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M18 6l-2.5 2.5M8.5 15.5 6 18"/>',
    chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    layers: '<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/>',
    users: '<circle cx="9" cy="8" r="3.4"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><path d="M16 5.5a3.5 3.5 0 0 1 0 7M17 14c2.4.6 4 2.7 4 5"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z"/>',
    shield: '<path d="M12 3 5 6v6c0 4 3 7 7 9 4-2 7-5 7-9V6z"/>',
    zap: '<path d="M13 2 4 14h6l-1 8 9-12h-6z"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    pin: '<path d="M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11z"/><circle cx="12" cy="10" r="2.6"/>',
    building: '<path d="M4 21V8l8-5 8 5v13"/><path d="M9 21v-6h6v6"/><path d="M8 10h.01M12 10h.01M16 10h.01"/>',
    trendUp: '<path d="m3 17 6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
    sliders: '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
    bolt: '<path d="M11 2 5 13h5l-1 9 8-12h-5l1-8z"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>',
    external: '<path d="M14 4h6v6"/><path d="M20 4 10 14"/><path d="M18 14v6H4V6h6"/>',
    x: '<path d="M18 6 6 18M6 6l12 12"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
    save: '<path d="M5 3h12l3 3v15H5z"/><path d="M8 3v6h8V3M8 21v-7h8v7"/>',
    refresh: '<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>',
    copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>',
    crown: '<path d="m3 7 4 4 5-7 5 7 4-4-2 12H5z"/>',
    lock: '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
    logout: '<path d="M10 4H5v16h5"/><path d="M14 8l4 4-4 4M18 12H9"/>',
    check: '<path d="m4 12 5 5L20 6"/>'
  };
  U.icon = function (name, size) {
    var p = ICONS[name] || ICONS.info;
    return '<svg width="' + (size || 16) + '" height="' + (size || 16) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p + '</svg>';
  };
  U.mark = function (size) {
    var s = size || 34;
    return '<svg class="brand-mark" width="' + s + '" height="' + s + '" viewBox="0 0 40 40" fill="none" aria-hidden="true">' +
      '<rect x="1" y="1" width="38" height="38" rx="11" fill="var(--brand)"/>' +
      '<path d="M12 27.5 20 10l2.6 6.2L28 12l-5.3 15.5h-4l2-6.2-3.9 1.6-2.8 4.6z" fill="var(--on-brand)"/>' +
      '<circle cx="26.5" cy="26.8" r="2.1" fill="var(--on-brand)" opacity=".55"/></svg>';
  };

  /* toast */
  U.toast = function (msg, type) {
    var root = U.$('#toast-root');
    if (!root) return;
    var el = document.createElement('div');
    el.className = 'toast';
    el.innerHTML = '<span class="dot" style="background:' + (type === 'error' ? 'var(--coral)' : type === 'partial' ? 'var(--gold)' : 'var(--brand)') + '"></span>';
    el.appendChild(document.createTextNode(String(msg == null ? '' : msg)));
    root.appendChild(el);
    setTimeout(function () {
      el.classList.add('out');
      setTimeout(function () { el.remove(); }, 320);
    }, 2600);
  };

  /* modal */
  var lastFocus = null;
  U.modal = function (html, opts) {
    opts = opts || {};
    var root = U.$('#modal-root');
    lastFocus = document.activeElement;
    root.innerHTML = '<div class="modal-root"><div class="modal-backdrop" data-close></div>' +
      '<div class="modal' + (opts.wide ? ' wide' : '') + '" role="dialog" aria-modal="true">' + html + '</div></div>';
    root.querySelector('[data-close]').addEventListener('click', U.closeModal);
    document.body.style.overflow = 'hidden';
    var f = root.querySelector('[autofocus],input,button');
    if (f) setTimeout(function () { f.focus(); }, 60);
  };
  U.closeModal = function () {
    var root = U.$('#modal-root');
    if (!root) return;
    root.innerHTML = '';
    document.body.style.overflow = '';
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  };

  /* csv */
  U.csv = function (filename, rows) {
    var csv = rows.map(function (r) {
      return r.map(function (c) {
        var s = c == null ? '' : String(c);
        return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
      }).join(',');
    }).join('\n');
    var blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
  };

  U.copy = function (text) {
    if (navigator.clipboard) navigator.clipboard.writeText(text).catch(function () {});
  };

  U.img = function (src, cls, alt, fallback) {
    return '<img class="' + (cls || '') + '" src="' + src + '" alt="' + U.esc(alt || '') + '" loading="lazy" decoding="async" referrerpolicy="no-referrer" ' +
      'onerror="this.onerror=null;this.src=\'' + (fallback || U.avatar(alt || '?')) + '\'">';
  };

  global.KIT = U;
})(window);
