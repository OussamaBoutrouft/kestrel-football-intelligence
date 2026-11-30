/* ==========================================================================
   KESTREL — live match layer
   Polls /api/live, overlays scores on the fixture index, emits kestrel:live
   ========================================================================== */
(function (global) {
  'use strict';
  var U = global.KIT, KD = global.KD;
  var LV = global.KLV = {};
  LV.data = null;
  LV.loading = false;
  LV.lastAt = 0;
  LV.error = null;

  LV.rebuild = function () {
    var today = KD.today;
    var up = KD.fixtures.filter(function (f) { return !f.fin && !f.live && f.d >= today; })
      .sort(function (a, b) { return a.d < b.d ? -1 : 1; });
    var rec = KD.fixtures.filter(function (f) { return f.fin; })
      .sort(function (a, b) { return a.d < b.d ? 1 : -1; });
    KD.upcoming.length = 0;
    KD.recent.length = 0;
    up.forEach(function (f) { KD.upcoming.push(f); });
    rec.forEach(function (f) { KD.recent.push(f); });
    KD.nextByTeam = {};
    KD.upcoming.forEach(function (f) {
      if (!KD.nextByTeam[f.h]) KD.nextByTeam[f.h] = f;
      if (!KD.nextByTeam[f.a]) KD.nextByTeam[f.a] = f;
    });
  };

  LV.apply = function (data) {
    if (!data || !data.ok) return;
    LV.data = data;
    KD.live = data;
    var changed = false;
    (data.matches || []).forEach(function (m) {
      var f = KD.fixtureById[m.id];
      if (!f) return;
      if (m.h && m.h.score != null) f.hg = m.h.score;
      if (m.a && m.a.score != null) f.ag = m.a.score;
      f.started = !!m.started;
      f.fin = !!m.finished;
      f.live = m.state === 'live';
      f.minute = m.minute || '';
      f.liveState = m.state;
      f.liveTs = m.ts || null;
      changed = true;
    });
    if (changed) LV.rebuild();
    U.$$('.live-count').forEach(function (el) {
      var n = LV.count();
      el.textContent = n ? String(n) : 'Live';
    });
    U.$$('.live-nav').forEach(function (el) { el.classList.toggle('has-live', LV.count() > 0); });
    try { global.dispatchEvent(new CustomEvent('kestrel:live', { detail: data })); } catch (e) {}
  };

  LV.count = function () {
    var d = LV.data;
    if (!d || !d.matches) return 0;
    return d.matches.filter(function (m) { return m.state === 'live' && (KD.leagueById[m.l] || KD.teamById[m.h.id] || KD.teamById[m.a.id]); }).length;
  };

  LV.forUs = function () {
    var d = LV.data;
    if (!d || !d.matches) return [];
    return d.matches.filter(function (m) { return KD.leagueById[m.l] || KD.teamById[m.h.id] || KD.teamById[m.a.id]; });
  };

  LV.live = function () { return LV.forUs().filter(function (m) { return m.state === 'live'; }); };
  LV.finished = function () { return LV.forUs().filter(function (m) { return m.state === 'ft'; }); };
  LV.scheduled = function () { return LV.forUs().filter(function (m) { return m.state === 'sched'; }); };

  LV.refresh = function (force) {
    if (LV.loading) return Promise.resolve(LV.data);
    if (!force && Date.now() - LV.lastAt < 7000) return Promise.resolve(LV.data);
    LV.loading = true;
    var ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = ctl ? setTimeout(function () { ctl.abort(); }, 10000) : null;
    return fetch('/api/live', { cache: 'no-store', signal: ctl ? ctl.signal : undefined })
      .then(function (r) { return r.json(); })
      .then(function (data) {
        if (!data || !data.ok) throw new Error((data && data.error) || 'No live feed');
        LV.error = null;
        LV.lastAt = Date.now();
        LV.apply(data);
        return data;
      })
      .catch(function (e) { LV.error = e.message || 'Live feed unavailable'; return LV.data; })
      .finally(function () {
        if (timer) clearTimeout(timer);
        LV.loading = false;
      });
  };

  LV.start = function () {
    if (LV._started) return;
    LV._started = true;
    LV.refresh(true);
    setInterval(function () { if (!document.hidden) LV.refresh(); }, 20000);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) LV.refresh(true); });
  };

  LV.ago = function () {
    if (!LV.lastAt) return 'Connecting…';
    var s = Math.max(0, Math.round((Date.now() - LV.lastAt) / 1000));
    return s < 5 ? 'Just now' : s < 60 ? s + 's ago' : Math.round(s / 60) + 'm ago';
  };
})(window);