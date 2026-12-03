/* ==========================================================================
   KESTREL — competition workspace
   Create and manage private competitions. Included with Club and Founder.
   ========================================================================== */
(function (global) {
'use strict';
var U = global.KIT, KB = global.KB, KV = global.KV = global.KV || {};
function crumb(label) { return '<div class="crumb"><a href="#/">Kestrel</a><span style="opacity:.5">/</span><a href="#/competitions">Competitions</a><span style="opacity:.5">/</span><span>' + label + '</span></div>'; }
function rowHtml(c) {
var format = c.format === 'knockout' ? 'Knockout' : c.format === 'group-knockout' ? 'Groups + knockout' : 'League';
var meta = [c.country, c.season, format, c.teams ? c.teams + ' teams' : ''].filter(Boolean).join(' · ');
return '<div class="comp-item"><div><b>' + U.esc(c.name) + '</b><small>' + U.esc(meta || 'Draft competition') + (c.notes ? ' · ' + U.esc(c.notes) : '') + '</small></div><span class="badge">Draft</span><button class="icon-btn" type="button" data-comp-delete="' + U.esc(c.id) + '" aria-label="Delete competition">✕</button></div>';
}
function formHtml() {
return '<div class="acct-card"><div class="eyebrow no-rule">New competition</div><h3>Set up the competition.</h3><p class="acct-muted">Start with the structure. You can refine squads, fixtures and reports afterwards.</p>' +
'<form id="compForm"><div class="field"><label for="compName">Competition name</label><input id="compName" type="text" placeholder="Example: Oasis League" autocomplete="off" required></div>' +
'<div class="acct-form"><div class="field"><label for="compCountry">Country</label><input id="compCountry" type="text" placeholder="Libya"></div><div class="field"><label for="compSeason">Season</label><input id="compSeason" type="text" placeholder="2026/27"></div></div>' +
'<div class="acct-form"><div class="field"><label for="compFormat">Format</label><select id="compFormat"><option value="league">League</option><option value="knockout">Knockout</option><option value="group-knockout">Groups + knockout</option></select></div><div class="field"><label for="compTeams">Teams</label><input id="compTeams" type="number" min="2" max="64" step="1" value="16"></div></div>' +
'<div class="field"><label for="compNotes">Notes</label><input id="compNotes" type="text" maxlength="280" placeholder="Optional: promotion, cup rules, data source"></div>' +
'<div class="acct-actions"><button class="btn btn-brand" type="submit">Create competition</button><a class="btn" href="#/competitions">Back to competitions</a></div><p class="fine" id="compMsg">Private to your account. Up to 24 competitions.</p></form></div>';
}
function workspaceHtml(data) {
var rows = data.competitions || [];
return '<div class="page-head acct-head"><div class="shell">' + crumb('New competition') +
'<div class="acct-hero"><div><div class="eyebrow">Competition workspace</div><h1>Build your own competition.</h1><p class="lab-lede">Create the structure, then attach squads, fixtures and reports. Competition creation is part of Club and Founder access.</p></div>' +
'<div class="acct-seal"><span class="status-dot"></span><b>' + (data.subscription && data.subscription.plan === 'founder' ? 'Founder workspace' : 'Club workspace') + '</b><small>Included</small></div></div></div></div>' +
'<div class="shell" style="padding-top:24px"><div class="comp-workspace-grid">' + formHtml() +
'<div class="acct-card"><div class="acct-card-top"><div class="eyebrow no-rule">My competitions</div><span class="badge">' + rows.length + ' / 24</span></div><p class="acct-muted">' + (rows.length ? 'Private drafts on this account.' : 'No competitions yet. Your first one appears here.') + '</p><div class="comp-list" id="compList">' + (rows.length ? rows.map(rowHtml).join('') : '<p class="fine">Nothing created yet.</p>') + '</div></div>' +
'</div></div>';
}
function limitedHtml(data) {
var active = !!(data.subscription && data.subscription.active);
if (!active) return '<div class="shell" style="padding-top:44px">' + KB.paywall('Competition creation is a Club feature.', 'Create private competitions, attach squads and fixtures, and keep every report in one workspace. Pro keeps the full database and AI Scout.') + '<p class="fine" style="margin-top:16px"><a href="#/competitions">Back to competitions</a></p></div>';
return '<div class="page-head acct-head"><div class="shell">' + crumb('New competition') +
'<div class="acct-hero"><div><div class="eyebrow">Competition workspace</div><h1>Competition creation is part of Club.</h1><p class="lab-lede">Your Pro membership already opens the full database, AI Scout and reports. Upgrade to Club to create and run private competitions for your recruitment room.</p></div>' +
'<div class="acct-seal is-pending"><span class="status-dot"></span><b>Club feature</b><small>Upgrade</small></div></div></div></div>' +
'<div class="shell" style="padding-top:24px"><div class="acct-card"><div class="eyebrow no-rule">What Club adds</div><h3>Run the competition, not just watch it.</h3><div class="acct-rows"><div><span>Competition workspace</span><b>Create up to 24</b></div><div><span>Squads and fixtures</span><b>Private to your account</b></div><div><span>Reports</span><b>Share with your room</b></div></div><div class="acct-actions"><button class="btn btn-brand" type="button" data-upgrade>Upgrade to Club</button><a class="btn" href="#/competitions">Back to competitions</a></div><p class="fine">Club is €49/month. Founder access includes it for life.</p></div></div></div>';
}
KV.competitionsNew = function () {
return {
title: 'Create competition',
html: '<div class="shell" id="compRoot" style="padding-top:44px"><div class="acct-loading"><span></span><p>Opening the competition workspace…</p></div></div>',
mount: function () {
var root = U.$('#compRoot');
fetch('/api/me', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (data) {
if (!data.ok) throw new Error('Could not load account');
KB.apply(data);
if (!data.canCreateCompetitions) { root.outerHTML = limitedHtml(data); bindLimited(); return; }
root.outerHTML = workspaceHtml(data);
bindWorkspace();
}).catch(function (e) {
root.innerHTML = '<div class="acct-card"><div class="eyebrow">Competition</div><h3>Could not open the workspace.</h3><p class="acct-muted">' + U.esc(e.message) + '</p><a class="btn" href="#/account">My account</a></div>';
});
}
};
};
function bindLimited() { U.$$('[data-upgrade]').forEach(function (b) { b.addEventListener('click', function () { if (KB.open) KB.open(); }); }); }
function bindWorkspace() {
var form = U.$('#compForm');
if (form) form.addEventListener('submit', function (e) {
e.preventDefault();
var btn = form.querySelector('button[type="submit"]');
var msg = U.$('#compMsg');
var payload = {
name: (U.$('#compName') || {}).value || '',
country: (U.$('#compCountry') || {}).value || '',
season: (U.$('#compSeason') || {}).value || '',
format: (U.$('#compFormat') || {}).value || 'league',
teams: (U.$('#compTeams') || {}).value || 16,
notes: (U.$('#compNotes') || {}).value || ''
};
btn.disabled = true; btn.textContent = 'Creating…';
fetch('/api/competitions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
.then(function (r) { return r.json(); }).then(function (d) {
if (!d.ok) throw new Error(d.error || 'Could not create the competition');
form.reset();
if (msg) msg.innerHTML = '<b style="color:var(--brand)">Competition created.</b> Add squads and fixtures next.';
U.toast('Competition created');
if (global.KAPP) global.KAPP.render();
}).catch(function (err) { btn.disabled = false; btn.textContent = 'Create competition'; if (msg) msg.innerHTML = '<span style="color:var(--coral)">' + U.esc(err.message) + '</span>'; });
});
var list = U.$('#compList');
if (list) list.addEventListener('click', function (e) {
var btn = e.target.closest('[data-comp-delete]');
if (!btn) return;
e.preventDefault();
btn.disabled = true;
fetch('/api/competitions/' + encodeURIComponent(btn.getAttribute('data-comp-delete')), { method: 'DELETE' })
.then(function (r) { return r.json(); }).then(function (d) {
if (!d.ok) throw new Error(d.error || 'Could not delete');
U.toast('Competition removed');
if (global.KAPP) global.KAPP.render();
}).catch(function (err) { btn.disabled = false; U.toast(err.message, 'error'); });
});
}
})(window);
