/* ==========================================================================
   KESTREL — canvas chart engine (zero dependencies, theme aware, animated)
   ========================================================================== */
(function (global) {
  'use strict';

  var registry = [];
  var DPR = Math.min(window.devicePixelRatio || 1, 2);

  function cssVar(name, fallback) {
    var v = getComputedStyle(document.documentElement).getPropertyValue(name);
    return (v && v.trim()) || fallback;
  }
  function withAlpha(hex, a) {
    hex = hex.trim();
    if (hex.charAt(0) !== '#') return hex;
    if (hex.length === 4) hex = '#' + hex[1] + hex[1] + hex[2] + hex[2] + hex[3] + hex[3];
    var r = parseInt(hex.slice(1, 3), 16), g = parseInt(hex.slice(3, 5), 16), b = parseInt(hex.slice(5, 7), 16);
    return 'rgba(' + r + ',' + g + ',' + b + ',' + a + ')';
  }
  function theme() {
    return {
      text: cssVar('--text', '#fff'),
      muted: cssVar('--muted', '#888'),
      line: cssVar('--line', 'rgba(255,255,255,.1)'),
      lineStrong: cssVar('--line-strong', 'rgba(255,255,255,.2)'),
      surface: cssVar('--surface', '#111'),
      surface3: cssVar('--surface-3', '#222'),
      brand: cssVar('--brand', '#c9f73c'),
      sky: cssVar('--sky', '#7fa8ff'),
      coral: cssVar('--coral', '#ff6a4d'),
      gold: cssVar('--gold', '#f5c451'),
      bg: cssVar('--bg', '#000'),
      font: "'JetBrains Mono', monospace",
      fontBody: "'Inter', sans-serif"
    };
  }

  function prep(canvas) {
    var rect = canvas.getBoundingClientRect();
    var w = Math.max(80, Math.min(rect.width, 1400)), h = Math.max(80, Math.min(rect.height, 900));
    canvas.width = Math.round(w * DPR);
    canvas.height = Math.round(h * DPR);
    var ctx = canvas.getContext('2d');
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.clearRect(0, 0, w, h);
    return { ctx: ctx, w: w, h: h };
  }

  function easeOut(t) { return 1 - Math.pow(1 - t, 3); }

  function animate(dur, step) {
    var start = performance.now();
    var raf;
    function frame(now) {
      var t = Math.min(1, (now - start) / dur);
      step(easeOut(t), t);
      if (t < 1) raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);
    return function cancel() { cancelAnimationFrame(raf); };
  }

  function register(canvas, draw) {
    var entry = { canvas: canvas, draw: draw };
    registry.push(entry);
    var ro = new ResizeObserver(function () { entry.draw(); });
    ro.observe(canvas);
    entry.ro = ro;
    return entry;
  }

  /* ---------------------------------- radar --------------------------------- */
  function radar(canvas, opts) {
    opts = opts || {};
    var axes = opts.axes || [];
    var series = opts.series || [];
    var max = opts.max || 100;
    var labels = opts.labels !== false;
    var crest = opts.style === 'crest';
    var showValues = !!opts.showValues;
    var logoRec = null;
    if (opts.centerLogo) {
      logoRec = { img: new Image(), ready: false, failed: false };
      logoRec.img.onload = function () { logoRec.ready = true; draw(1); };
      logoRec.img.onerror = function () { logoRec.failed = true; draw(1); };
      logoRec.img.src = opts.centerLogo;
    }

    function draw(progress) {
      var T = theme();
      var p = prep(canvas);
      var ctx = p.ctx, w = p.w, h = p.h;
      var cx = w / 2, cy = h / 2 + (labels ? 4 : 0);
      var R = Math.min(w, h) * (crest ? 0.32 : 0.34);
      var n = axes.length;
      if (!n) return;
      var step = (Math.PI * 2) / n;
      var i, a, rr, x, y, s, ang, l, al, lx, ly, txt;

      ctx.save();
      // outer crest ring
      if (crest) {
        ctx.beginPath();
        ctx.arc(cx, cy, R + 21, 0, Math.PI * 2);
        ctx.strokeStyle = T.line;
        ctx.lineWidth = 1;
        ctx.setLineDash([2, 6]);
        ctx.stroke();
        ctx.setLineDash([]);
        for (var tick = 0; tick < 48; tick++) {
          var ta = (Math.PI * 2 / 48) * tick;
          var inner = R + (tick % 4 === 0 ? 26 : 24);
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(ta) * inner, cy + Math.sin(ta) * inner);
          ctx.lineTo(cx + Math.cos(ta) * (inner + (tick % 4 === 0 ? 5 : 2)), cy + Math.sin(ta) * (inner + (tick % 4 === 0 ? 5 : 2)));
          ctx.strokeStyle = tick % 4 === 0 ? withAlpha(T.brand, 0.34) : T.line;
          ctx.stroke();
        }
      }

      // rings
      for (var r = 4; r >= 1; r--) {
        ctx.beginPath();
        for (i = 0; i < n; i++) {
          a = -Math.PI / 2 + step * i;
          rr = (R * r) / 4;
          x = cx + Math.cos(a) * rr; y = cy + Math.sin(a) * rr;
          i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
        }
        ctx.closePath();
        if (crest) {
          ctx.fillStyle = r % 2 === 0 ? 'rgba(255,255,255,.018)' : 'rgba(255,255,255,.008)';
          ctx.fill();
        }
        ctx.strokeStyle = r === 4 ? withAlpha(T.brand, 0.32) : T.line;
        ctx.lineWidth = r === 4 ? 1.25 : 0.85;
        ctx.stroke();
      }

      // spokes
      for (s = 0; s < n; s++) {
        ang = -Math.PI / 2 + step * s;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(ang) * R, cy + Math.sin(ang) * R);
        ctx.strokeStyle = crest ? withAlpha(T.text, 0.1) : T.line;
        ctx.lineWidth = 0.8;
        ctx.setLineDash(crest ? [2, 5] : []);
        ctx.stroke();
      }
      ctx.setLineDash([]);

      // series
      series.forEach(function (ser, si) {
        var col = T[ser.color] || ser.color || T.brand;
        var pts = [];
        for (var i2 = 0; i2 < n; i2++) {
          var a2 = -Math.PI / 2 + step * i2;
          var raw = Number(ser.values[i2]);
          var v = Math.max(0, Math.min(max, isFinite(raw) ? raw : 0)) / max;
          var rad = R * v * progress;
          pts.push([cx + Math.cos(a2) * rad, cy + Math.sin(a2) * rad]);
        }
        ctx.beginPath();
        pts.forEach(function (pt, i3) { i3 ? ctx.lineTo(pt[0], pt[1]) : ctx.moveTo(pt[0], pt[1]); });
        ctx.closePath();
        if (ser.fill !== false) {
          var grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, R);
          grad.addColorStop(0, withAlpha(col, crest ? 0.32 : 0.26));
          grad.addColorStop(0.72, withAlpha(col, crest ? 0.1 : 0.06));
          grad.addColorStop(1, withAlpha(col, 0.025));
          ctx.fillStyle = grad;
          ctx.fill();
        }
        ctx.save();
        if (crest && si === 0) {
          ctx.shadowColor = withAlpha(col, 0.32);
          ctx.shadowBlur = 13;
        }
        ctx.strokeStyle = col;
        ctx.lineWidth = ser.width || (crest ? 2.1 : 1.8);
        ctx.setLineDash(ser.dashed ? [3, 4] : []);
        ctx.stroke();
        ctx.restore();
        if (series.length <= 2 && ser.fill !== false) {
          pts.forEach(function (pt) {
            ctx.beginPath();
            ctx.arc(pt[0], pt[1], crest ? 3 : 2.6, 0, Math.PI * 2);
            ctx.fillStyle = T.surface;
            ctx.fill();
            ctx.beginPath();
            ctx.arc(pt[0], pt[1], crest ? 1.6 : 1.1, 0, Math.PI * 2);
            ctx.fillStyle = col;
            ctx.fill();
          });
        }
      });

      // labels
      if (labels) {
        ctx.font = (crest ? '600 9px ' : '500 9px ') + T.font;
        ctx.fillStyle = crest ? T.text : T.muted;
        ctx.textBaseline = 'middle';
        for (l = 0; l < n; l++) {
          al = -Math.PI / 2 + step * l;
          lx = cx + Math.cos(al) * (R + (crest ? 25 : 18));
          ly = cy + Math.sin(al) * (R + (crest ? 24 : 16));
          var cos = Math.cos(al);
          ctx.textAlign = Math.abs(cos) < 0.22 ? 'center' : cos > 0 ? 'left' : 'right';
          txt = (axes[l] || '').toUpperCase();
          if (crest) {
            var tw = ctx.measureText(txt).width;
            var bx = ctx.textAlign === 'center' ? lx - tw / 2 - 4 : ctx.textAlign === 'right' ? lx - tw - 8 : lx - 4;
            roundRect(ctx, bx, ly - 8, tw + 8, 16, 5);
            ctx.fillStyle = withAlpha(T.surface, 0.86);
            ctx.fill();
            ctx.strokeStyle = T.line;
            ctx.lineWidth = 0.7;
            ctx.stroke();
            ctx.fillStyle = T.text;
          }
          ctx.fillText(txt, lx, ly);
        }
      }

      // values at the points
      if (showValues && series[0]) {
        var first = series[0];
        ctx.font = '600 9px ' + T.font;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        for (var vi = 0; vi < n; vi++) {
          var va = -Math.PI / 2 + step * vi;
          var vv = Number(first.values[vi]);
          if (!isFinite(vv)) continue;
          var vr = R * (Math.max(0, Math.min(max, vv)) / max) * progress;
          var vx = cx + Math.cos(va) * (vr + 11);
          var vy = cy + Math.sin(va) * (vr + 11);
          ctx.beginPath();
          ctx.arc(vx, vy, 7.5, 0, Math.PI * 2);
          ctx.fillStyle = withAlpha(T.surface, 0.92);
          ctx.fill();
          ctx.strokeStyle = withAlpha(T.brand, 0.32);
          ctx.lineWidth = 0.7;
          ctx.stroke();
          ctx.fillStyle = T.brand;
          ctx.fillText(String(Math.round(vv)), vx, vy + 0.5);
        }
      }

      // central crest
      if (crest) {
        var cs = opts.centerLogoSize || Math.min(76, R * 0.56);
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, cs / 2 + 8, 0, Math.PI * 2);
        ctx.fillStyle = withAlpha(T.surface, 0.94);
        ctx.fill();
        ctx.strokeStyle = withAlpha(T.brand, 0.3);
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(cx, cy, cs / 2 + 4, 0, Math.PI * 2);
        ctx.strokeStyle = T.line;
        ctx.setLineDash([2, 3]);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.arc(cx, cy, cs / 2, 0, Math.PI * 2);
        ctx.clip();
        ctx.fillStyle = T.surface;
        ctx.fillRect(cx - cs / 2, cy - cs / 2, cs, cs);
        if (logoRec && logoRec.ready && !logoRec.failed) {
          var iw = logoRec.img.width, ih = logoRec.img.height;
          var fit = Math.min((cs * 0.72) / iw, (cs * 0.72) / ih);
          var dw = iw * fit, dh = ih * fit;
          ctx.drawImage(logoRec.img, cx - dw / 2, cy - dh / 2, dw, dh);
        } else {
          var initials = String(opts.centerLogoText || 'K').slice(0, 3).toUpperCase();
          ctx.fillStyle = T.brand;
          ctx.font = '700 ' + Math.round(cs * 0.28) + 'px ' + T.font;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(initials, cx, cy + 1);
        }
        ctx.restore();
      }
      ctx.restore();
    }

    register(canvas, function () { draw(1); });
    draw(0);
    var cancel = animate(750, function (e) { draw(e); });
    return function () { cancel(); };
  }

  /* --------------------------------- scatter -------------------------------- */
  function scatter(canvas, opts) {
    opts = opts || {};
    var points = opts.points || [];
    var xKey = opts.xKey, yKey = opts.yKey;
    var T0 = theme();
    var palette = (opts.groups || []).reduce(function (a, g) { a[g.key] = T0[g.color] || g.color; return a; }, {});
    var avatarLimit = opts.avatarLimit == null ? 0 : Number(opts.avatarLimit) || 0;
    var avatarPoints = avatarLimit > 0 ? points.filter(function (pt) { return !!pt.img; }).sort(function (a, b) { return (opts.avatarBy === 'x' ? b.x - a.x : b.y - a.y); }).slice(0, avatarLimit) : [];
    var avatarSet = new Set(avatarPoints);
    var hover = null;
    var progress = 1;
    var avatarCache = {};
    function avatarRec(src) {
        if (!src) return null;
        var rec = avatarCache[src];
        if (!rec) {
            rec = { img: new Image(), ready: false, failed: false };
            rec.img.onload = function () { rec.ready = true; draw(); };
            rec.img.onerror = function () { rec.failed = true; draw(); };
            rec.img.src = src;
            avatarCache[src] = rec;
        }
        return rec;
    }

    function bounds() {
      var xs = points.map(function (p) { return p.x; }), ys = points.map(function (p) { return p.y; });
      var xmin = Math.min.apply(null, xs), xmax = Math.max.apply(null, xs);
      var ymin = Math.min.apply(null, ys), ymax = Math.max.apply(null, ys);
      var padX = (xmax - xmin) * 0.06 || 1, padY = (ymax - ymin) * 0.08 || 1;
      return { xmin: xmin - padX, xmax: xmax + padX, ymin: ymin - padY, ymax: ymax + padY };
    }
    var B = bounds();

    function draw() {
      var T = theme();
      var p = prep(canvas);
      var ctx = p.ctx, w = p.w, h = p.h;
      var pad = { l: 54, r: 18, t: 18, b: 40 };
      var iw = w - pad.l - pad.r, ih = h - pad.t - pad.b;
      function X(v) { return pad.l + ((v - B.xmin) / (B.xmax - B.xmin)) * iw; }
      function Y(v) { return pad.t + ih - ((v - B.ymin) / (B.ymax - B.ymin)) * ih; }

      // grid
      ctx.strokeStyle = T.line; ctx.lineWidth = 1;
      for (var i = 0; i <= 4; i++) {
        var gy = pad.t + (ih / 4) * i;
        ctx.beginPath(); ctx.moveTo(pad.l, gy); ctx.lineTo(pad.l + iw, gy); ctx.stroke();
        var gx = pad.l + (iw / 4) * i;
        ctx.beginPath(); ctx.moveTo(gx, pad.t); ctx.lineTo(gx, pad.t + ih); ctx.stroke();
      }
      ctx.font = '9px ' + T.font;
      ctx.fillStyle = T.muted;
      ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
      for (var j = 0; j <= 4; j++) {
        var vy = B.ymin + ((B.ymax - B.ymin) / 4) * j;
        ctx.fillText(opts.yFmt ? opts.yFmt(vy) : vy.toFixed(1), pad.l - 9, Y(vy));
      }
      ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      for (var k = 0; k <= 4; k++) {
        var vx = B.xmin + ((B.xmax - B.xmin) / 4) * k;
        ctx.fillText(opts.xFmt ? opts.xFmt(vx) : vx.toFixed(1), X(vx), pad.t + ih + 12);
      }
      ctx.fillStyle = T.text;
      ctx.font = '600 9px ' + T.font;
      ctx.textAlign = 'left';
      ctx.fillText((opts.yLabel || '').toUpperCase(), 4, pad.t - 4);
      ctx.textAlign = 'left';
      ctx.fillText((opts.xLabel || '').toUpperCase(), pad.l + iw - 40, pad.t + ih + 12);

 // points
 points.forEach(function (pt) {
 if (avatarSet.has(pt)) return;
 var col = palette[pt.g] || T.brand;
 var isH = hover && hover.p === pt;
 var r = isH ? 6 : 3.4;
 ctx.beginPath();
 ctx.arc(X(pt.x), Y(pt.y), Math.max(0.1, r * progress), 0, Math.PI * 2);
 ctx.fillStyle = isH ? col : withAlpha(col, 0.72);
 ctx.fill();
 if (isH) {
 ctx.beginPath();
 ctx.arc(X(pt.x), Y(pt.y), 10, 0, Math.PI * 2);
 ctx.strokeStyle = withAlpha(col, .45); ctx.lineWidth = 1.2; ctx.stroke();
 }
 });
 // portraits for the highest points in scope
 avatarPoints.forEach(function (pt) {
 var col = palette[pt.g] || T.brand;
 var isH = hover && hover.p === pt;
 var cx = X(pt.x), cy = Y(pt.y);
 var R = (isH ? 14 : 11.5) * Math.max(0.35, progress);
 var rec = avatarRec(pt.img);
 ctx.beginPath(); ctx.arc(cx, cy, R + 3, 0, Math.PI * 2);
 ctx.fillStyle = withAlpha(col, isH ? .34 : .2); ctx.fill();
 ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2);
 ctx.fillStyle = T.surface; ctx.fill();
 if (rec && rec.ready && !rec.failed) {
 ctx.save();
 ctx.beginPath(); ctx.arc(cx, cy, R - 1.2, 0, Math.PI * 2); ctx.clip();
 ctx.drawImage(rec.img, cx - R + 1.2, cy - R + 1.2, (R - 1.2) * 2, (R - 1.2) * 2);
 ctx.restore();
 } else {
 ctx.fillStyle = withAlpha(col, .95);
 ctx.font = '700 ' + Math.round(R * .78) + 'px ' + T.font;
 ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
 ctx.fillText(String((pt.p && pt.p.n) || '?').charAt(0).toUpperCase(), cx, cy + .5);
 }
 ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2);
 ctx.strokeStyle = isH ? col : withAlpha(col, .9); ctx.lineWidth = isH ? 2.6 : 2; ctx.stroke();
 });
    }

    function hit(ev) {
      var rect = canvas.getBoundingClientRect();
      var mx = ev.clientX - rect.left, my = ev.clientY - rect.top;
      var T = theme();
      var p = { w: rect.width, h: rect.height };
      var pad = { l: 54, r: 18, t: 18, b: 40 };
      var iw = p.w - pad.l - pad.r, ih = p.h - pad.t - pad.b;
      var best = null, bd = 14 * 14;
      points.forEach(function (pt) {
        var px = pad.l + ((pt.x - B.xmin) / (B.xmax - B.xmin)) * iw;
        var py = pad.t + ih - ((pt.y - B.ymin) / (B.ymax - B.ymin)) * ih;
 var hitR = avatarSet.has(pt) ? 18 : 14;
 var d = (px - mx) * (px - mx) + (py - my) * (py - my);
 if (d < hitR * hitR && d < bd) { bd = d; best = pt; }
      });
      return best;
    }

    canvas.addEventListener('mousemove', function (ev) {
      var h = hit(ev);
      if (h !== hover) { hover = h; draw(); }
      if (opts.onHover) opts.onHover(hover, ev);
    });
    canvas.addEventListener('mouseleave', function () {
      hover = null; draw();
      if (opts.onHover) opts.onHover(null, null);
    });
    canvas.addEventListener('click', function (ev) {
      var h = hit(ev);
      if (h && opts.onClick) opts.onClick(h);
    });

    register(canvas, draw);
    draw();
    animate(700, function (e) { progress = e; draw(); });
  }

  /* ----------------------------------- line --------------------------------- */
  function line(canvas, opts) {
    opts = opts || {};
    var series = opts.series || [];
    var labels = opts.labels || [];
    var T = theme();
    var withArea = opts.area !== false;

    function draw(prog) {
      T = theme();
      var p = prep(canvas);
      var ctx = p.ctx, w = p.w, h = p.h;
      var pad = { l: 38, r: 12, t: 12, b: 24 };
      var iw = w - pad.l - pad.r, ih = h - pad.t - pad.b;
      var all = series.reduce(function (a, s) { return a.concat(s.data); }, []);
      var min = Math.min.apply(null, all), max = Math.max.apply(null, all);
      if (min === max) { min -= 1; max += 1; }
      var span = max - min;
      min -= span * .15; max += span * .15;

      ctx.strokeStyle = T.line; ctx.lineWidth = 1;
      for (var i = 0; i <= 3; i++) {
        var y = pad.t + (ih / 3) * i;
        ctx.beginPath(); ctx.moveTo(pad.l, y); ctx.lineTo(pad.l + iw, y); ctx.stroke();
      }
      ctx.font = '8.5px ' + T.font; ctx.fillStyle = T.muted; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
      for (var j = 0; j <= 3; j++) {
        var v = max - ((max - min) / 3) * j;
        ctx.fillText(opts.yFmt ? opts.yFmt(v) : Math.round(v), pad.l - 7, pad.t + (ih / 3) * j);
      }

      series.forEach(function (s, si) {
        var data = s.data;
        var col = T[s.color] || s.color || T.brand;
        var n = data.length;
        if (!n) return;
        var pts = data.map(function (v, idx) {
          var x = pad.l + (n === 1 ? iw / 2 : (iw / (n - 1)) * idx);
          var y = pad.t + ih - ((v - min) / (max - min)) * ih;
          return [x, y];
        });
        var count = Math.max(1, Math.round((n - 1) * prog));
        if (withArea) {
          ctx.beginPath();
          ctx.moveTo(pts[0][0], pad.t + ih);
          for (var q = 0; q <= count; q++) ctx.lineTo(pts[q][0], pts[q][1]);
          ctx.lineTo(pts[count][0], pad.t + ih);
          ctx.closePath();
          var g = ctx.createLinearGradient(0, pad.t, 0, pad.t + ih);
          g.addColorStop(0, withAlpha(col, .2));
          g.addColorStop(1, withAlpha(col, 0));
          ctx.fillStyle = g; ctx.fill();
        }
        ctx.beginPath();
        for (var q2 = 0; q2 <= count; q2++) {
          q2 ? ctx.lineTo(pts[q2][0], pts[q2][1]) : ctx.moveTo(pts[q2][0], pts[q2][1]);
        }
        ctx.strokeStyle = col; ctx.lineWidth = 1.9; ctx.lineJoin = 'round'; ctx.stroke();
        var last = pts[count];
        ctx.beginPath(); ctx.arc(last[0], last[1], 3, 0, Math.PI * 2);
        ctx.fillStyle = col; ctx.fill();
      });

      if (labels.length) {
        ctx.font = '8.5px ' + T.font; ctx.fillStyle = T.muted;
        ctx.textAlign = 'center'; ctx.textBaseline = 'top';
        labels.forEach(function (l, idx) {
          var x = pad.l + (labels.length === 1 ? iw / 2 : (iw / (labels.length - 1)) * idx);
          ctx.fillText(l, x, pad.t + ih + 8);
        });
      }
    }

    register(canvas, function () { draw(1); });
    draw(0);
    animate(800, function (e) { draw(e); });
  }

  /* ----------------------------------- bars --------------------------------- */
  function bars(canvas, opts) {
    opts = opts || {};
    var data = opts.data || [];
    var horizontal = opts.horizontal !== false;

    function draw(prog) {
      var T = theme();
      var p = prep(canvas);
      var ctx = p.ctx, w = p.w, h = p.h;
      var max = Math.max.apply(null, data.map(function (d) { return d.value; }).concat([1]));
      if (horizontal) {
        var rowH = h / Math.max(1, data.length);
        var labelW = opts.labelWidth || 84;
        data.forEach(function (d, i) {
          var y = i * rowH + rowH * .22;
          var bh = rowH * .56;
          ctx.font = '10px ' + T.fontBody; ctx.fillStyle = T.muted; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
          ctx.fillText(d.label, 0, i * rowH + rowH / 2);
          ctx.fillStyle = T.surface3;
          roundRect(ctx, labelW, y, w - labelW - 34, bh, 3); ctx.fill();
          var bw = (w - labelW - 34) * (d.value / max) * prog;
          ctx.fillStyle = T[d.color] || d.color || T.brand;
          roundRect(ctx, labelW, y, Math.max(2, bw), bh, 3); ctx.fill();
          ctx.fillStyle = T.text; ctx.textAlign = 'right';
          ctx.font = '500 10px ' + T.font;
          ctx.fillText(opts.fmt ? opts.fmt(d.value) : d.value, w, i * rowH + rowH / 2);
        });
      } else {
        var pad = { l: 8, r: 8, t: 8, b: 22 };
        var iw = (w - pad.l - pad.r) / Math.max(1, data.length);
        data.forEach(function (d, i) {
          var bh2 = (h - pad.t - pad.b) * (d.value / max) * prog;
          var x = pad.l + i * iw + iw * .18;
          ctx.fillStyle = T[d.color] || d.color || T.brand;
          roundRect(ctx, x, h - pad.b - bh2, iw * .64, bh2, 3); ctx.fill();
          ctx.font = '8.5px ' + T.font; ctx.fillStyle = T.muted; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
          ctx.fillText(d.label, x + iw * .32, h - pad.b + 5);
        });
      }
    }

    register(canvas, function () { draw(1); });
    draw(0);
    animate(700, function (e) { draw(e); });
  }

  function roundRect(ctx, x, y, w, h, r) {
    if (!isFinite(x) || !isFinite(y) || !isFinite(w) || !isFinite(h)) return;
    if (w < 0) { x += w; w = -w; }
    if (h < 0) { y += h; h = -h; }
    r = Math.max(0, Math.min(r, h / 2, w / 2));
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  /* --------------------------------- sparkline ------------------------------ */
  function spark(canvas, opts) {
    opts = opts || {};
    var data = opts.data || [];
    function draw() {
      var T = theme();
      var p = prep(canvas);
      var ctx = p.ctx, w = p.w, h = p.h;
      if (data.length < 2) return;
      var min = Math.min.apply(null, data), max = Math.max.apply(null, data);
      var span = max - min || 1;
      var col = T[opts.color] || opts.color || T.brand;
      var pts = data.map(function (v, i) {
        return [(w / (data.length - 1)) * i, h - 4 - ((v - min) / span) * (h - 8)];
      });
      ctx.beginPath(); ctx.moveTo(pts[0][0], h);
      pts.forEach(function (pt) { ctx.lineTo(pt[0], pt[1]); });
      ctx.lineTo(w, h); ctx.closePath();
      var g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, withAlpha(col, .22)); g.addColorStop(1, withAlpha(col, 0));
      ctx.fillStyle = g; ctx.fill();
      ctx.beginPath();
      pts.forEach(function (pt, i) { i ? ctx.lineTo(pt[0], pt[1]) : ctx.moveTo(pt[0], pt[1]); });
      ctx.strokeStyle = col; ctx.lineWidth = 1.6; ctx.lineJoin = 'round'; ctx.stroke();
    }
    register(canvas, draw);
    draw();
  }

  /* --------------------------------- heatmap -------------------------------- */
  function heatmap(canvas, opts) {
    opts = opts || {};
    var rows = opts.rows || [], cols = opts.cols || [], values = opts.values || [];
    function draw() {
      var T = theme();
      var p = prep(canvas);
      var ctx = p.ctx, w = p.w, h = p.h;
      var padL = 110, padT = 20;
      var cw = (w - padL - 4) / cols.length;
      var ch = (h - padT - 4) / rows.length;
      ctx.font = '9px ' + T.font; ctx.fillStyle = T.muted; ctx.textBaseline = 'middle';
      cols.forEach(function (c, i) {
        ctx.textAlign = 'center';
        ctx.fillText(c, padL + cw * i + cw / 2, 9);
      });
      rows.forEach(function (r, ri) {
        ctx.textAlign = 'right';
        ctx.fillText(r, padL - 8, padT + ch * ri + ch / 2);
        cols.forEach(function (c, ci) {
          var v = (values[ri] && values[ri][ci]) || 0;
          ctx.fillStyle = v > 66 ? withAlpha(T.brand, .55 + v / 400) : v > 33 ? withAlpha(T.gold, .35) : withAlpha(T.coral, .3);
          roundRect(ctx, padL + cw * ci + 1, padT + ch * ri + 1, cw - 2, ch - 2, 3);
          ctx.fill();
          if (v) {
            ctx.fillStyle = T.bg; ctx.textAlign = 'center'; ctx.font = '600 8px ' + T.font;
            ctx.fillText(v, padL + cw * ci + cw / 2, padT + ch * ri + ch / 2);
          }
        });
      });
    }
    register(canvas, draw);
    draw();
  }

  /* redraw on theme change */
  new MutationObserver(function () {
    registry.forEach(function (e) { try { e.draw(); } catch (err) {} });
  }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  global.KChart = { radar: radar, scatter: scatter, line: line, bars: bars, spark: spark, heatmap: heatmap, theme: theme, withAlpha: withAlpha };
})(window);