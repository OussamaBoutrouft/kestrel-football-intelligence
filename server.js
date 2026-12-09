/* ==========================================================================
   KESTREL — local server + player photo cache
   node server.js  →  http://localhost:8086
   ========================================================================== */
'use strict';
const http = require('http');
const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');

const ROOT = __dirname;
/* Local .env support: production continues to use the host environment. */
try {
const envFile = path.join(ROOT, '.env');
if (fs.existsSync(envFile)) fs.readFileSync(envFile, 'utf8').split(/\r?\n/).forEach(function (line) {
line = line.trim();
if (!line || line.charAt(0) === '#') return;
const i = line.indexOf('=');
if (i < 1) return;
const key = line.slice(0, i).trim();
let value = line.slice(i + 1).trim();
if ((value.charAt(0) === '"' && value.charAt(value.length - 1) === '"') || (value.charAt(0) === "'" && value.charAt(value.length - 1) === "'")) value = value.slice(1, -1);
if (key && process.env[key] === undefined) process.env[key] = value;
});
} catch (e) {}
const PORT = Number(process.env.PORT || 8086);
const TRUST_PROXY = process.env.TRUST_PROXY === '1' || process.env.RENDER === 'true' || !!process.env.RENDER_SERVICE_ID;
const MAX_BODY_BYTES = 64 * 1024;
const PLAYER_DIR = path.join(ROOT, 'assets', 'img', 'players');
const FOTMOB = 'https://images.fotmob.com/image_resources/playerimages/';
const PRIVATE_DIR = path.join(ROOT, '.kestrel-data');
const DATABASE_URL = process.env.DATABASE_URL || '';
const SUBS_FILE = path.join(PRIVATE_DIR, 'subscriptions.json');
const WAIT_FILE = path.join(PRIVATE_DIR, 'waitlist.json');
const OPS_FILE = path.join(PRIVATE_DIR, 'ops.json');
const OUTBOX_FILE = path.join(PRIVATE_DIR, 'outbox.json');
const ANALYTICS_FILE = path.join(PRIVATE_DIR, 'analytics.json');
const AUTH_FILE = path.join(PRIVATE_DIR, 'auth-tokens.json');
const COMP_FILE = path.join(PRIVATE_DIR, 'competitions.json');
const LIVE_TTL = 15000;
fs.mkdirSync(PRIVATE_DIR, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8'
};

fs.mkdirSync(PLAYER_DIR, { recursive: true });

/* ---------- tiny fetch queue ---------- */
let active = 0;
const queue = [];
function slot() {
  return new Promise((resolve) => {
    const run = () => { active++; resolve(() => { active--; const n = queue.shift(); if (n) n(); }); };
    if (active < 6) run(); else queue.push(run);
  });
}

function initials(name) {
  return String(name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
}
function fallbackSvg(id) {
  const hue = (Number(id) * 37) % 360;
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">' +
    '<rect width="100" height="100" fill="hsl(' + hue + ',26%,22%)"/>' +
    '<circle cx="50" cy="37" r="16" fill="rgba(255,255,255,.2)"/>' +
    '<path d="M20 92c4-17 15-26 30-26s26 9 30 26z" fill="rgba(255,255,255,.2)"/></svg>';
}

async function fetchPhoto(id) {
  const headers = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
    'Referer': 'https://www.fotmob.com/',
    'Accept': 'image/avif,image/webp,image/png,image/*,*/*;q=0.8'
  };
  let res = await fetch(FOTMOB + id + '_large.png', { headers });
  if (!res.ok || !/image/.test(res.headers.get('content-type') || '')) res = await fetch(FOTMOB + id + '.png', { headers });
  if (!res.ok) throw new Error('upstream ' + res.status);
  const type = res.headers.get('content-type') || '';
  if (!/image/.test(type)) throw new Error('not an image');
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 200) throw new Error('empty');
  await fsp.writeFile(path.join(PLAYER_DIR, id + '.png'), buf);
  return buf;
}


/* ---------- tiny JSON store, cookies and subscription state ---------- */
function loadJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return fallback; }
}
function writeLocal(file, value) {
  try { fs.writeFileSync(file, JSON.stringify(value, null, 2)); } catch (e) {}
}
let db = null;
const dbWrites = {};
const DB_KEYS = new Map([[SUBS_FILE, 'subscriptions'], [WAIT_FILE, 'waitlist'], [OPS_FILE, 'ops'], [OUTBOX_FILE, 'outbox'], [ANALYTICS_FILE, 'analytics'], [AUTH_FILE, 'auth'], [COMP_FILE, 'competitions']]);
function saveJson(file, value) {
  writeLocal(file, value);
  const key = DB_KEYS.get(file);
  if (!db || !key) return;
  let text;
  try { text = JSON.stringify(value); } catch (e) { return; }
  dbWrites[key] = (dbWrites[key] || Promise.resolve()).then(function () {
    return db.query('INSERT INTO kestrel_state (key, value, updated_at) VALUES ($1, $2::jsonb, now()) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()', [key, text]);
  }).catch(function (err) { console.error('Postgres save failed (' + key + '):', err.message); });
}
async function initStore() {
  if (!DATABASE_URL) return;
  try {
    const { Pool } = require('pg');
    db = new Pool({ connectionString: DATABASE_URL, max: 3, ssl: /sslmode=require|\.render\.com/.test(DATABASE_URL) ? { rejectUnauthorized: false } : false });
    await db.query('CREATE TABLE IF NOT EXISTS kestrel_state (key text PRIMARY KEY, value jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now())');
    const result = await db.query('SELECT key, value FROM kestrel_state');
    result.rows.forEach(function (row) {
      const value = row.value;
      if (row.key === 'subscriptions') { if (value && value.users) { subs = value; writeLocal(SUBS_FILE, subs); } }
      if (row.key === 'ops') { if (value && typeof value === 'object') { ops = value; writeLocal(OPS_FILE, ops); } }
      if (row.key === 'waitlist') { if (Array.isArray(value)) { waitlist = value; waitlist = normalizeWaitlist(); writeLocal(WAIT_FILE, waitlist); } }
      if (row.key === 'outbox') { if (Array.isArray(value)) { outbox = value; writeLocal(OUTBOX_FILE, outbox); } }
      if (row.key === 'analytics') { if (value && value.days) { analytics = value; writeLocal(ANALYTICS_FILE, analytics); } }
      if (row.key === 'auth') { if (Array.isArray(value)) { authTokens = value; writeLocal(AUTH_FILE, authTokens); } }
    });
    console.log('  Store:    Postgres (durable)');
  } catch (err) {
    db = null;
    console.error('  Store:    local JSON only — Postgres unavailable:', err.message);
  }
}
let subs = loadJson(SUBS_FILE, { users: {} });
if (!subs || !subs.users) subs = { users: {} };
let waitlist = loadJson(WAIT_FILE, []);
if (!Array.isArray(waitlist)) waitlist = [];
let ops = loadJson(OPS_FILE, {});
if (!ops || typeof ops !== 'object') ops = {};
let outbox = loadJson(OUTBOX_FILE, []);
if (!Array.isArray(outbox)) outbox = [];
let analytics = loadJson(ANALYTICS_FILE, { days: {} });
if (!analytics || typeof analytics !== 'object' || !analytics.days) analytics = { days: {} };
let authTokens = loadJson(AUTH_FILE, []);
if (!Array.isArray(authTokens)) authTokens = [];
let competitions = loadJson(COMP_FILE, { rows: [] });
if (!competitions || !Array.isArray(competitions.rows)) competitions = { rows: [] };

const OPS_PASSWORD = String(process.env.KESTREL_ADMIN_PASSWORD || '').trim();
const OPS_ENABLED = OPS_PASSWORD.length >= 12;
if (OPS_PASSWORD && !OPS_ENABLED) console.error('[kestrel] KESTREL_ADMIN_PASSWORD must be at least 12 characters. Owner console disabled.');
if (!OPS_PASSWORD) console.warn('[kestrel] Owner console disabled: set KESTREL_ADMIN_PASSWORD (12+ characters).');
const OWNER_CODE = String(process.env.KESTREL_OWNER_CODE || '').trim();
const OWNER_EMAIL = cleanEmail(process.env.KESTREL_OWNER_EMAIL || '');
const OPS_COOKIE = 'kestrel_ops';
function adminCookieName(req) { return requestIsSecure(req) ? '__Host-kestrel_ops' : OPS_COOKIE; }
const RESEND_KEY = process.env.RESEND_API_KEY || '';
const PUBLIC_BASE = (process.env.PUBLIC_URL || '').replace(/\/$/, '');
const BETA_SEATS = 500;
const DEMO_DAYS = 7;

const PLANS = {
  'pro-monthly': { id: 'pro-monthly', name: 'Pro', amount: 19, currency: 'EUR', interval: 'month', days: 30, label: 'Pro monthly' },
  'pro-yearly': { id: 'pro-yearly', name: 'Pro', amount: 180, currency: 'EUR', interval: 'year', days: 365, label: 'Pro annual' },
  'club-monthly': { id: 'club-monthly', name: 'Club', amount: 49, currency: 'EUR', interval: 'month', days: 30, label: 'Club monthly' }
};
const PLAN_LIST = Object.keys(PLANS).map(k => PLANS[k]);
const FOUNDER_PLAN = { id: 'founder', name: 'Founder', amount: 0, currency: 'EUR', interval: 'lifetime', days: 36500, label: 'Founder lifetime' };

/* ---------- Paddle Billing (merchant of record) ---------- */
const PADDLE_RAW_ENV = String(process.env.PADDLE_ENVIRONMENT || process.env.PADDLE_ENV || '').trim().toLowerCase();
const PADDLE_ENV = PADDLE_RAW_ENV === 'sandbox' ? 'sandbox' : (PADDLE_RAW_ENV === 'production' || PADDLE_RAW_ENV === 'live') ? 'production' : '';
if ((process.env.PADDLE_API_KEY || process.env.PADDLE_WEBHOOK_SECRET || process.env.PADDLE_CLIENT_TOKEN) && !PADDLE_ENV) {
console.error('[kestrel] PADDLE_ENV must be "sandbox" or "production". Refusing to guess.');
process.exit(1);
}
const PADDLE_API = PADDLE_ENV === 'production' ? 'https://api.paddle.com' : 'https://sandbox-api.paddle.com';
const PADDLE_KEY = process.env.PADDLE_API_KEY || '';
const PADDLE_SECRET = process.env.PADDLE_WEBHOOK_SECRET || '';
const PADDLE_CLIENT_TOKEN = String(process.env.PADDLE_CLIENT_TOKEN || '').trim();
const PADDLE_READY = !!(PADDLE_KEY && PADDLE_SECRET && PADDLE_ENV);
const PADDLE_CLIENT_READY = !!(PADDLE_ENV && PADDLE_CLIENT_TOKEN && (PADDLE_ENV === 'production' ? PADDLE_CLIENT_TOKEN.indexOf('live_') === 0 : PADDLE_CLIENT_TOKEN.indexOf('test_') === 0));
if (PADDLE_CLIENT_TOKEN && !PADDLE_CLIENT_READY) {
console.error('[kestrel] PADDLE_CLIENT_TOKEN must start with "test_" in sandbox and "live_" in production. Refusing to start with a mismatched token.');
process.exit(1);
}
const ESCROW_FILE = path.join(PRIVATE_DIR, 'escrow.json');
const PADDLE_PRICE_ENV = { 'pro-monthly': 'PADDLE_PRICE_PRO_MONTHLY', 'pro-yearly': 'PADDLE_PRICE_PRO_YEARLY', 'club-monthly': 'PADDLE_PRICE_CLUB_MONTHLY' };
const PADDLE_TEST = PADDLE_ENV !== 'production';
function paddlePriceId(planId) {
const raw = String(process.env[PADDLE_PRICE_ENV[planId]] || '').trim();
return /^pri_[a-z\d]{26}$/.test(raw) ? raw : '';
}
function posterCountry(req) {
const headers = req.headers || {};
const h = function (name) { const v = headers[name]; return String(Array.isArray(v) ? v[0] : v || '').trim(); };
const candidate = h('cf-ipcountry') || h('x-vercel-ip-country') || h('x-country-code') || h('x-geo-country');
return { code: /^[A-Za-z]{2}$/.test(candidate) ? candidate.toUpperCase() : '', source: candidate ? 'header' : 'ip' };
}
function paddleCheckoutReady() {
return PADDLE_READY && PADDLE_CLIENT_READY && Object.keys(PADDLE_PRICE_ENV).every(function (k) { return !!paddlePriceId(k); });
}
const PADDLE_BILLING = paddleCheckoutReady() ? 'paddle' : (process.env.STRIPE_SECRET_KEY ? 'stripe' : 'unconfigured');
async function startPaddleCheckout(user, plan, email) {
const priceId = paddlePriceId(plan.id);
if (!priceId) throw new Error('This plan has no Paddle price configured');
const customData = { user_id: user.id, plan: plan.id };
const cleanMail = cleanEmail(email) || cleanEmail(user.email);
if (cleanMail) customData.email = cleanMail;
if (user.name) customData.name = cleanText(user.name, 80);
const tx = await paddleCall('POST', '/transactions', {
items: [{ price_id: priceId, quantity: 1 }],
collection_mode: 'automatic',
custom_data: customData
});
if (!tx.checkout || !tx.checkout.url) throw new Error('Paddle did not return a checkout link');
user.paddleCheckout = { transaction: tx.id, plan: plan.id, at: Date.now() };
saveJson(SUBS_FILE, subs);
return { ok: true, provider: 'paddle', url: tx.checkout.url, transactionId: tx.id };
}
async function paddleCall(method, apiPath, body) {
const res = await fetch(PADDLE_API + apiPath, {
method: method,
headers: { 'Authorization': 'Bearer ' + PADDLE_KEY, 'Content-Type': 'application/json', 'Paddle-Version': '1' },
body: body === undefined ? undefined : JSON.stringify(body)
});
let json = null;
try { json = await res.json(); } catch (e) {}
if (!res.ok) {
const detail = json && json.error ? (json.error.detail || json.error.code || json.error.type) : '';
const err = new Error(detail || ('Paddle error ' + res.status));
err.status = res.status;
throw err;
}
return (json && json.data) || {};
}
function verifyPaddleSignature(raw, header) {
if (!header) return false;
const parts = {};
String(header).split(';').forEach(function (chunk) {
const i = chunk.indexOf('=');
if (i > 0) parts[chunk.slice(0, i).trim()] = chunk.slice(i + 1).trim();
});
if (!parts.ts || !parts.h1) return false;
const age = Math.abs(Date.now() / 1000 - Number(parts.ts));
if (!isFinite(age) || age > 300) return false;
const expected = crypto.createHmac('sha256', PADDLE_SECRET).update(parts.ts + ':' + raw).digest('hex');
const a = Buffer.from(parts.h1, 'utf8');
const b = Buffer.from(expected, 'utf8');
return a.length === b.length && crypto.timingSafeEqual(a, b);
}
function escrowByCustomer(customerId) {
if (!customerId) return null;
const escrow = loadJson(ESCROW_FILE, { customers: {} });
const stored = escrow && escrow.customers && escrow.customers[customerId];
if (stored) return stored;
const users = (subs && subs.users) || {};
const fallbackId = Object.keys(users).filter(function (id) {
const u = users[id] || {};
return u.paddleCustomer === customerId || (u.subscription && u.subscription.paddleCustomer === customerId);
})[0];
if (!fallbackId) return null;
const found = users[fallbackId];
return { userId: fallbackId, email: found.email || '', name: found.name || '', plan: (found.subscription && found.subscription.plan) || '' };
}
function rememberPaddleCustomer(customerId, customData) {
if (!customerId) return null;
const escrow = loadJson(ESCROW_FILE, { customers: {} });
if (!escrow) return null;
if (!escrow.customers) escrow.customers = {};
const existing = escrow.customers[customerId] || {};
const plan = customData && PLANS[customData.plan] ? customData.plan : '';
escrow.customers[customerId] = Object.assign({}, existing, {
userId: (customData && customData.user_id) || existing.userId || '',
email: (customData && cleanEmail(customData.email)) || existing.email || '',
name: (customData && cleanText(customData.name, 80)) || existing.name || '',
plan: plan || existing.plan || '',
updatedAt: new Date().toISOString()
});
writeLocal(ESCROW_FILE, escrow);
const linked = escrow.customers[customerId];
if (linked.userId && subs.users[linked.userId]) {
subs.users[linked.userId].paddleCustomer = customerId;
saveJson(SUBS_FILE, subs);
}
return linked;
}
/* ---------- Paddle mirror: customers / subscriptions (typed, idempotent upserts) ---------- */
const PADDLE_MIRROR_FILE = path.join(PRIVATE_DIR, 'paddle-mirror.json');
const SUBSCRIPTION_STATUSES = ['active', 'trialing', 'past_due', 'paused', 'canceled'];
function loadMirror() {
const m = loadJson(PADDLE_MIRROR_FILE, null);
if (!m || typeof m !== 'object') return { customers: {}, subscriptions: {}, updatedAt: null };
if (!m.customers || typeof m.customers !== 'object') m.customers = {};
if (!m.subscriptions || typeof m.subscriptions !== 'object') m.subscriptions = {};
return m;
}
let mirror = loadMirror();
function saveMirror() {
mirror.updatedAt = new Date().toISOString();
writeLocal(PADDLE_MIRROR_FILE, mirror);
}
function mirrorCustomer(customer, occurredAt) {
if (!customer || !customer.id) return { ok: false, reason: 'missing-customer' };
const prev = mirror.customers[customer.id] || {};
const at = String(occurredAt || new Date().toISOString());
const existing = prev.lastEventAt ? Date.parse(prev.lastEventAt) : 0;
if (existing && Date.parse(at) < existing) return { ok: true, stale: true, customerId: customer.id };
const customData = customer.custom_data || {};
mirror.customers[customer.id] = {
customerId: customer.id,
email: cleanEmail(customer.email) || prev.email || '',
name: cleanText(customer.name || (customData && customData.name) || prev.name || '', 80),
userId: (customData && customData.user_id) || prev.userId || '',
status: customer.status || prev.status || 'active',
createdAt: prev.createdAt || customer.created_at || null,
updatedAt: at,
lastEventAt: at
};
saveMirror();
return { ok: true, customerId: customer.id };
}
function mirrorSubscription(sub, occurredAt) {
if (!sub || !sub.id) return { ok: false, reason: 'missing-subscription' };
const prev = mirror.subscriptions[sub.id] || {};
const at = String(occurredAt || new Date().toISOString());
const existing = prev.lastEventAt ? Date.parse(prev.lastEventAt) : 0;
if (existing && Date.parse(at) < existing) return { ok: true, stale: true, subscriptionId: sub.id };
const first = (Array.isArray(sub.items) && sub.items[0]) || {};
const price = first.price || {};
const customData = sub.custom_data || {};
const change = sub.scheduled_change || null;
mirror.subscriptions[sub.id] = {
subscriptionId: sub.id,
customerId: sub.customer_id || prev.customerId || '',
userId: prev.userId || (customData && customData.user_id) || '',
status: String(sub.status || prev.status || ''),
priceId: price.id || prev.priceId || '',
productId: price.product_id || prev.productId || '',
quantity: first.quantity || 1,
currencyCode: sub.currency_code || prev.currencyCode || '',
scheduledChangeAction: change && change.action ? String(change.action) : null,
scheduledChangeAt: change && change.effective_at ? String(change.effective_at) : null,
paddleCreatedAt: sub.created_at || prev.paddleCreatedAt || null,
canceledAt: sub.canceled_at || prev.canceledAt || null,
createdAt: prev.createdAt || at,
updatedAt: at,
lastEventAt: at
};
saveMirror();
return { ok: true, subscriptionId: sub.id, status: mirror.subscriptions[sub.id].status };
}
function accessFromStatus(status) {
const s = String(status || '');
if (s === 'active' || s === 'trialing') return { access: true, reason: s };
if (s === 'past_due') return { access: false, reason: 'past_due', gracePending: true };
if (s === 'paused') return { access: false, reason: 'paused' };
if (s === 'canceled') return { access: false, reason: 'canceled' };
return { access: false, reason: 'unknown' };
}
function subscriptionGrantsAccess(sub) {
return !!(sub && accessFromStatus(sub.status).access);
}
function userPaidAccess(userId) {
const rows = Object.keys(mirror.subscriptions).map(function (k) { return mirror.subscriptions[k]; }).filter(function (s) { return s && s.userId === userId; });
if (!rows.length) return null;
rows.sort(function (a, b) { return Date.parse(b.lastEventAt || 0) - Date.parse(a.lastEventAt || 0); });
const newest = rows[0];
return Object.assign({ subscriptionId: newest.subscriptionId, priceId: newest.priceId, productId: newest.productId, scheduledChangeAction: newest.scheduledChangeAction }, accessFromStatus(newest.status));
}
function accessPayload(user) {
const view = subView(user);
const paid = userPaidAccess(user.id);
const granted = !!(view && view.active);
return {
granted: granted,
source: granted ? (paid ? 'paddle' : 'local') : 'none',
status: granted ? (paid ? paid.reason : 'active') : (paid ? paid.reason : 'none'),
plan: granted ? (view.plan || '') : '',
subscriptionId: paid ? paid.subscriptionId : '',
cancelAtPeriodEnd: !!(view && view.cancelAtPeriodEnd),
endsAt: view ? view.endsAt : null
};
}

function paddleCustomerForUser(userId) {
const rows = Object.keys(mirror.subscriptions).map(function (k) { return mirror.subscriptions[k]; }).filter(function (s) { return s && s.userId === userId && s.customerId; });
rows.sort(function (a, b) { return Date.parse(b.lastEventAt || 0) - Date.parse(a.lastEventAt || 0); });
return rows.length ? rows[0].customerId : '';
}
function paddleSubscriptionsForUser(userId) {
return Object.keys(mirror.subscriptions).map(function (k) { return mirror.subscriptions[k]; }).filter(function (s) { return s && s.userId === userId && s.status !== 'canceled'; }).map(function (s) { return s.subscriptionId; });
}

function applyPaddleSubscription(sub, occurredAt) {
mirrorSubscription(sub, occurredAt);
const customerId = sub && sub.customer_id;
const customer = customerId ? escrowByCustomer(customerId) : null;
if (!customer || !customer.userId) return { ok: true, skipped: 'customer-not-linked' };
const user = subs.users[customer.userId];
if (!user) return { ok: true, skipped: 'user-missing' };
const status = String(sub.status || '');
const gate = accessFromStatus(status);
const active = gate.access;
const previous = user.subscription || {};
if (!gate.access) {
// Denied states (paused, past_due, canceled) must revoke access even when the billing period would otherwise still be running.
previous.graceUntil = null;
}
const eventAt = Date.parse(occurredAt || '');
if (previous.lastPaddleEventAt && eventAt && eventAt < Date.parse(previous.lastPaddleEventAt)) return { ok: true, stale: true, userId: customer.userId };
const items = (sub.items && sub.items[0] && sub.items[0].price && sub.items[0].price.id) || '';
const mapped = Object.keys(PADDLE_PRICE_ENV).filter(function (k) { return paddlePriceId(k) && paddlePriceId(k) === items; })[0];
const periodDays = mapped === 'pro-yearly' ? 365 : 30;
const scheduled = sub.scheduled_change && sub.scheduled_change.action === 'cancel' ? String(sub.scheduled_change.effective_at || '') : '';
const canceledAt = String(sub.canceled_at || '');
user.subscription = Object.assign({}, previous, {
status: status,
plan: mapped || previous.plan || customer.plan || 'pro-monthly',
paddleSubscription: sub.id,
paddleCustomer: customerId,
startedAt: sub.started_at ? (Date.parse(sub.started_at) || previous.startedAt) : (previous.startedAt || Date.now()),
renewsAt: sub.next_billed_at ? Date.parse(sub.next_billed_at) : (active ? (previous.renewsAt || Date.now() + periodDays * 86400000) : (Date.parse(canceledAt) || previous.renewsAt)),
cancelAtPeriodEnd: !!scheduled,
expiresAt: scheduled || (active ? null : (canceledAt || null)),
lastPaddleEventAt: occurredAt || new Date().toISOString()
});
const customerEmail = cleanEmail(customer.email);
if (customerEmail) user.email = customerEmail;
saveJson(SUBS_FILE, subs);
return { ok: true, status: status, userId: customer.userId };
}
function paddleSubscriptionAction(type) {
const name = String(type || '');
if (name.indexOf('subscription.') !== 0) return '';
const action = name.slice('subscription.'.length);
return ['created', 'updated', 'canceled', 'activated', 'past_due', 'paused', 'resumed', 'trialing'].indexOf(action) > -1 ? action : '';
}
function handlePaddleEvent(event) {
const type = String((event && event.event_type) || '');
const data = (event && event.data) || {};
const occurredAt = String((event && event.occurred_at) || '') || new Date().toISOString();
const custom = data.custom_data || {};
const nestedCustomerId = data.customer_id || (data.customer && data.customer.id) || (String(data.id || '').indexOf('ctm_') === 0 ? data.id : '');
if (custom && custom.user_id) rememberPaddleCustomer(nestedCustomerId, custom);
const action = paddleSubscriptionAction(type);
if (action && data.id && String(data.id).indexOf('sub_') === 0) return applyPaddleSubscription(data, occurredAt);
if (type === 'transaction.completed' || type === 'transaction.paid') {
rememberPaddleCustomer(nestedCustomerId, custom);
const customer = nestedCustomerId ? escrowByCustomer(nestedCustomerId) : null;
const user = customer && customer.userId ? subs.users[customer.userId] : null;
const plan = custom && PLANS[custom.plan] ? PLANS[custom.plan] : null;
const previous = (user && user.subscription) || {};
const eventAt = Date.parse(occurredAt || '');
if (previous.lastPaddleEventAt && eventAt && eventAt < Date.parse(previous.lastPaddleEventAt)) return { ok: true, stale: true, userId: customer.userId };
if (user && plan && previous.status !== 'active' && previous.status !== 'trialing' && previous.status !== 'canceled' && previous.status !== 'paused') {
const now = Date.now();
user.subscription = Object.assign({}, previous, { status: 'active', plan: plan.id, startedAt: now, renewsAt: now + plan.days * 86400000, paddleTransaction: data.id, paddleSubscription: data.subscription_id || null, paddleCustomer: nestedCustomerId || null, expiresAt: null, lastPaddleEventAt: occurredAt });
if (customer.email) user.email = customer.email;
saveJson(SUBS_FILE, subs);
return { ok: true, activated: true, userId: customer.userId };
}
return { ok: true, skipped: 'no-linked-user' };
}
if (type === 'customer.created' || type === 'customer.updated') {
const customerId = data.id || nestedCustomerId;
if (custom && custom.user_id) rememberPaddleCustomer(customerId, custom);
mirrorCustomer(data, occurredAt);
if (custom && custom.user_id) {
const customer = escrowByCustomer(customerId);
const user = subs.users[custom.user_id];
if (customer && user) {
if (data.email) { user.email = cleanEmail(data.email) || user.email; customer.email = user.email; }
saveJson(SUBS_FILE, subs);
}
}
return { ok: true, customer: customerId };
}
return { ok: true, ignored: type };
}

/* ---------- data freshness: version manifest + scheduled refresh ---------- */
const DATA_DIR = path.join(ROOT, 'assets', 'js', 'data');
const VERSION_FILE = path.join(DATA_DIR, 'version.json');
const REFRESH_STATE = path.join(PRIVATE_DIR, 'refresh.json');
const REFRESH_LOG = path.join(PRIVATE_DIR, 'refresh.log');
const REFRESH_LOCK = path.join(PRIVATE_DIR, 'refresh.lock');
const AUTO_REFRESH = process.env.KESTREL_AUTO_REFRESH !== '0';
const REFRESH_HOURS = Math.max(1, Number(process.env.KESTREL_REFRESH_HOURS || 24) || 24);
let refreshProc = null;

function readDataVersion() {
  try { return JSON.parse(fs.readFileSync(VERSION_FILE, 'utf8')); } catch (e) { return null; }
}
function dataAgeHours() {
  try { return (Date.now() - fs.statSync(path.join(DATA_DIR, 'meta.js')).mtimeMs) / 3600e3; } catch (e) { return Infinity; }
}
function refreshStatus() {
  let last = null;
  try { last = JSON.parse(fs.readFileSync(REFRESH_STATE, 'utf8')); } catch (e) {}
  return {
    enabled: AUTO_REFRESH,
    hours: REFRESH_HOURS,
    active: !!refreshProc,
    dataAgeHours: Math.round(dataAgeHours() * 10) / 10,
    version: readDataVersion(),
    last
  };
}
function startDataRefresh(trigger) {
  if (!AUTO_REFRESH || refreshProc) return false;
  try {
    const lockAge = Date.now() - fs.statSync(REFRESH_LOCK).mtimeMs;
    if (lockAge < 3 * 3600e3) return false;
  } catch (e) {}
  try {
    const log = fs.openSync(REFRESH_LOG, 'a');
    fs.writeSync(log, '\n\n[' + new Date().toISOString() + '] refresh started (' + trigger + ')\n');
    const child = spawn(process.execPath, [path.join(ROOT, 'tools', 'scrape.js')], {
      cwd: ROOT,
      env: Object.assign({}, process.env, { KESTREL_CACHE_TTL_HOURS: process.env.KESTREL_REFRESH_CACHE_HOURS || '6' }),
      stdio: ['ignore', log, log],
      windowsHide: true
    });
    refreshProc = child;
    try { fs.writeFileSync(REFRESH_LOCK, String(child.pid)); } catch (e) {}
    const state = { startedAt: new Date().toISOString(), trigger, ok: null, code: null, finishedAt: null, version: null };
    saveJson(REFRESH_STATE, state);
    let settled = false;
    const finish = (code, signal, error) => {
      if (settled) return;
      settled = true;
      refreshProc = null;
      try { fs.closeSync(log); } catch (e) {}
      try { fs.unlinkSync(REFRESH_LOCK); } catch (e) {}
      const v = readDataVersion();
      saveJson(REFRESH_STATE, {
        startedAt: state.startedAt, trigger, ok: !error && code === 0, code,
        signal: signal || null, finishedAt: new Date().toISOString(),
        version: v ? v.version : null, error: error ? String(error.message || error) : null
      });
      try {
        fs.appendFileSync(REFRESH_LOG, '[' + new Date().toISOString() + '] refresh ' + (!error && code === 0 ? 'complete' : 'failed') + '\n');
      } catch (e) {}
    };
    child.on('exit', (code, signal) => finish(code, signal));
    child.on('error', (error) => finish(null, null, error));
    return true;
  } catch (e) {
    refreshProc = null;
    try { fs.unlinkSync(REFRESH_LOCK); } catch (err) {}
    try { fs.appendFileSync(REFRESH_LOG, '[' + new Date().toISOString() + '] could not start refresh: ' + e.message + '\n'); } catch (err) {}
    return false;
  }
}
/* ------------------------------------------------------------------
   Synchronisation layer
   tools/sync.js is the single path that corrects competition data: it
   compares our fixtures with the provider, patches results in place and
   logs every change. The full squad re-scrape stays on the slow schedule.
   ------------------------------------------------------------------ */
const SYNC_DIR = path.join(ROOT, '.kestrel-sync');
const SYNC_STATE = path.join(SYNC_DIR, 'state.json');
const SYNC_REPORT = path.join(SYNC_DIR, 'report.json');
const SYNC_MIN_MS = Math.max(5, Number(process.env.KESTREL_SYNC_MINUTES || 15) || 15) * 60e3;
let syncProc = null;
let syncLastAt = 0;
function runSync(mode, extraArgs, force) {
  if (syncProc) return false;
  if (!force && !AUTO_REFRESH) return false;
  if (!force && mode === 'incremental' && Date.now() - syncLastAt < SYNC_MIN_MS) return false;
  syncLastAt = Date.now();
  try {
    const args = [path.join(ROOT, 'tools', 'sync.js')].concat(mode && mode !== 'incremental' ? ['--' + mode] : []).concat(extraArgs || []);
    const child = spawn(process.execPath, args, {
      cwd: ROOT, stdio: ['ignore', 'ignore', fs.openSync(REFRESH_LOG, 'a')], windowsHide: true
    });
    syncProc = child;
    syncLastAt = Date.now();
    child.on('exit', () => { syncProc = null; });
    child.on('error', () => { syncProc = null; });
    return true;
  } catch (e) {
    syncProc = null;
    return false;
  }
}
function syncStatus() {
  let state = null;
  try { state = JSON.parse(fs.readFileSync(SYNC_STATE, 'utf8')); } catch (e) {}
  let report = null;
  try { report = JSON.parse(fs.readFileSync(SYNC_REPORT, 'utf8')); } catch (e) {}
  const last = report || null;
  const ageMin = last && last.at ? Math.round((Date.now() - Date.parse(last.at)) / 60000) : null;
  const alerts = [];
  if (!last) alerts.push({ level: 'info', code: 'never-ran', message: 'no synchronisation recorded on this instance yet' });
  else {
    if (!last.ok) alerts.push({ level: 'error', code: 'last-run-failed', message: last.error || 'last synchronisation did not complete' });
    (last.alerts || []).forEach(a => alerts.push(a));
    if (ageMin != null && ageMin > 180) alerts.push({ level: 'warn', code: 'stale-sync', message: 'last synchronisation was ' + ageMin + ' min ago' });
  }
  if (state && state.consecutiveFailures >= 3) alerts.push({ level: 'error', code: 'repeated-failure', message: state.consecutiveFailures + ' consecutive failed runs' });
  return {
    enabled: AUTO_REFRESH,
    running: !!syncProc,
    intervalMinutes: Math.round(SYNC_MIN_MS / 60000),
    quota: state && state.quota ? state.quota : null,
    last: last ? {
      at: last.at, mode: last.mode, ok: last.ok, applied: last.applied,
      kinds: last.kinds || last.counts || null, problems: last.problems || 0,
      provider: last.provider || null, elapsedMs: last.elapsedMs || null
    } : null,
    ageMinutes: ageMin,
    alerts
  };
}
function maybeRefresh() {
  runSync('incremental');
  if (!AUTO_REFRESH || refreshProc) return;
  if (dataAgeHours() < REFRESH_HOURS) return;
  /* Safety net: a full squad re-scrape only runs when the host environment
     explicitly allows outbound feeds. It never degrades an existing dataset. */
  if (process.env.KESTREL_SCRAPE_ONLINE === '0') return;
  startDataRefresh('scheduled');
}
setTimeout(maybeRefresh, 20000).unref();
setInterval(maybeRefresh, 300e3).unref();

function parseCookies(req) {
  const out = {};
  String(req.headers.cookie || '').split(';').forEach(part => {
    const i = part.indexOf('=');
    if (i > -1) {
      const key = part.slice(0, i).trim();
      const value = part.slice(i + 1).trim();
      try { out[key] = decodeURIComponent(value); } catch (e) { out[key] = value; }
    }
  });
  return out;
}
function appendCookie(res, cookie) {
 const prev = res.getHeader('Set-Cookie');
 if (!prev) res.setHeader('Set-Cookie', cookie);
 else res.setHeader('Set-Cookie', [].concat(prev, cookie));
}
function setCookie(req, res, name, value, maxAge) {
  const bits = [name + '=' + encodeURIComponent(value), 'Path=/', 'HttpOnly', 'SameSite=Lax', 'Max-Age=' + maxAge];
  if (requestIsSecure(req)) bits.push('Secure');
  appendCookie(res, bits.join('; '));
}
function ensureUser(req, res) {
  const jar = parseCookies(req);
  let user = jar.kestrel_uid ? subs.users[jar.kestrel_uid] : null;
  if (!user) {
    const id = crypto.randomUUID();
    const now = Date.now();
    user = {
      id, createdAt: now, name: '', email: '',
      subscription: { status: 'inactive', plan: 'none', startedAt: now, endsAt: 0 }
    };
    subs.users[id] = user;
    saveJson(SUBS_FILE, subs);
    setCookie(req, res, 'kestrel_uid', id, 31536000);
  }
  return user;
}
function subView(user) {
  const s = user.subscription || {};
  const now = Date.now();
  const end = Number(s.status === 'active' ? (s.renewsAt || s.endsAt || 0) : (s.endsAt || 0));
  const active = s.status === 'active' && end > now;
  const demo = s.plan === 'demo';
  return {
    status: active ? 'active' : 'inactive',
    plan: s.plan || 'none', active, demo, expired: !active,
    daysLeft: Math.max(0, Math.ceil((end - now) / 86400000)),
    startedAt: s.startedAt || null, endsAt: end || null,
    cancelAtPeriodEnd: !!s.cancelAtPeriodEnd
  };
}
function mePayload(user) {
  return {
    ok: true, serverTime: Date.now(), billing: PADDLE_BILLING,
    demoPayments: process.env.DEMO_PAYMENTS === '1',
    paymentLink: String(ops.paymentLink || process.env.KESTREL_PAYMENT_LINK || ''),
    founderConfigured: !!OWNER_CODE,
 emailProvider: RESEND_KEY ? 'resend' : 'unconfigured',
    user: { id: user.id, name: user.name, email: user.email, country: user.country || '', club: user.club || '', division: user.division || '', role: user.role || '', request: user.request || null, demoUsed: !!user.demoUsedAt },
    founderPlan: FOUNDER_PLAN,
    demoDays: DEMO_DAYS,
    demoAvailable: !subView(user).active && !user.demoUsedAt,
 canCreateCompetitions: canCreateCompetitions(user),
 competitions: competitionRows(user),
 subscription: Object.assign(subView(user), { access: accessPayload(user) }), plans: PLAN_LIST
  };
}
function canCreateCompetitions(user) {
 const view = subView(user);
 return view.active && (view.plan === 'founder' || String(view.plan).indexOf('club') === 0 || view.plan === 'demo');
}
function competitionRows(user) {
 return competitions.rows.filter(function (c) { return c.ownerId === user.id; }).sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); }).map(function (c) {
 return { id: c.id, name: c.name, country: c.country || '', season: c.season || '', format: c.format || 'league', teams: Number(c.teams) || 0, notes: c.notes || '', status: c.status || 'draft', createdAt: c.createdAt };
 });
}
function readBody(req) {
 return new Promise((resolve, reject) => {
 const type = String(req.headers['content-type'] || '').toLowerCase();
 if (!/^application\/json(?:\s*;|\s*$)/.test(type)) { req.resume(); reject(new Error('Unsupported content type')); return; }
 let body = '', size = 0, done = false;
 req.on('data', chunk => {
 if (done) return;
 size += chunk.length;
 if (size > MAX_BODY_BYTES) { done = true; req.resume(); reject(new Error('payload too large')); return; }
 body += chunk;
 });
 req.on('end', () => {
 if (done) return;
 try {
 const value = body ? JSON.parse(body) : {};
 if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('JSON object expected');
 resolve(value);
 } catch (e) { reject(e); }
 });
 req.on('error', reject);
 });
}
function readRawBody(req) {
return new Promise((resolve, reject) => {
const chunks = [];
let size = 0;
req.on('data', chunk => {
size += chunk.length;
if (size > 256 * 1024) { reject(new Error('payload too large')); req.destroy(); return; }
chunks.push(chunk);
});
req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
req.on('error', reject);
});
}
function sendJson(res, code, value) {
  send(res, code, JSON.stringify(value), { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
}
/* ---------- private beta, owner console and transactional email ---------- */
function cleanEmail(value) {
  const email = String(value || '').trim().toLowerCase();
  if (!email || email.length > 180) return '';
  return /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(email) ? email : '';
}
function cleanText(value, max) {
  return String(value == null ? '' : value).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max || 180);
}
function esc(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
    return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
  });
}
function isoDay(value) {
  const d = value ? new Date(value) : new Date();
  return isNaN(d.getTime()) ? new Date().toISOString().slice(0, 10) : d.toISOString().slice(0, 10);
}
function countryOf(req) {
  const candidates = [req.headers['cf-ipcountry'], req.headers['x-vercel-ip-country'], req.headers['x-country-code'], req.headers['x-geo-country']];
  for (const value of candidates) {
    const code = String(value || '').trim().toUpperCase();
    if (/^[A-Z]{2}$/.test(code) && code !== 'XX' && code !== 'T1') return code;
  }
  const lang = String(req.headers['accept-language'] || '');
  const region = lang.match(/[a-z]{2}-([A-Z]{2})/);
  if (region) return region[1];
  return '';
}
function countryFromLocale(value) {
  const match = String(value || '').replace('_', '-').match(/(?:^|[-])([A-Za-z]{2})$/);
  const code = match ? match[1].toUpperCase() : '';
  return /^[A-Z]{2}$/.test(code) && code !== 'XX' && code !== 'T1' ? code : '';
}
function cleanCountryCode(value) {
  const code = String(value || '').trim().toUpperCase();
  return /^[A-Z]{2}$/.test(code) && code !== 'XX' && code !== 'T1' ? code : '';
}
function cleanDivision(value) {
  const v = String(value || '').trim();
  return ['professional', 'semiPro', 'academy', 'amateur', 'youth', 'other'].indexOf(v) > -1 ? v : '';
}
function cleanRole(value) {
  const v = String(value || '').trim();
  return ['player', 'coach', 'scout', 'analyst', 'director', 'fan', 'other'].indexOf(v) > -1 ? v : '';
}
function requestIsSecure(req) {
 if (TRUST_PROXY) {
 const proto = String(req.headers['x-forwarded-proto'] || '').split(',').map(function (part) { return part.trim().toLowerCase(); }).filter(Boolean).pop();
 if (proto === 'https') return true;
 }
 return !!(req.socket && req.socket.encrypted);
}
function setPrivateCookie(req, res, name, value, maxAge, sameSite) {
  const bits = [name + '=' + encodeURIComponent(value), 'Path=/', 'HttpOnly', 'SameSite=' + (sameSite || 'Lax'), 'Max-Age=' + maxAge];
  if (requestIsSecure(req)) bits.push('Secure');
  appendCookie(res, bits.join('; '));
}
function visitorId(req, res) {
  const jar = parseCookies(req);
  if (jar.kestrel_vid && /^[A-Za-z0-9-]{12,80}$/.test(jar.kestrel_vid)) return jar.kestrel_vid;
  const id = crypto.randomUUID();
  setPrivateCookie(req, res, 'kestrel_vid', id, 31536000, 'Lax');
  return id;
}
function safeUrl(value) {
  try {
    const url = new URL(String(value || '').trim());
    return url.protocol === 'https:' ? url.href.slice(0, 500) : '';
  } catch (e) { return ''; }
}
function opsSettings() {
  const stored = ops && typeof ops === 'object' ? ops : {};
  const stores = stored.storeUrls && typeof stored.storeUrls === 'object' ? stored.storeUrls : {};
  return {
    adminEmail: cleanEmail(stored.adminEmail || process.env.KESTREL_ADMIN_EMAIL || ''),
    supportEmail: cleanEmail(stored.supportEmail || process.env.KESTREL_SUPPORT_EMAIL || ''),
    fromEmail: cleanText(stored.fromEmail || process.env.KESTREL_FROM_EMAIL || 'Kestrel <beta@kestrel.app>', 220),
    replyTo: cleanEmail(stored.replyTo || stored.adminEmail || process.env.KESTREL_ADMIN_EMAIL || ''),
    storeUrls: { ios: safeUrl(stores.ios || ''), android: safeUrl(stores.android || '') },
    paymentLink: safeUrl(stored.paymentLink || process.env.KESTREL_PAYMENT_LINK || ''),
    betaSeats: Math.max(1, Math.min(5000, Number(stored.betaSeats) || BETA_SEATS))
  };
}
function saveOpsSettings(patch) {
  patch = patch || {};
  if (patch.adminEmail !== undefined) {
    const email = cleanEmail(patch.adminEmail);
    if (patch.adminEmail && !email) throw new Error('Enter a valid notification email');
    ops.adminEmail = email;
  }
  if (patch.supportEmail !== undefined) {
    const email = cleanEmail(patch.supportEmail);
    if (patch.supportEmail && !email) throw new Error('Enter a valid support email');
    ops.supportEmail = email;
  }
  if (patch.fromEmail !== undefined) {
    const from = cleanText(patch.fromEmail, 220);
    if (from && !/^[^<>]+<[^<>@\s]+@[^<>@\s]+\.[^<>@\s]+>$/.test(from) && !cleanEmail(from)) throw new Error('Use a valid sender, for example Kestrel <beta@yourdomain.com>');
    ops.fromEmail = from;
  }
  if (patch.replyTo !== undefined) {
    const reply = cleanEmail(patch.replyTo);
    if (patch.replyTo && !reply) throw new Error('Enter a valid reply-to email');
    ops.replyTo = reply;
  }
  if (patch.storeUrls && typeof patch.storeUrls === 'object') {
    ops.storeUrls = { ios: safeUrl(patch.storeUrls.ios), android: safeUrl(patch.storeUrls.android) };
  }
  if (patch.paymentLink !== undefined) {
    const link = safeUrl(patch.paymentLink);
    if (patch.paymentLink && !link) throw new Error('The payment link must start with https://');
    ops.paymentLink = link;
  }
  if (patch.betaSeats !== undefined) ops.betaSeats = Math.max(1, Math.min(5000, Number(patch.betaSeats) || BETA_SEATS));
  ops.updatedAt = new Date().toISOString();
  saveJson(OPS_FILE, ops);
  return opsSettings();
}
function normalizeWaitlist() {
  const seen = new Set();
  const cleaned = [];
  waitlist.forEach(function (entry, index) {
    if (!entry || typeof entry !== 'object') return;
    const email = cleanEmail(entry.email);
    if (!email || seen.has(email)) return;
    seen.add(email);
    const platform = entry.platform === 'android' ? 'android' : 'ios';
    const at = entry.at || entry.createdAt || new Date().toISOString();
    cleaned.push({
      id: entry.id || crypto.createHash('sha1').update(email + platform).digest('hex').slice(0, 12),
      email: email,
      name: cleanText(entry.name, 80),
      platform: platform,
      country: /^[A-Z]{2}$/.test(String(entry.country || '')) ? entry.country : '',
      source: cleanText(entry.source || 'website', 60),
      status: ['new', 'invited', 'joined'].indexOf(entry.status) > -1 ? entry.status : 'new',
      at: at,
      createdAt: at,
      invitedAt: entry.invitedAt || null,
      joinedAt: entry.joinedAt || null,
      emailStatus: entry.emailStatus || 'pending'
    });
  });
  return cleaned.sort(function (a, b) { return new Date(a.at) - new Date(b.at); });
}
waitlist = normalizeWaitlist();
function waitlistPosition(email, platform) {
  const list = waitlist.filter(function (w) { return w.platform === platform; });
  const at = list.findIndex(function (w) { return w.email === email; });
  return at > -1 ? at + 1 : list.length;
}
function waitlistCount(platform) {
  return waitlist.filter(function (w) { return w.platform === platform; }).length;
}
function publicSettings() {
  const s = opsSettings();
  return {
    seats: s.betaSeats,
    ios: { used: waitlistCount('ios'), left: Math.max(0, s.betaSeats - waitlistCount('ios')) },
    android: { used: waitlistCount('android'), left: Math.max(0, s.betaSeats - waitlistCount('android')) },
    storeUrls: s.storeUrls,
    supportEmail: s.supportEmail,
    paymentLink: s.paymentLink,
    billing: PADDLE_BILLING,
 paddle: { env: PADDLE_ENV, test: PADDLE_TEST, prices: Object.keys(PADDLE_PRICE_ENV).filter(function (k) { return !!paddlePriceId(k); }) },
 stripeReady: !!process.env.STRIPE_SECRET_KEY
  };
}
function emailShell(title, body, ctaLabel, ctaUrl) {
  const button = ctaLabel && ctaUrl ? '<a href="' + esc(ctaUrl) + '" style="display:inline-block;margin:24px 0 6px;padding:13px 20px;border-radius:8px;background:#c9f73c;color:#0a0c05;font:700 13px/1.2 Arial,sans-serif;text-decoration:none">' + esc(ctaLabel) + '</a>' : '';
  return '<!doctype html><html><body style="margin:0;background:#f3f2ec;color:#10140f;font-family:Arial,sans-serif">' +
    '<div style="max-width:580px;margin:0 auto;padding:38px 20px">' +
    '<div style="font:800 18px/1 Arial,sans-serif;letter-spacing:-.4px;margin-bottom:28px">KESTREL<span style="color:#5f6760;font-weight:400;font-size:11px;letter-spacing:.12em;margin-left:8px;text-transform:uppercase">Football Intelligence</span></div>' +
    '<div style="background:#ffffff;border:1px solid #e2e1d9;border-radius:14px;padding:28px">' +
    '<h1 style="margin:0 0 12px;font:700 27px/1.15 Arial,sans-serif;letter-spacing:-1px">' + esc(title) + '</h1>' +
    '<div style="font:400 14px/1.7 Arial,sans-serif;color:#4d554e">' + body + '</div>' + button +
    '<p style="margin:24px 0 0;border-top:1px solid #eceae2;padding-top:16px;font:400 11px/1.6 Arial,sans-serif;color:#7b827c">You are receiving this because you joined the Kestrel private beta. Reply to this message if you need anything.</p>' +
    '</div><div style="margin-top:16px;font:400 10px/1.5 Arial,sans-serif;color:#8b918b">Kestrel · Football Intelligence · <a href="https://kestrel-football-intelligence.onrender.com" style="color:#7b827c">kestrel-football-intelligence.onrender.com</a></div></div></body></html>';
}
function queueEmail(message) {
  const item = {
    id: crypto.randomUUID(),
    to: cleanEmail(message.to),
    subject: cleanText(message.subject, 180),
    html: String(message.html || ''),
    text: String(message.text || '').slice(0, 12000),
    kind: cleanText(message.kind || 'transactional', 40),
    ref: cleanText(message.ref || '', 80),
    at: new Date().toISOString(),
    status: 'queued',
    error: ''
  };
  if (!item.to) return Promise.resolve({ ok: false, error: 'Invalid recipient' });
  outbox.push(item);
  if (outbox.length > 500) outbox = outbox.slice(-500);
  saveJson(OUTBOX_FILE, outbox);
  if (!RESEND_KEY) {
    item.error = 'Email provider not connected';
    saveJson(OUTBOX_FILE, outbox);
    return Promise.resolve({ ok: false, queued: true, item: item, error: item.error });
  }
  const settings = opsSettings();
  const payload = { from: settings.fromEmail, to: [item.to], subject: item.subject, html: item.html, text: item.text };
  if (settings.replyTo) payload.reply_to = settings.replyTo;
  return fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { 'Authorization': 'Bearer ' + RESEND_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(9000)
  }).then(function (response) {
    return response.json().catch(function () { return {}; }).then(function (data) {
      if (!response.ok) throw new Error((data && data.message) || ('Resend HTTP ' + response.status));
      item.status = 'sent';
      item.providerId = data && data.id || '';
      item.sentAt = new Date().toISOString();
      saveJson(OUTBOX_FILE, outbox);
      return { ok: true, item: item };
    });
  }).catch(function (error) {
    item.status = 'failed';
    item.error = String(error && error.message || error).slice(0, 240);
    saveJson(OUTBOX_FILE, outbox);
    return { ok: false, item: item, error: item.error };
  });
}
function ownerEmail(subject, title, body, kind) {
  const settings = opsSettings();
  if (!settings.adminEmail) return Promise.resolve({ ok: false, queued: false, error: 'Notification email not set' });
  return queueEmail({ to: settings.adminEmail, subject: subject, html: emailShell(title, body), text: title + '\n\n' + body.replace(/<[^>]+>/g, ' '), kind: kind || 'owner' });
}
function sendBetaWelcome(entry) {
  const settings = opsSettings();
  const platform = entry.platform === 'android' ? 'Android' : 'iOS';
  const position = waitlistPosition(entry.email, entry.platform);
  const body = '<p>Hello' + (entry.name ? ' ' + esc(entry.name) : '') + ',</p>' +
    '<p>Your place is confirmed. You are <strong>#' + position + '</strong> on the ' + platform + ' private-beta list.</p>' +
    '<p>We are opening ' + settings.betaSeats + ' seats per platform. When your build is ready, we will send the direct TestFlight or Google Play internal-test link to this address.</p>' +
    '<p style="padding:12px 0;border-top:1px solid #eceae2;border-bottom:1px solid #eceae2"><strong>What happens next</strong><br>1. We review the list in order.<br>2. You receive a direct install link.<br>3. Your Kestrel account unlocks after activation.</p>' +
    '<p>No noise. Just the build and the occasional product note.</p>';
  return queueEmail({
    to: entry.email,
    subject: 'You are on the Kestrel private beta',
    html: emailShell('Your seat is reserved.', body, 'See the mobile build', PUBLIC_BASE ? PUBLIC_BASE + '/#/apps' : ''),
    text: 'You are #' + position + ' on the ' + platform + ' Kestrel private beta list. We will send your direct install link soon.',
    kind: 'beta-welcome',
    ref: entry.id
  });
}
function sendBetaOwnerNotice(entry) {
  const platform = entry.platform === 'android' ? 'Android' : 'iOS';
  const body = '<p><strong>' + esc(entry.email) + '</strong> joined the ' + platform + ' beta list.</p>' +
    '<p>Name: ' + esc(entry.name || '—') + '<br>Country: ' + esc(entry.country || 'Unknown') + '<br>Source: ' + esc(entry.source) + '<br>Position: #' + waitlistPosition(entry.email, entry.platform) + '</p>' +
    '<p>Open the owner console to review the list, invite testers and send store links.</p>';
  return ownerEmail('New Kestrel beta request — ' + entry.email, 'A new beta request.', body, 'beta-owner');
}
function findUserByEmail(email) {
  const matches = Object.values(subs.users || {}).filter(function (u) { return cleanEmail(u.email) === email; });
  if (!matches.length) return null;
  return matches.filter(function (u) { return subView(u).active; })[0] || matches.sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); })[0];
}
function createUserForEmail(email, name) {
  const user = {
    id: crypto.randomUUID(),
    createdAt: Date.now(),
    name: cleanText(name, 80),
    email: cleanEmail(email),
    subscription: { status: 'inactive', plan: 'none', startedAt: Date.now(), endsAt: 0 }
  };
  subs.users[user.id] = user;
  saveJson(SUBS_FILE, subs);
  return user;
}
function pruneAuthTokens() {
  const cutoff = Date.now() - 86400000;
  authTokens = authTokens.filter(function (t) { return t.expiresAt > cutoff; });
}
function issueMagicToken(email) {
  pruneAuthTokens();
  const raw = crypto.randomBytes(32).toString('hex');
  const token = { hash: crypto.createHash('sha256').update(raw).digest('hex'), email: email, expiresAt: Date.now() + 30 * 60000, used: false, createdAt: new Date().toISOString() };
  authTokens.push(token);
  saveJson(AUTH_FILE, authTokens);
  return raw;
}
function baseUrl(req) {
 if (PUBLIC_BASE) return PUBLIC_BASE;
 return (requestIsSecure(req) ? 'https' : 'http') + '://localhost:' + PORT;
}
function magicLink(raw, req) {
  return baseUrl(req) + '/auth?token=' + encodeURIComponent(raw);
}
function sendMagicLink(user, req) {
  const raw = issueMagicToken(cleanEmail(user.email));
  const url = magicLink(raw, req);
  return queueEmail({
    to: user.email,
    subject: 'Your Kestrel sign-in link',
    html: emailShell('Sign in to Kestrel.', '<p>Use the button below to open your account. This link is valid for 30 minutes and can only be used once.</p><p>If you did not request it, you can ignore this email.</p>', 'Open my account', url),
    text: 'Sign in to Kestrel: ' + url + ' (valid 30 minutes)',
    kind: 'magic-link',
    ref: user.id
  });
}
function sendMemberWelcome(user, plan, rawLink, req) {
  const p = PLANS[plan] || PLANS['pro-monthly'];
  const link = rawLink || (user.email ? magicLink(issueMagicToken(user.email), req) : '');
  return queueEmail({
    to: user.email,
    subject: 'Kestrel access is active',
    html: emailShell('The workbench is open.', '<p>Your <strong>' + esc(p.label) + '</strong> access is active.</p><p>Player database, live centre, Intelligence Lab, AI Scout, shortlists and reports are now available on your account.</p><p>Keep this email: the button below signs you in on any device.</p>', 'Open my account', link),
    text: 'Your Kestrel ' + p.label + ' access is active. Sign in: ' + link,
    kind: 'member-welcome',
    ref: user.id
  });
}
function subIsActive(user) { return !!(user && subView(user).active); }
let analyticsLastWrite = 0;
function recordVisit(req, res, options) {
  try {
    options = options || {};
    const pathName = String(options.path || '').split('?')[0].slice(0, 120);
    if (!pathName || pathName === '/api/health' || pathName === '/api/data-version' || pathName.indexOf('/api/admin') === 0) return;
    const day = isoDay();
    if (!analytics.days[day]) analytics.days[day] = { views: 0, visitors: {}, users: {}, countries: {}, paths: {}, signups: 0 };
    const bucket = analytics.days[day];
    bucket.views += 1;
    bucket.paths[pathName] = (bucket.paths[pathName] || 0) + 1;
    const country = countryOf(req);
    if (country) {
      bucket.countries[country] = (bucket.countries[country] || 0) + 1;
      if (!analytics.countries) analytics.countries = {};
      analytics.countries[country] = (analytics.countries[country] || 0) + 1;
    }
    const vid = visitorId(req, res);
    if (vid) bucket.visitors[vid] = 1;
    if (options.user && options.user.id) bucket.users[options.user.id] = 1;
    const keys = Object.keys(analytics.days).sort();
    while (keys.length > 180) { delete analytics.days[keys.shift()]; }
    analytics.updatedAt = Date.now();
    const now = Date.now();
    if (now - analyticsLastWrite > 700 || options.force) { analyticsLastWrite = now; saveJson(ANALYTICS_FILE, analytics); }
  } catch (e) {}
}
function touchUser(user, req) {
  if (!user) return;
  const country = countryOf(req);
  if (country && !user.country) user.country = country;
  user.lastSeen = Date.now();
  if (!user.firstSeen) user.firstSeen = user.createdAt || user.lastSeen;
  saveJson(SUBS_FILE, subs);
}
/* ---------- owner-only operations console ---------- */
const adminAttempts = new Map();
const waitAttempts = new Map();
const magicAttempts = new Map();
const founderAttempts = new Map();
const apiAttempts = new Map();
const writeAttempts = new Map();
const checkoutAttempts = new Map();
const confirmAttempts = new Map();
const accountAttempts = new Map();
const competitionAttempts = new Map();
const authAttempts = new Map();
const demoAttempts = new Map();
function rateLimit(map, key, max, windowMs) {
  const now = Date.now();
  const previous = (map.get(key) || []).filter(function (t) { return now - t < windowMs; });
  if (previous.length >= max) { map.set(key, previous); return true; }
  previous.push(now);
  map.set(key, previous);
  if (map.size > 600) {
    for (const entry of map) { if (!entry[1].some(function (t) { return now - t < windowMs; })) map.delete(entry[0]); }
  }
  if (map.size > 4000) {
    for (const key of map.keys()) { if (map.size <= 3000) break; map.delete(key); }
  }
  return false;
}
function requestIp(req) {
 if (TRUST_PROXY) {
 const forwarded = String(req.headers['x-forwarded-for'] || '').split(',').map(function (part) { return part.trim(); }).filter(Boolean).pop();
 if (forwarded && /^[0-9a-fA-F:.]{3,64}$/.test(forwarded)) return forwarded.replace(/^::ffff:/, '');
 }
 return String((req.socket && req.socket.remoteAddress) || 'local').replace(/^::ffff:/, '');
}
function adminSignature(expires) {
  return crypto.createHmac('sha256', OPS_PASSWORD).update('kestrel-ops:' + expires).digest('base64url');
}
function issueAdminSession(req, res) {
  const expires = Date.now() + 12 * 3600000;
  const token = String(expires) + '.' + adminSignature(expires);
  setPrivateCookie(req, res, adminCookieName(req), token, 43200, 'Strict');
  return expires;
}
function isAdmin(req) {
 if (!OPS_ENABLED) return false;
  const token = parseCookies(req)[adminCookieName(req)] || '';
  const point = token.indexOf('.');
  if (point < 1) return false;
  const expires = Number(token.slice(0, point));
  const signature = token.slice(point + 1);
  if (!expires || expires < Date.now()) return false;
  const expected = adminSignature(expires);
  if (signature.length !== expected.length) return false;
 return secureEqual(signature, expected);
}
function requireAdmin(req, res) {
  if (isAdmin(req)) return true;
  sendJson(res, 401, { ok: false, error: 'Owner sign-in required' });
  return false;
}
function planMonthly(planId) {
  if (planId === 'founder') return 0;
  const plan = PLANS[planId];
  if (!plan) return 0;
  return plan.interval === 'year' ? Math.round(plan.amount / 12) : plan.amount;
}
function aggregateCountries() {
  const totals = {};
  Object.keys(analytics.days || {}).forEach(function (day) {
    const countries = analytics.days[day].countries || {};
    Object.keys(countries).forEach(function (code) { totals[code] = (totals[code] || 0) + countries[code]; });
  });
  Object.keys(analytics.countries || {}).forEach(function (code) { totals[code] = Math.max(totals[code] || 0, analytics.countries[code]); });
  return Object.keys(totals).map(function (code) { return { code: code, count: totals[code] }; }).sort(function (a, b) { return b.count - a.count; }).slice(0, 16);
}
function dailySeries(days) {
  const series = [];
  const now = new Date();
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - offset));
    const key = date.toISOString().slice(0, 10);
    const bucket = analytics.days[key] || {};
    series.push({
      date: key,
      signups: waitlist.filter(function (w) { return isoDay(w.at) === key; }).length,
      visits: Number(bucket.views) || 0,
      visitors: Object.keys(bucket.visitors || {}).length,
      users: Object.keys(bucket.users || {}).length
    });
  }
  return series;
}
function adminSummary() {
  const now = Date.now();
  const settings = opsSettings();
  const users = Object.values(subs.users || {});
  const active = users.filter(function (u) { return subView(u).active; });
  const today = isoDay();
  const week = Date.now() - 7 * 86400000;
  const waitlistByCountry = {};
  waitlist.forEach(function (w) { if (w.country) waitlistByCountry[w.country] = (waitlistByCountry[w.country] || 0) + 1; });
  const memberCountries = {};
  active.forEach(function (u) { if (u.country) memberCountries[u.country] = (memberCountries[u.country] || 0) + 1; });
  const countries = aggregateCountries().map(function (row) {
    return { code: row.code, count: row.count, signups: waitlistByCountry[row.code] || 0, members: memberCountries[row.code] || 0 };
  });
  Object.keys(waitlistByCountry).forEach(function (code) {
    if (!countries.some(function (c) { return c.code === code; })) countries.push({ code: code, count: 0, signups: waitlistByCountry[code], members: memberCountries[code] || 0 });
  });
  countries.sort(function (a, b) { return (b.count + b.signups) - (a.count + a.signups); });
  const series = dailySeries(14);
  const todayBucket = analytics.days[today] || {};
  const todayUsers = Object.keys(todayBucket.users || {}).length;
  const last7Visitors = {};
  Object.keys(analytics.days || {}).forEach(function (day) {
    if (new Date(day + 'T00:00:00Z').getTime() >= week) Object.keys(analytics.days[day].visitors || {}).forEach(function (id) { last7Visitors[id] = 1; });
  });
  const paths = {};
  Object.keys(analytics.days || {}).forEach(function (day) {
    Object.keys(analytics.days[day].paths || {}).forEach(function (path) { paths[path] = (paths[path] || 0) + analytics.days[day].paths[path]; });
  });
  const ledger = users.filter(function (u) {
    const view = subView(u);
    return !!(u.email || u.name || u.demoUsedAt || view.active);
  });
  const members = ledger.map(function (u) {
    const view = subView(u);
    const status = view.active ? (view.plan === 'demo' ? 'demo-active' : 'active') : (u.demoUsedAt ? 'demo-ended' : 'free');
    return { id: u.id, name: u.name || '', email: u.email || '', country: u.country || '', club: u.club || '', division: u.division || '', role: u.role || '', plan: view.plan, active: view.active, status: status, renewsAt: view.endsAt, startedAt: view.startedAt, cancelAtPeriodEnd: view.cancelAtPeriodEnd, createdAt: u.createdAt || 0, lastSeen: u.lastSeen || u.createdAt || 0, emailMissing: !cleanEmail(u.email) };
  }).sort(function (a, b) {
    if (a.active !== b.active) return a.active ? -1 : 1;
    return (b.lastSeen || b.createdAt || 0) - (a.lastSeen || a.createdAt || 0);
  });
  const missingEmail = members.filter(function (m) { return m.emailMissing; }).length;
  const demoActive = members.filter(function (m) { return m.status === 'demo-active'; }).length;
  const demoEnded = members.filter(function (m) { return m.status === 'demo-ended'; }).length;
  const outboxSummary = { queued: 0, sent: 0, failed: 0 };
  outbox.forEach(function (mail) { if (outboxSummary[mail.status] !== undefined) outboxSummary[mail.status] += 1; });
  const requests = Array.isArray(ops.requests) ? ops.requests.slice(-30).reverse() : [];
  return {
    ok: true,
    generatedAt: new Date().toISOString(),
    beta: {
      total: waitlist.length,
      ios: waitlistCount('ios'),
      android: waitlistCount('android'),
      seats: settings.betaSeats,
      new: waitlist.filter(function (w) { return w.status === 'new'; }).length,
      invited: waitlist.filter(function (w) { return w.status === 'invited'; }).length,
      joined: waitlist.filter(function (w) { return w.status === 'joined'; }).length,
      today: waitlist.filter(function (w) { return isoDay(w.at) === today; }).length,
      week: waitlist.filter(function (w) { return new Date(w.at).getTime() >= week; }).length,
      recent: waitlist.slice().sort(function (a, b) { return new Date(b.at) - new Date(a.at); }).slice(0, 40)
    },
    members: {
      total: members.length,
      active: active.length,
      activeToday: todayUsers,
      visitors7: Object.keys(last7Visitors).length,
      demoActive: demoActive,
      demoEnded: demoEnded,
      missingEmail: missingEmail,
      mrr: active.reduce(function (sum, u) { return sum + planMonthly(subView(u).plan); }, 0),
      list: members.slice(0, 250)
    },
    traffic: { visitsToday: Number(todayBucket.views) || 0, series: series, countries: countries.slice(0, 16), paths: Object.keys(paths).map(function (path) { return { path: path, count: paths[path] }; }).sort(function (a, b) { return b.count - a.count; }).slice(0, 8) },
    email: {
      configured: !!RESEND_KEY,
      owner: settings.adminEmail,
      from: settings.fromEmail,
      replyTo: settings.replyTo,
      outbox: outboxSummary,
      recent: outbox.slice(-20).reverse().map(function (mail) { return { id: mail.id, to: mail.to, subject: mail.subject, kind: mail.kind, status: mail.status, at: mail.at, error: mail.error }; })
    },
    integrations: { billing: PADDLE_BILLING, paddle: PADDLE_READY, paddleEnv: PADDLE_ENV, paddlePrices: Object.keys(PADDLE_PRICE_ENV).filter(function (k) { return !!paddlePriceId(k); }), stripe: !!process.env.STRIPE_SECRET_KEY, paymentLink: settings.paymentLink, demoPayments: process.env.DEMO_PAYMENTS === '1' },
    storage: { durable: !!db, driver: db ? 'postgres' : 'json', expiresAt: process.env.KESTREL_DB_EXPIRES_AT || null },
    settings: { betaSeats: settings.betaSeats, storeUrls: settings.storeUrls, adminEmail: settings.adminEmail, supportEmail: settings.supportEmail, fromEmail: settings.fromEmail, replyTo: settings.replyTo, paymentLink: settings.paymentLink },
    requests: requests.map(function (r) { return { id: r.id, name: r.name, email: r.email, plan: r.plan, country: r.country, at: r.at, status: r.status || 'new', note: r.note || '' }; })
  };
}
function openTestAccess(user, planId) {
  const plan = PLANS[planId] || PLANS['pro-monthly'];
  const now = Date.now();
  user.subscription = {
    status: 'active', plan: plan.id, startedAt: now,
    renewsAt: now + 3650 * 86400000, grantedBy: 'self-test'
  };
  user.request = { plan: plan.id, status: 'activated', at: new Date().toISOString() };
  user.requestedPlan = plan.id;
  return user;
}
function ownerCodeMatches(value) {
 if (!OWNER_CODE) return false;
 return secureEqual(String(value || '').trim(), OWNER_CODE);
}
function grantFounder(user, body) {
 if (!OWNER_CODE) throw new Error('Founder access is not configured');
 if (!ownerCodeMatches(body.code)) throw new Error('Incorrect founder code');
 const view = subView(user);
 if (view.active && view.plan !== 'founder') throw new Error('This browser already has an active paid membership. Open the founder account in a fresh browser.');
 const email = cleanEmail(body.email) || cleanEmail(user.email) || OWNER_EMAIL;
 if (email) {
 const existing = findUserByEmail(email);
 if (existing && existing.id !== user.id) throw new Error('This email is already linked to another Kestrel account');
 user.email = email;
 }
 const name = cleanText(body.name, 80);
 if (name) user.name = name;
 if (!user.name && email === OWNER_EMAIL) user.name = 'Founder';
 const now = Date.now();
 user.subscription = { status: 'active', plan: 'founder', startedAt: now, renewsAt: now + FOUNDER_PLAN.days * 86400000, lifetime: true, grantedBy: 'founder', cancelAtPeriodEnd: false };
 user.request = { plan: 'founder', status: 'activated', at: new Date().toISOString() };
 user.requestedPlan = 'founder';
 return user;
}
function accessRequest(body, req, res) {
  const email = cleanEmail(body.email);
  if (!email) throw new Error('Enter a valid email');
  const plan = PLANS[body.plan] ? body.plan : 'pro-monthly';
  const name = cleanText(body.name, 80);
  const jar = parseCookies(req);
  let user = jar.kestrel_uid ? subs.users[jar.kestrel_uid] : null;
  if (user && user.email && cleanEmail(user.email) !== email) {
    if (subView(user).active) throw new Error('This browser is already signed in to an active account. Sign out first to use another email.');
    user = null;
  }
  if (!user || !user.email) {
    const existing = findUserByEmail(email);
    if (existing) {
      sendMagicLink(existing, req).catch(function () {});
      return { existing: true, email: email };
    }
    if (!user) user = createUserForEmail(email, name);
  }
  if (!user.email) user.email = email;
  if (name && !user.name) user.name = name;
  if (!user.country) user.country = countryOf(req);
  const testAccess = !process.env.STRIPE_SECRET_KEY && !PADDLE_READY;
  if (testAccess) openTestAccess(user, plan);
  else { user.request = { plan: plan, status: 'pending', at: new Date().toISOString() }; user.requestedPlan = plan; }
  saveJson(SUBS_FILE, subs);
  setPrivateCookie(req, res, 'kestrel_uid', user.id, 31536000, 'Lax');
  if (!Array.isArray(ops.requests)) ops.requests = [];
  const existing = ops.requests.filter(function (r) { return r.email === email && r.status !== 'closed'; })[0];
  if (existing) { existing.plan = plan; existing.name = name || existing.name; existing.at = new Date().toISOString(); existing.status = testAccess ? 'activated' : 'new'; }
  else ops.requests.push({ id: crypto.randomUUID(), name: name, email: email, plan: plan, country: countryOf(req), at: new Date().toISOString(), status: testAccess ? 'activated' : 'new' });
  saveJson(OPS_FILE, ops);
  const planLabel = PLANS[plan].label;
  const ownerBody = '<p><strong>' + esc(email) + '</strong> opened <strong>' + esc(planLabel) + '</strong>.</p><p>Name: ' + esc(name || '—') + '<br>Country: ' + esc(countryOf(req) || 'Unknown') + '</p><p>' + (testAccess ? 'The workbench opened automatically during the free test phase. This is a tracking record only.' : 'The account is waiting for checkout.') + '</p>';
  ownerEmail((testAccess ? 'New test account — ' : 'Plan request — ') + email, testAccess ? 'A new test account opened.' : 'A member account is waiting for activation.', ownerBody, 'payment-request');
  return { ok: true, email: email, plan: plan, user: user, me: mePayload(user) };
}
function grantAccess(email, planId, name, req) {
  const clean = cleanEmail(email);
  const plan = PLANS[planId] || PLANS['pro-monthly'];
  if (!clean) throw new Error('Enter a valid member email');
  let user = findUserByEmail(clean);
  if (!user) user = createUserForEmail(clean, name);
  const now = Date.now();
  user.name = cleanText(name || user.name, 80);
  user.email = clean;
  user.subscription = { status: 'active', plan: plan.id, startedAt: now, renewsAt: now + plan.days * 86400000, grantedBy: 'owner' };
  saveJson(SUBS_FILE, subs);
  if (Array.isArray(ops.requests)) {
    ops.requests.forEach(function (r) { if (r.email === clean) r.status = 'activated'; });
    saveJson(OPS_FILE, ops);
  }
  const welcome = sendMemberWelcome(user, plan.id, '', req);
  return { user: user, welcome: welcome };
}
function waitlistInvite(entry, customUrl, req) {
  const settings = opsSettings();
  const platform = entry.platform === 'android' ? 'android' : 'ios';
  const label = platform === 'android' ? 'Google Play' : 'TestFlight';
  const url = safeUrl(customUrl) || settings.storeUrls[platform] || (baseUrl(req) + '/#/apps');
  const direct = !!(safeUrl(customUrl) || settings.storeUrls[platform]);
  const body = '<p>Hello' + (entry.name ? ' ' + esc(entry.name) : '') + ',</p>' +
    '<p>Your Kestrel private-beta seat is ready. Use the button below to install the ' + label + ' build.</p>' +
    '<p>' + (direct ? 'This is your direct install link.' : 'The direct store link will follow in a second message; the button opens the mobile page in the meantime.') + '</p>' +
    '<p>After installing, sign in with <strong>' + esc(entry.email) + '</strong> to open your workspace.</p>';
  const result = queueEmail({
    to: entry.email,
    subject: 'Your Kestrel beta access — ' + (platform === 'android' ? 'Android' : 'iOS'),
    html: emailShell('Your build is ready.', body, direct ? 'Install Kestrel' : 'Open the mobile page', url),
    text: 'Your Kestrel beta seat is ready. Install: ' + url,
    kind: 'beta-invite',
    ref: entry.id
  });
  entry.status = 'invited';
  entry.invitedAt = new Date().toISOString();
  entry.emailStatus = result && result.ok ? 'sent' : 'queued';
  saveJson(WAIT_FILE, waitlist);
  return result;
}

/* ---------- live matches: FotMob public match feed ---------- */
const liveCache = new Map();
const livePending = new Map();
function localDate() {
  const d = new Date();
  return String(d.getFullYear()) + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0');
}
function cleanMinute(st) {
  if (!st) return '';
  if (st.finished) return (st.reason && st.reason.short) || 'FT';
  if (st.liveTime && st.liveTime.shortKey === 'halftime_short') return 'HT';
  const raw = String((st.liveTime && st.liveTime.short) || '').replace(/[^0-9+]/g, '');
  return raw ? raw + "'" : 'LIVE';
}
function teamLogo(id) {
  return id ? 'https://images.fotmob.com/image_resources/logo/teamlogo/' + id + '.png' : '';
}
function parseLive(j) {
  const leagues = [];
  const matches = [];
  for (const l of (j.leagues || [])) {
    const bucket = [];
    for (const m of (l.matches || [])) {
      const st = m.status || {};
      if (st.cancelled || st.awarded) continue;
      const state = st.finished ? 'ft' : (st.started ? 'live' : 'sched');
      const item = {
        id: m.id, l: l.primaryId || l.id, ln: l.name, cc: l.ccode || '',
        h: { id: Number(m.home && m.home.id) || 0, name: (m.home && m.home.name) || 'Home', score: m.home && m.home.score != null ? m.home.score : null, logo: teamLogo(m.home && m.home.id) },
        a: { id: Number(m.away && m.away.id) || 0, name: (m.away && m.away.name) || 'Away', score: m.away && m.away.score != null ? m.away.score : null, logo: teamLogo(m.away && m.away.id) },
        state, minute: state === 'sched' ? '' : cleanMinute(st),
        started: !!st.started, finished: !!st.finished,
        scoreStr: st.scoreStr || '',
        ts: st.utcTime || (m.timeTS ? new Date(m.timeTS).toISOString() : null),
        time: m.time || '',
        statusId: m.statusId
      };
      bucket.push(item);
      matches.push(item);
    }
    if (bucket.length) leagues.push({
      id: l.primaryId || l.id, name: l.name, cc: l.ccode || '',
      logo: 'https://images.fotmob.com/image_resources/logo/leaguelogo/' + (l.primaryId || l.id) + '.png',
      matches: bucket
    });
  }
  matches.sort((a, b) => (a.state === 'live' ? -1 : b.state === 'live' ? 1 : String(a.ts).localeCompare(String(b.ts))));
  return {
    ok: true, source: 'FotMob', date: null, updatedAt: new Date().toISOString(),
    counts: {
      matches: matches.length,
      live: matches.filter(m => m.state === 'live').length,
      finished: matches.filter(m => m.state === 'ft').length,
      scheduled: matches.filter(m => m.state === 'sched').length
    },
    leagues, matches
  };
}
/* ---------- local dataset index: map public feeds back to our fixtures ---------- */
let localIdx = { at: 0, teams: null, fixtures: null, leagues: null };
function feedNorm(value) {
  return String(value || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
}
function feedCanon(value) {
  return feedNorm(value)
    .replace(/\bmunich\b/g, 'munchen').replace(/\binter milan\b/g, 'inter')
    .replace(/\bac milan\b/g, 'milan').replace(/\bpsg\b/g, 'paris saint germain')
    .replace(/\bman city\b/g, 'manchester city').replace(/\bman utd\b/g, 'manchester united');
}
function loadLocalIndex() {
  try {
    const file = path.join(DATA_DIR, 'meta.js');
    const st = fs.statSync(file);
    if (localIdx.fixtures && localIdx.at === st.mtimeMs) return localIdx;
    const txt = fs.readFileSync(file, 'utf8');
    const db = JSON.parse(txt.slice(txt.indexOf('=') + 1).replace(/;\s*$/, ''));
    const teams = new Map();
    for (const t of (db.teams || [])) if (t && t.id) teams.set(feedCanon(t.name), t.id);
    const leagues = new Map();
    for (const l of (db.leagues || [])) if (l && l.id) leagues.set(l.id, l);
    const fixtures = new Map();
    for (const f of (db.fixtures || [])) {
      if (!f || !f.h || !f.a) continue;
      const key = f.l + '|' + Math.min(f.h, f.a) + '-' + Math.max(f.h, f.a);
      if (!fixtures.has(key)) fixtures.set(key, []);
      fixtures.get(key).push(f);
    }
    localIdx = { at: st.mtimeMs, teams, fixtures, leagues, db };
  } catch (e) { localIdx = { at: 0, teams: new Map(), fixtures: new Map(), leagues: new Map() }; }
  return localIdx;
}
function resolveFeedTeam(name, idx) {
  const direct = idx.teams.get(feedCanon(name));
  if (direct) return direct;
  let best = 0, bestId = 0, second = 0;
  let sim = null;
  try { sim = require(path.join(ROOT, 'tools', 'fallback-espn')).similarity; } catch (e) {}
  if (!sim) return 0;
  for (const [key, id] of idx.teams) {
    const score = sim(name, key);
    if (score > best) { second = best; best = score; bestId = id; }
    else if (score > second) second = score;
  }
  return best >= 0.95 && best > second ? bestId : 0;
}
function localFixtureFor(idx, leagueId, homeId, awayId, day) {
  if (!leagueId || !homeId || !awayId) return null;
  const key = leagueId + '|' + Math.min(homeId, awayId) + '-' + Math.max(homeId, awayId);
  const list = idx.fixtures.get(key);
  if (!list || !list.length) return null;
  const want = Date.parse(day + 'T12:00:00Z');
  let best = null, bestDiff = Infinity;
  for (const f of list) {
    const diff = Math.abs(Date.parse(String(f.d || '').slice(0, 10) + 'T12:00:00Z') - want);
    if (diff < bestDiff) { bestDiff = diff; best = f; }
  }
  if (!best || bestDiff > 3 * 86400000) return null;
  return { fixture: best, flip: best.h !== homeId };
}

/* ---------- ESPN scoreboard fallback (the public JSON feed some hosts refuse) ---------- */
const ESPN_BASE = 'https://site.api.espn.com/apis/site/v2/sports/soccer/';
let espnLivePending = null;
function espnState(status) {
  const state = status && status.type && status.type.state;
  if (state === 'in') return 'live';
  if (state === 'post') return 'ft';
  return 'sched';
}
function espnClock(status) {
  if (!status) return '';
  if (status.type && status.type.state === 'post') return 'FT';
  if (status.type && status.type.state === 'in') {
    if (status.type.name === 'STATUS_HALFTIME' || String(status.displayClock || '') === 'HT') return 'HT';
    return String(status.displayClock || 'LIVE');
  }
  return '';
}
async function fetchEspnScoreboard(slug, day) {
  const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctl ? setTimeout(function () { ctl.abort(); }, 9000) : null;
  try {
    const r = await fetch(ESPN_BASE + slug + '/scoreboard?dates=' + day, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36', 'Accept': 'application/json' },
      signal: ctl ? ctl.signal : undefined
    });
    if (!r.ok) return null;
    return await r.json();
  } catch (e) { return null; }
  finally { if (timer) clearTimeout(timer); }
}
async function getEspnLive(date) {
  if (espnLivePending) return espnLivePending;
  espnLivePending = (async function () {
    let slugs = {};
    try { slugs = Object.assign({}, require(path.join(ROOT, 'tools', 'fallback-espn')).SLUGS); } catch (e) {}
    slugs[42] = 'uefa.champions';
    const idx = loadLocalIndex();
    const keys = Object.keys(slugs);
    const out = [];
    for (let i = 0; i < keys.length; i += 8) {
      const batch = keys.slice(i, i + 8);
      const replies = await Promise.all(batch.map(function (id) { return fetchEspnScoreboard(slugs[id], date); }));
      replies.forEach(function (j, n) {
        if (j) out.push({ leagueId: Number(batch[n]), slug: slugs[batch[n]], json: j });
      });
    }
    const leagues = new Map(), matches = [];
    for (const pack of out) {
      const lg = idx.leagues.get(pack.leagueId);
      if (!lg) continue;
      const bucket = [];
      for (const event of (pack.json.events || [])) {
        const comp = event.competitions && event.competitions[0];
        if (!comp || !comp.competitors) continue;
        const home = comp.competitors.find(function (c) { return c.homeAway === 'home'; });
        const away = comp.competitors.find(function (c) { return c.homeAway === 'away'; });
        if (!home || !away) continue;
        const state = espnState(event.status);
        const homeId = resolveFeedTeam(home.team && (home.team.displayName || home.team.name), idx);
        const awayId = resolveFeedTeam(away.team && (away.team.displayName || away.team.name), idx);
        const day = String(event.date || '').slice(0, 10);
        const local = localFixtureFor(idx, pack.leagueId, homeId, awayId, day);
        const fixture = local && local.fixture;
        const flip = !!(local && local.flip);
        const hs = home.score == null ? null : Number(home.score);
        const as = away.score == null ? null : Number(away.score);
        const item = {
          id: fixture ? fixture.id : Number(event.id) || 0,
          l: pack.leagueId, ln: lg.name, cc: lg.cc || '',
          h: { id: homeId || 0, name: (home.team && (home.team.displayName || home.team.name)) || 'Home', score: flip ? as : hs, logo: (home.team && home.team.logo) || '' },
          a: { id: awayId || 0, name: (away.team && (away.team.displayName || away.team.name)) || 'Away', score: flip ? hs : as, logo: (away.team && away.team.logo) || '' },
          state, minute: espnClock(event.status),
          started: state === 'live' || state === 'ft', finished: state === 'ft',
          scoreStr: event.status && event.status.type && event.status.type.detail || '',
          ts: event.date || null, time: '', statusId: null, src: fixture ? 'fotmob' : 'espn',
          fixture: !!fixture
        };
        bucket.push(item);
        matches.push(item);
      }
      if (bucket.length) leagues.set(pack.leagueId, { id: pack.leagueId, name: lg.name, cc: lg.cc || '', logo: lg.logo || '', matches: bucket });
    }
    matches.sort(function (a, b) { return (a.state === 'live' ? -1 : b.state === 'live' ? 1 : String(a.ts).localeCompare(String(b.ts))); });
    return {
      ok: true, source: 'ESPN', date: date, updatedAt: new Date().toISOString(),
      counts: {
        matches: matches.length,
        live: matches.filter(function (m) { return m.state === 'live'; }).length,
        finished: matches.filter(function (m) { return m.state === 'ft'; }).length,
        scheduled: matches.filter(function (m) { return m.state === 'sched'; }).length
      },
      leagues: Array.from(leagues.values()), matches
    };
  })();
  try { return await espnLivePending; } finally { espnLivePending = null; }
}
async function getLive(date) {
  const hit = liveCache.get(date);
  if (hit && Date.now() - hit.at < LIVE_TTL) return hit.data;
  if (livePending.has(date)) return livePending.get(date);
  const p = (async () => {
    try {
      const r = await fetch('https://www.fotmob.com/api/data/matches?date=' + date, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
          'Referer': 'https://www.fotmob.com/', 'Accept': 'application/json'
        }
      });
      if (!r.ok) throw new Error('FotMob HTTP ' + r.status);
      const data = parseLive(await r.json());
      data.date = date;
      liveCache.set(date, { at: Date.now(), data });
      return data;
    } catch (e) {
      const fallback = await getEspnLive(date);
      if (fallback && fallback.matches.length) {
        liveCache.set(date, { at: Date.now(), data: fallback });
        return fallback;
      }
      throw e;
    }
  })();
  livePending.set(date, p);
  try {
    return await p;
  } catch (e) {
    if (hit) return Object.assign({}, hit.data, { stale: true });
    throw e;
  } finally {
    livePending.delete(date);
  }
}
async function liveRoute(req, res, url) {
  const date = String(url.searchParams.get('date') || '').replace(/[^0-9]/g, '') || localDate();
  if (!/^[0-9]{8}$/.test(date)) return sendJson(res, 400, { ok: false, error: 'Invalid date' });
  try {
    const data = await getLive(date);
    sendJson(res, 200, data);
  } catch (e) {
    sendJson(res, 502, { ok: false, error: 'Live feed unavailable' });
  }
}

/* ---------- match detail: FotMob public match page ---------- */
const matchCache = new Map();
function nextData(html) {
  const marker = html.indexOf('__NEXT_DATA__');
  if (marker < 0) return null;
  const start = html.indexOf('>', marker) + 1;
  const end = html.indexOf('</script>', start);
  if (start < 1 || end < 0) return null;
  try { return JSON.parse(html.slice(start, end)); } catch (e) { return null; }
}
function matchTeam(t) {
  t = t || {};
  return { id: Number(t.id) || 0, name: t.name || '', score: t.score == null ? null : t.score, logo: t.imageUrl || '' };
}
function matchPlayer(p) {
  p = p || {};
  return {
    id: Number(p.id) || 0, name: p.name || '',
    number: p.shirtNumber == null ? '' : String(p.shirtNumber),
    pos: p.position || p.positionString || '',
    rating: p.performance && p.performance.rating != null ? p.performance.rating : (p.rating != null ? p.rating : null),
    captain: !!p.isCaptain
  };
}
function parseMatch(pp, id) {
  const g = pp.general || {}, hd = pp.header || {}, c = pp.content || {};
  const mf = c.matchFacts || {}, ib = mf.infoBox || {};
  const teams = (hd.teams || []).map(matchTeam);
  const ev = ((mf.events && mf.events.events) || []).slice().sort(function (a, b) {
    return (Number(a.time) || 0) - (Number(b.time) || 0);
  }).map(function (e) {
    const swap = e.swap && e.swap.length ? e.swap : null;
    return {
      minute: e.time != null ? e.time : (e.timeStr || ''),
      extra: e.overloadTime || 0,
      type: e.type || '', detail: e.card || e.goalDescription || e.injuryType || (e.minutesAddedStr || ''),
      name: e.nameStr || (e.player && e.player.name) || (swap && swap[0] && swap[0].name) || '',
      id: Number(e.playerId || (e.player && e.player.id) || (swap && swap[0] && swap[0].id)) || 0,
      assist: e.assistStr || e.assistPlayerName || '',
      home: !!e.isHome,
      score: e.homeScore != null && e.awayScore != null ? e.homeScore + ' - ' + e.awayScore : '',
      swap: swap ? swap.map(function (s) { return { id: Number(s.id) || 0, name: s.name || '' }; }) : null
    };
  });
  const periods = (c.stats && c.stats.Periods) || {};
  const allPeriod = periods.All || periods.all || {};
  const stats = (allPeriod.stats || []).map(function (group) {
    return {
      title: group.title || '',
      rows: (group.stats || []).map(function (row) {
        const vals = Array.isArray(row.stats) ? row.stats : [];
        return {
          label: row.title || '', key: row.key || '', type: row.type || 'text', format: row.format || '',
          home: vals[0] == null ? '' : vals[0], away: vals[1] == null ? '' : vals[1],
          highlighted: row.highlighted || ''
        };
      }).filter(function (row) { return row.label; })
    };
  }).filter(function (group) { return group.rows.length; });
  function side(name) {
    const t = (c.lineup && c.lineup[name]) || {};
    return {
      formation: t.formation || '', coach: t.coach ? { id: Number(t.coach.id) || 0, name: t.coach.name || '', country: t.coach.countryName || '' } : null,
      starters: (t.starters || []).map(matchPlayer), subs: (t.subs || []).map(matchPlayer),
      averageAge: t.averageStarterAge || null, value: t.totalStarterMarketValue || null
    };
  }
  const h2h = c.h2h || {};
  const hist = (h2h.matches || []).slice(0, 6).map(function (x) {
    return {
      date: (x.time && x.time.utcTime) || '', league: (x.league && x.league.name) || '',
      home: (x.home && x.home.name) || '', away: (x.away && x.away.name) || '',
      score: (x.status && x.status.scoreStr) || '', finished: !!(x.status && x.status.finished)
    };
  });
  const tournament = ib.Tournament || {};
  return {
    ok: true, source: 'FotMob', id: String(id),
    league: {
      id: Number(g.parentLeagueId || tournament.parentLeagueId || 0) || 0,
      name: g.leagueName || tournament.leagueName || '', round: String(g.leagueRoundName || tournament.roundName || '')
    },
    home: teams[0] || { id: 0, name: '', score: null, logo: '' },
    away: teams[1] || { id: 0, name: '', score: null, logo: '' },
    status: {
      state: hd.status && hd.status.finished ? 'ft' : hd.status && hd.status.started ? 'live' : 'sched',
      minute: hd.status && hd.status.liveTime ? (hd.status.liveTime.short || hd.status.liveTime.long || '') : '',
      scoreStr: (hd.status && hd.status.scoreStr) || '', finished: !!(hd.status && hd.status.finished),
      started: !!(hd.status && hd.status.started), reason: (hd.status && hd.status.reason && hd.status.reason.short) || '',
      utcTime: (hd.status && hd.status.utcTime) || g.matchTimeUTCDate || null
    },
    info: {
      date: g.matchTimeUTCDate || null,
      stadium: (ib.Stadium && ib.Stadium.name) || '', city: (ib.Stadium && ib.Stadium.city) || '',
      country: (ib.Stadium && ib.Stadium.country) || '', capacity: (ib.Stadium && ib.Stadium.capacity) || null,
      referee: (ib.Referee && ib.Referee.text) || '',
      attendance: typeof ib.Attendance === 'number' ? ib.Attendance : (ib.Attendance && ib.Attendance.attendance) || null,
      round: String(g.leagueRoundName || tournament.roundName || '')
    },
    events: ev, stats: stats,
    lineup: { home: side('homeTeam'), away: side('awayTeam') },
    h2h: { summary: h2h.summary || [], matches: hist },
    hasDetail: !!(stats.length || ev.length || (c.lineup && c.lineup.homeTeam && c.lineup.homeTeam.starters && c.lineup.homeTeam.starters.length))
  };
}
async function getMatchDetail(id) {
  const hit = matchCache.get(id);
  if (hit && Date.now() - hit.at < (hit.data.status && hit.data.status.finished ? 10 * 60e3 : 20e3)) return hit.data;
  let lastError = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const r = await fetch('https://www.fotmob.com/match/' + id, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
          'Accept': 'text/html,application/xhtml+xml', 'Accept-Language': 'en-GB,en;q=0.9', 'Referer': 'https://www.fotmob.com/'
        }
      });
      if (!r.ok) throw new Error('FotMob HTTP ' + r.status);
      const data = nextData(await r.text());
      if (!data || !data.props || !data.props.pageProps || !data.props.pageProps.general) throw new Error('Match payload unavailable');
      const parsed = parseMatch(data.props.pageProps, id);
      matchCache.set(id, { at: Date.now(), data: parsed });
      return parsed;
    } catch (e) {
      lastError = e;
      if (attempt === 0) await new Promise(function (resolve) { setTimeout(resolve, 600); });
    }
  }
  if (hit) return Object.assign({}, hit.data, { stale: true });
  throw lastError || new Error('Match unavailable');
}
/* ---------- ESPN match detail fallback (public summary JSON) ---------- */
function espnSlugFor(leagueId) {
  try {
    const map = Object.assign({}, require(path.join(ROOT, 'tools', 'fallback-espn')).SLUGS);
    map[42] = 'uefa.champions';
    return map[Number(leagueId)] || '';
  } catch (e) { return Number(leagueId) === 42 ? 'uefa.champions' : ''; }
}
function espnEventType(e) {
  const t = String((e.type && e.type.type) || '').toLowerCase();
  if (t === 'goal' || t === 'own-goal' || t === 'penalty') return 'Goal';
  if (/yellow/.test(t)) return 'Card';
  if (/red/.test(t)) return 'Card';
  if (/substitution/.test(t)) return 'Substitution';
  return '';
}
function parseEspnMatch(j, id, leagueId) {
  const comp = (j.header && j.header.competitions && j.header.competitions[0]) || {};
  const status = comp.status || {};
  const state = status.type && status.type.state === 'in' ? 'live' : status.type && status.type.state === 'post' ? 'ft' : 'sched';
  const hc = (comp.competitors || []).find(function (c) { return c.homeAway === 'home'; }) || {};
  const ac = (comp.competitors || []).find(function (c) { return c.homeAway === 'away'; }) || {};
  const homeId = hc.team && hc.team.id, awayId = ac.team && ac.team.id;
  const homeLogo = (hc.team && (hc.team.logo || (hc.team.logos && hc.team.logos[0] && hc.team.logos[0].href))) || '';
  const awayLogo = (ac.team && (ac.team.logo || (ac.team.logos && ac.team.logos[0] && ac.team.logos[0].href))) || '';
  const home = { id: Number(homeId) || 0, name: (hc.team && hc.team.displayName) || '', score: hc.score == null ? null : Number(hc.score), logo: homeLogo };
  const away = { id: Number(awayId) || 0, name: (ac.team && ac.team.displayName) || '', score: ac.score == null ? null : Number(ac.score), logo: awayLogo };

  const events = [];
  let gh = 0, ga = 0;
  (j.keyEvents || []).forEach(function (e) {
    const type = espnEventType(e);
    if (!type) return;
    const isHome = !!(e.team && homeId && String(e.team.id) === String(homeId));
    const isAway = !!(e.team && awayId && String(e.team.id) === String(awayId));
    if (!isHome && !isAway) return;
    const participants = (e.participants || []).map(function (p) { return p && p.athlete ? p.athlete : null; }).filter(Boolean);
    let swap = null;
    if (type === 'Substitution' && participants.length >= 2) {
      swap = participants.slice(0, 2).map(function (p) { return { id: Number(p.id) || 0, name: p.displayName || '' }; });
    }
    if (type === 'Goal' && e.scoringPlay) { if (isHome) gh++; else ga++; }
    const raw = String((e.clock && e.clock.displayValue) || '');
    const minute = raw.replace(/'+$/, '').replace(/^0+([0-9])/, '$1');
    events.push({
      minute: minute, extra: 0, type: type,
      detail: type === 'Card' ? (/red/i.test(String((e.type && e.type.text) || '')) ? 'Red' : 'Yellow') : (type === 'Substitution' ? 'Substitution' : ''),
      name: (swap && swap[0] && swap[0].name) || (participants[0] && participants[0].displayName) || '',
      id: Number((participants[0] && participants[0].id) || 0),
      assist: '', home: isHome,
      score: type === 'Goal' ? gh + ' - ' + ga : '',
      swap: swap
    });
  });

  const teams = (j.boxscore && j.boxscore.teams) || [];
  const statMaps = teams.map(function (t) {
    const m = new Map();
    (t.statistics || []).forEach(function (s) { if (s && s.name) m.set(s.name, s); });
    return m;
  });
  const order = [];
  if (statMaps[0]) statMaps[0].forEach(function (v, k) { order.push(k); });
  if (statMaps[1]) statMaps[1].forEach(function (v, k) { if (order.indexOf(k) < 0) order.push(k); });
  const rows = order.map(function (k) {
    const hs = statMaps[0] && statMaps[0].get(k), as = statMaps[1] && statMaps[1].get(k);
    const label = (hs && (hs.label || hs.displayName)) || (as && (as.label || as.displayName)) || k;
    return { label: label, key: k, type: 'text', format: '', home: hs ? hs.displayValue : '', away: as ? as.displayValue : '', highlighted: '' };
  }).filter(function (r) { return r.home !== '' || r.away !== ''; });
  const stats = rows.length ? [{ title: 'Match statistics', rows: rows }] : [];

  function side(kind) {
    const r = (j.rosters || []).find(function (x) { return x.homeAway === kind; }) || {};
    return {
      formation: r.formation || '', coach: null,
      starters: (r.roster || []).filter(function (p) { return p.starter; }).map(function (p) {
        const a = p.athlete || {};
        return { id: Number(a.id) || 0, name: a.displayName || a.fullName || '', number: p.jersey == null ? '' : String(p.jersey), pos: (p.position && p.position.abbreviation) || '', rating: null, captain: !!p.captain };
      }),
      subs: (r.roster || []).filter(function (p) { return !p.starter; }).map(function (p) {
        const a = p.athlete || {};
        return { id: Number(a.id) || 0, name: a.displayName || a.fullName || '', number: p.jersey == null ? '' : String(p.jersey), pos: (p.position && p.position.abbreviation) || '', rating: null, captain: false };
      })
    };
  }
  const venue = (j.gameInfo && j.gameInfo.venue) || {};
  const officials = (j.gameInfo && j.gameInfo.officials) || [];
  const referee = officials.filter(function (o) { return /referee/i.test(o.type || o.role || ''); })[0];
  return {
    ok: true, source: 'ESPN', id: String(id),
    league: { id: Number(leagueId) || 0, name: (j.header && j.header.season && j.header.season.name) || '', round: '' },
    home: home, away: away,
    status: {
      state: state,
      minute: state === 'live' ? (status.type && status.type.name === 'STATUS_HALFTIME' ? 'HT' : String(status.displayClock || 'LIVE')) : '',
      scoreStr: (status.type && status.type.detail) || '', finished: state === 'ft', started: state !== 'sched',
      reason: '', utcTime: comp.date || null
    },
    info: {
      date: comp.date || null, stadium: venue.fullName || '', city: (venue.address && venue.address.city) || '',
      country: (venue.address && venue.address.country) || '', capacity: null,
      referee: (referee && (referee.displayName || referee.fullName)) || '',
      attendance: (j.gameInfo && j.gameInfo.attendance) || null, round: ''
    },
    events: events, stats: stats,
    lineup: { home: side('home'), away: side('away') },
    h2h: { summary: [], matches: [] },
    hasDetail: !!(stats.length || events.length || (j.rosters || []).length)
  };
}
async function getEspnMatchDetail(id, leagueId) {
  const key = 'espn:' + id;
  const hit = matchCache.get(key);
  if (hit && Date.now() - hit.at < (hit.data.status && hit.data.status.finished ? 10 * 60e3 : 20e3)) return hit.data;
  const slug = espnSlugFor(leagueId);
  if (!slug) throw new Error('No ESPN league mapping');
  const r = await fetch('https://site.api.espn.com/apis/site/v2/sports/soccer/' + slug + '/summary?event=' + id, {
    headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36', 'Accept': 'application/json' }
  });
  if (!r.ok) throw new Error('ESPN HTTP ' + r.status);
  const j = await r.json();
  if (!j || !j.header) throw new Error('ESPN summary unavailable');
  const parsed = parseEspnMatch(j, id, leagueId);
  matchCache.set(key, { at: Date.now(), data: parsed });
  return parsed;
}
async function matchRoute(req, res, url) {
  const id = String(url.searchParams.get('id') || '').replace(/[^0-9]/g, '');
  if (!/^[0-9]{1,12}$/.test(id)) return sendJson(res, 400, { ok: false, error: 'Invalid match id' });
  const src = String(url.searchParams.get('src') || '').toLowerCase();
  const league = String(url.searchParams.get('league') || '').replace(/[^0-9]/g, '');
  try {
    const data = src === 'espn' ? await getEspnMatchDetail(id, league) : await getMatchDetail(id);
    sendJson(res, 200, data);
  } catch (e) {
    sendJson(res, 502, { ok: false, error: 'Match detail unavailable' });
  }
}

function send(res, code, body, headers) {
  res.writeHead(code, Object.assign({ 'X-Content-Type-Options': 'nosniff' }, headers || {}));
  res.end(body);
}
function securityLog(name, req, detail) {
 try {
 const safePath = String((req && req.url) || '').replace(/[\r\n]/g, ' ').slice(0, 140);
 const safeDetail = String(detail || '').replace(/[\r\n]/g, ' ').slice(0, 180);
 console.warn('[security] ' + name + ' ip=' + requestIp(req) + ' path=' + safePath + (safeDetail ? ' ' + safeDetail : ''));
 } catch (e) {}
}
function securityHeaders(req, res) {
 res.setHeader('X-Content-Type-Options', 'nosniff');
 res.setHeader('X-Frame-Options', 'DENY');
 res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
 res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(self "https://*.paddle.com" "https://*.paddle.io")');
 res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
 res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
 res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
 res.setHeader('X-Request-Id', crypto.randomUUID());
 if (requestIsSecure(req)) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');
 res.setHeader('Content-Security-Policy', [
 "default-src 'self'",
 "base-uri 'none'",
 "object-src 'none'",
 "frame-ancestors 'none'",
 "form-action 'self' https://*.paddle.com https://*.paddle.io",
 "script-src 'self' 'unsafe-inline' https://cdn.paddle.com https://*.paddle.com https://*.paddle.io",
 "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
 "img-src 'self' data: blob: https:",
 "font-src 'self' data: https://fonts.gstatic.com",
 "connect-src 'self' https://*.paddle.com https://*.paddle.io https://api.stripe.com",
 "frame-src https://*.paddle.com https://*.paddle.io",
 "worker-src 'self' blob:",
 "manifest-src 'self'",
 requestIsSecure(req) ? 'upgrade-insecure-requests' : ''
 ].filter(Boolean).join('; '));
}
function sameOrigin(req) {
 const origin = String(req.headers.origin || '');
 if (!origin) {
 const site = String(req.headers['sec-fetch-site'] || '');
 return site === 'same-origin' || site === 'none';
 }
 try {
 const parsed = new URL(origin);
 const host = String(req.headers.host || '');
 return !!host && parsed.host === host && (parsed.protocol === 'https:' || parsed.protocol === 'http:');
 } catch (e) { return false; }
}
function secureEqual(a, b) {
 const leftText = String(a || '');
 const rightText = String(b || '');
 if (!leftText || !rightText) return false;
 const left = crypto.createHash('sha256').update(leftText, 'utf8').digest();
 const right = crypto.createHash('sha256').update(rightText, 'utf8').digest();
 return crypto.timingSafeEqual(left, right);
}
function blockSensitivePath(rel) {
 const segments = String(rel || '').split('/').filter(Boolean);
 for (const segment of segments) if (segment.charAt(0) === '.' && segment !== '.well-known') return true;
 return segments.some(function (segment) { return /^(?:server\.js|package(?:-lock)?\.json|Dockerfile|render\.yaml|start\.bat|SECURITY\.md|tools|node_modules)$/i.test(segment); });
}
function insideRoot(file) {
 const rel = path.relative(ROOT, file);
 return !!rel && !rel.startsWith('..' + path.sep) && rel !== '..' && !path.isAbsolute(rel);
}

async function imageType(file) {
  try {
    const fh = await fsp.open(file, 'r');
    const buf = Buffer.alloc(12);
    await fh.read(buf, 0, 12, 0);
    await fh.close();
    if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
    if (buf.slice(0, 4).toString() === 'RIFF' && buf.slice(8, 12).toString() === 'WEBP') return 'image/webp';
    if (buf.slice(0, 3).toString() === 'GIF') return 'image/gif';
    if (buf.slice(0, 4).toString() === '<svg' || buf.slice(0, 5).toString() === '<?xml') return 'image/svg+xml';
  } catch (e) {}
  return null;
}

async function servePlayer(req, res, id) {
  const file = path.join(PLAYER_DIR, id + '.png');
  try {
    const buf = await fsp.readFile(file);
    return send(res, 200, buf, { 'Content-Type': (await imageType(file)) || 'image/png', 'Cache-Control': 'public, max-age=31536000, immutable' });
  } catch (e) {}
  let release = await slot();
  try {
    const buf = await fetchPhoto(id);
    send(res, 200, buf, { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=31536000, immutable' });
  } catch (e) {
    send(res, 200, fallbackSvg(id), { 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': 'public, max-age=86400' });
  } finally {
    release();
  }
}

async function serveStatic(req, res, pathname) {
 let rel;
 try { rel = decodeURIComponent(String(pathname || '/')); } catch (err) { return send(res, 400, 'Bad request', { 'Content-Type': 'text/plain' }); }
 rel = rel.split('?')[0];
 if (!rel.startsWith('/')) rel = '/' + rel;
 rel = path.posix.normalize(rel);
 if (rel === '/' || rel === '') rel = '/index.html';
 if (rel.indexOf('\0') > -1 || rel.indexOf('\\') > -1 || blockSensitivePath(rel)) return send(res, 404, 'Not found', { 'Content-Type': 'text/plain' });
 const file = path.join(ROOT, rel);
 if (!insideRoot(file)) { securityLog('path-containment', req, rel); return send(res, 403, 'Forbidden', { 'Content-Type': 'text/plain' }); }
 let real;
 try { real = await fsp.realpath(file); } catch (e) { return send(res, 404, 'Not found', { 'Content-Type': 'text/plain' }); }
 if (!insideRoot(real)) { securityLog('path-realpath-escape', req, rel); return send(res, 403, 'Forbidden', { 'Content-Type': 'text/plain' }); }
 const realRel = path.relative(ROOT, real).split(path.sep).join('/');
 if (blockSensitivePath('/' + realRel)) { securityLog('sensitive-realpath', req, rel); return send(res, 404, 'Not found', { 'Content-Type': 'text/plain' }); }
 let stat;
 try { stat = await fsp.stat(real); } catch (e) { return send(res, 404, 'Not found', { 'Content-Type': 'text/plain' }); }
 if (stat.isDirectory()) return serveStatic(req, res, rel.replace(/\/+$/, '') + '/index.html');
 const ext = path.extname(real).toLowerCase();
 const isAsset = /\.(png|jpg|jpeg|webp|svg|woff2|ico)$/.test(ext);
 const isChunk = /^\/assets\/js\/data\/chunk_[^/]+\.js$/.test(rel);
 const versioned = /[?&]v=/.test(req.url || '');
 const headers = {
 'Content-Type': (ext === '.png' ? await imageType(real) : null) || MIME[ext] || 'application/octet-stream',
 'Cache-Control': isChunk && versioned ? 'public, max-age=31536000, immutable' : isAsset ? 'public, max-age=86400' : 'no-cache',
 'X-Content-Type-Options': 'nosniff'
 };
 const stream = fs.createReadStream(real);
 res.writeHead(200, headers);
 stream.pipe(res);
 stream.on('error', () => { try { res.destroy(); } catch (e) {} });
}

const server = http.createServer({ requestTimeout: 20000, headersTimeout: 12000, keepAliveTimeout: 5000, maxHeaderSize: 16 * 1024 }, async (req, res) => {
 securityHeaders(req, res);
 let url;
 try { url = new URL(req.url, 'http://localhost'); } catch (e) { return sendJson(res, 400, { ok: false, error: 'Bad request' }); }
 const ip = requestIp(req);
 if (url.pathname.startsWith('/api/') && rateLimit(apiAttempts, 'api:' + ip, 240, 60000)) {
 securityLog('api-rate-limit', req);
 res.setHeader('Retry-After', '60');
 return sendJson(res, 429, { ok: false, error: 'Too many requests. Slow down and try again shortly.' });
 }
 if (req.method === 'OPTIONS') { res.setHeader('Allow', 'GET, HEAD, POST, OPTIONS'); res.writeHead(204); return res.end(); }
 if (['GET', 'HEAD', 'POST'].indexOf(req.method) === -1) { securityLog('method-not-allowed', req); return sendJson(res, 405, { ok: false, error: 'Method not allowed' }); }
 if (req.method === 'POST' && url.pathname !== '/api/paddle/webhook') {
 if (rateLimit(writeAttempts, 'write:' + ip, 40, 60000)) {
 securityLog('write-rate-limit', req);
 res.setHeader('Retry-After', '60');
 return sendJson(res, 429, { ok: false, error: 'Too many attempts. Try again shortly.' });
 }
 if (!sameOrigin(req)) {
 securityLog('cross-origin-write-blocked', req);
 return sendJson(res, 403, { ok: false, error: 'Request origin not allowed' });
 }
 }
  const m = url.pathname.match(/^\/img\/player\/(\d+)\.png$/);
  if (m) return servePlayer(req, res, m[1]);

  if (url.pathname === '/welcome') {
if (url.searchParams.get('_ptxn')) return serveStatic(req, res, '/welcome.html');
res.writeHead(302, { Location: '/?billing=success#/account', 'Cache-Control': 'no-store' });
res.end();
return;
}
if (url.pathname === '/api/health') return sendJson(res, 200, { ok: true, app: 'kestrel', port: PORT, live: true, billing: PADDLE_BILLING, paddleEnv: PADDLE_ENV, email: RESEND_KEY ? 'resend' : 'unconfigured', autoRefresh: AUTO_REFRESH });
  if (url.pathname === '/api/public-config') return sendJson(res, 200, Object.assign({ ok: true }, publicSettings()));
  if (url.pathname === '/api/data-version') {
    const v = readDataVersion();
    return sendJson(res, 200, { ok: true, version: v ? v.version : null, generated: v ? v.generated : null, leagues: v ? v.leagues : null, players: v ? v.players : null });
  }
  if (url.pathname === '/api/refresh/status') return sendJson(res, 200, Object.assign({ ok: true }, refreshStatus()));
  if (url.pathname === '/api/matchday/refresh') {
    const started = runSync('incremental', [], true);
    return sendJson(res, 200, { ok: true, started, status: syncStatus() });
  }
  if (url.pathname === '/api/live') return liveRoute(req, res, url);
  if (url.pathname === '/api/match') return matchRoute(req, res, url);
  if (url.pathname === '/api/sync/status') return sendJson(res, 200, Object.assign({ ok: true }, syncStatus()));
  /* Trigger a synchronisation pass. Throttled, never destructive: the engine
     only ever corrects results from the public provider and refuses any
     regression of the dataset. */
  if (url.pathname === '/api/sync/run') {
    const mode = ['incremental', 'full', 'audit'].indexOf(String(url.searchParams.get('mode') || 'incremental')) > -1 ? String(url.searchParams.get('mode')) : 'incremental';
    const backlog = Math.max(1, Math.min(120, Number(url.searchParams.get('backlog') || 0) || 0));
    const extra = backlog ? ['--backlog=' + backlog] : [];
    const started = runSync(mode, extra, true);
    return sendJson(res, 200, { ok: true, started, mode, status: syncStatus() });
  }
  /* Feed proxy: the same endpoint `tools/provider.js` calls when a host cannot
     reach the provider directly. Strictly whitelisted arguments. */
  if (url.pathname === '/api/sync/feed') {
    const kind = String(url.searchParams.get('kind') || '');
    try {
      let target = null;
      if (kind === 'matches') {
        const day = String(url.searchParams.get('date') || '').replace(/[^0-9]/g, '');
        if (!/^[0-9]{8}$/.test(day)) return sendJson(res, 400, { ok: false, error: 'bad date' });
        target = 'https://www.fotmob.com/api/data/matches?date=' + day;
      } else if (kind === 'league') {
        const id = Number(url.searchParams.get('id') || 0);
        if (!id || id < 1 || id > 99999999) return sendJson(res, 400, { ok: false, error: 'bad id' });
        target = 'https://www.fotmob.com/api/data/leagues?id=' + id;
      } else {
        return sendJson(res, 400, { ok: false, error: 'unsupported kind' });
      }
      const r = await fetch(target, { headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36', Accept: 'application/json', Referer: 'https://www.fotmob.com/' } });
      if (!r.ok) return sendJson(res, 502, { ok: false, status: r.status });
      const body = await r.text();
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
      return res.end(body);
    } catch (e) {
      return sendJson(res, 502, { ok: false, error: String(e.message).slice(0, 160) });
    }
  }
  if (url.pathname === '/api/me') {
    const user = ensureUser(req, res);
    if (!PADDLE_READY && user.request && user.request.status === 'pending') {
      openTestAccess(user, user.request.plan);
      saveJson(SUBS_FILE, subs);
      if (Array.isArray(ops.requests)) {
        ops.requests.forEach(function (r) { if (cleanEmail(r.email) === cleanEmail(user.email)) r.status = 'activated'; });
        saveJson(OPS_FILE, ops);
      }
    }
    touchUser(user, req);
    recordVisit(req, res, { path: '/api/me', user: user });
    return sendJson(res, 200, mePayload(user));
  }
  if (url.pathname === '/api/track' && req.method === 'POST') {
    try {
      const body = await readBody(req);
      recordVisit(req, res, { path: cleanText(body.path, 120) || '/', force: true });
      return sendJson(res, 200, { ok: true });
    } catch (e) { return sendJson(res, 400, { ok: false }); }
  }
  if (url.pathname === '/api/subscribe' && req.method === 'POST') {
 if (rateLimit(checkoutAttempts, 'subscribe:' + requestIp(req), 8, 3600000)) return sendJson(res, 429, { ok: false, error: 'Too many checkout attempts. Try again later.' });
    try {
      const user = ensureUser(req, res);
      const body = await readBody(req);
      const plan = PLANS[body.plan];
      if (!plan) return sendJson(res, 400, { ok: false, error: 'Unknown plan' });
      if (paddleCheckoutReady()) {
try { return sendJson(res, 200, await startPaddleCheckout(user, plan, body.email)); }
catch (e) { return sendJson(res, 502, { ok: false, error: String(e.message || 'Checkout unavailable').slice(0, 200) }); }
}
if (!process.env.STRIPE_SECRET_KEY) {
        return sendJson(res, 503, {
          ok: false, code: 'PAYMENT_SETUP',
          error: 'Kestrel is in its free test phase. Create your account to open the workbench.'
        });
      }
      const form = new URLSearchParams();
      form.set('mode', 'subscription');
      const priceKey = { 'pro-monthly': 'STRIPE_PRICE_PRO_MONTHLY', 'pro-yearly': 'STRIPE_PRICE_PRO_YEARLY', 'club-monthly': 'STRIPE_PRICE_CLUB_MONTHLY' }[plan.id];
      const configuredPrice = process.env[priceKey];
      if (configuredPrice) {
        form.set('line_items[0][price]', configuredPrice);
      } else {
        form.set('line_items[0][price_data][currency]', plan.currency.toLowerCase());
        form.set('line_items[0][price_data][unit_amount]', String(Math.round(plan.amount * 100)));
        form.set('line_items[0][price_data][product_data][name]', 'Kestrel ' + plan.label);
        form.set('line_items[0][price_data][recurring][interval]', plan.interval);
      }
      form.set('line_items[0][quantity]', '1');
      form.set('client_reference_id', user.id);
      form.set('metadata[plan]', plan.id);
      form.set('subscription_data[metadata][plan]', plan.id);
      form.set('subscription_data[metadata][user_id]', user.id);
      form.set('allow_promotion_codes', 'true');
      const base = baseUrl(req);
      form.set('success_url', base + '/?billing=success&session_id={CHECKOUT_SESSION_ID}#/account');
      form.set('cancel_url', base + '/?billing=cancel#/pricing');
      const email = cleanEmail(body.email);
      if (email) form.set('customer_email', email);
      const sr = await fetch('https://api.stripe.com/v1/checkout/sessions', {
        method: 'POST',
        headers: { 'Authorization': 'Bearer ' + process.env.STRIPE_SECRET_KEY, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form.toString()
      });
      const sj = await sr.json();
      if (!sr.ok) return sendJson(res, 502, { ok: false, error: (sj.error && sj.error.message) || 'Stripe error' });
      return sendJson(res, 200, { ok: true, url: sj.url, stripe: true });
    } catch (e) {
      return sendJson(res, 400, { ok: false, error: 'Bad request' });
    }
  }
  if (url.pathname === '/api/stripe/confirm' && req.method === 'POST') {
 if (rateLimit(confirmAttempts, 'stripe-confirm:' + requestIp(req), 30, 3600000)) return sendJson(res, 429, { ok: false, error: 'Too many confirmation attempts. Try again later.' });
    if (!process.env.STRIPE_SECRET_KEY) return sendJson(res, 400, { ok: false, error: 'Stripe is not configured' });
    try {
      const user = ensureUser(req, res);
      const body = await readBody(req);
      const sessionId = String(body.sessionId || '');
      if (!/^cs_[A-Za-z0-9_]+$/.test(sessionId)) return sendJson(res, 400, { ok: false, error: 'Invalid session' });
      const sr = await fetch('https://api.stripe.com/v1/checkout/sessions/' + encodeURIComponent(sessionId), {
        headers: { 'Authorization': 'Bearer ' + process.env.STRIPE_SECRET_KEY }
      });
      const sj = await sr.json();
      if (!sr.ok) return sendJson(res, 502, { ok: false, error: (sj.error && sj.error.message) || 'Stripe error' });
      if (sj.payment_status !== 'paid' || sj.status !== 'complete') return sendJson(res, 402, { ok: false, error: 'Payment is not complete yet' });
      if (sj.client_reference_id && sj.client_reference_id !== user.id) return sendJson(res, 403, { ok: false, error: 'This checkout belongs to another session' });
      const plan = PLANS[(sj.metadata && sj.metadata.plan) || 'pro-monthly'];
      if (!plan) return sendJson(res, 400, { ok: false, error: 'Unknown plan' });
      if (user.subscription && user.subscription.stripeSession === sessionId && user.subscription.status === 'active') return sendJson(res, 200, mePayload(user));
      const wasActive = subView(user).active;
      const now = Date.now();
      user.subscription = {
        status: 'active', plan: plan.id, startedAt: now,
        renewsAt: now + plan.days * 86400000,
        stripeSession: sessionId,
        stripeCustomer: sj.customer || null,
        stripeSubscription: sj.subscription || null
      };
      const customerEmail = cleanEmail(sj.customer_details && sj.customer_details.email);
      if (customerEmail) user.email = customerEmail;
      saveJson(SUBS_FILE, subs);
      if (!wasActive && user.email) {
        sendMemberWelcome(user, plan.id, '', req).catch(function () {});
      }
      return sendJson(res, 200, Object.assign(mePayload(user), { activated: true }));
    } catch (e) {
      return sendJson(res, 400, { ok: false, error: 'Could not verify checkout' });
    }
  }
  if (url.pathname === '/api/activate' && req.method === 'POST') {
 if (rateLimit(accountAttempts, 'activate:' + requestIp(req), 12, 3600000)) return sendJson(res, 429, { ok: false, error: 'Too many attempts. Try again later.' });
    try {
      if (process.env.DEMO_PAYMENTS !== '1' || process.env.STRIPE_SECRET_KEY) return sendJson(res, 403, { ok: false, error: 'Use Stripe Checkout' });
      const user = ensureUser(req, res);
      const body = await readBody(req);
      const plan = PLANS[body.plan];
      if (!plan) return sendJson(res, 400, { ok: false, error: 'Unknown plan' });
      const now = Date.now();
      user.subscription = { status: 'active', plan: plan.id, startedAt: now, renewsAt: now + plan.days * 86400000, demo: true };
      if (body.email && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(body.email))) user.email = String(body.email).slice(0, 180);
      if (body.name) user.name = String(body.name).slice(0, 80);
      saveJson(SUBS_FILE, subs);
      return sendJson(res, 200, Object.assign(mePayload(user), { activated: true }));
    } catch (e) {
      return sendJson(res, 400, { ok: false, error: 'Bad request' });
    }
  }
  if (url.pathname === '/api/cancel' && req.method === 'POST') {
 if (rateLimit(accountAttempts, 'cancel:' + requestIp(req), 12, 3600000)) return sendJson(res, 429, { ok: false, error: 'Too many attempts. Try again later.' });
    const user = ensureUser(req, res);
    const s = user.subscription || {};
    if (s.plan === 'founder') return sendJson(res, 400, { ok: false, error: 'Founder access is lifetime and does not need to be cancelled.' });
    if (s.plan === 'demo') return sendJson(res, 400, { ok: false, error: 'The demo ends automatically after 7 days. Choose a plan to continue.' });
 if (s.status === 'active' && PADDLE_READY && s.paddleSubscription) {
try {
await paddleCall('POST', '/subscriptions/' + encodeURIComponent(s.paddleSubscription) + '/cancel', { effective_from: 'next_billing_period' });
s.cancelAtPeriodEnd = true;
user.subscription = s;
saveJson(SUBS_FILE, subs);
return sendJson(res, 200, mePayload(user));
} catch (e) {
return sendJson(res, 502, { ok: false, error: 'Paddle could not cancel this subscription' });
}
}
if (s.status === 'active') {
      if (process.env.STRIPE_SECRET_KEY && s.stripeSubscription) {
        try {
          const form = new URLSearchParams();
          form.set('cancel_at_period_end', 'true');
          const sr = await fetch('https://api.stripe.com/v1/subscriptions/' + encodeURIComponent(s.stripeSubscription), {
            method: 'POST',
            headers: { 'Authorization': 'Bearer ' + process.env.STRIPE_SECRET_KEY, 'Content-Type': 'application/x-www-form-urlencoded' },
            body: form.toString()
          });
          const sj = await sr.json();
          if (!sr.ok) return sendJson(res, 502, { ok: false, error: (sj.error && sj.error.message) || 'Stripe could not cancel this subscription' });
        } catch (e) { return sendJson(res, 502, { ok: false, error: 'Stripe could not cancel this subscription' }); }
      }
      s.cancelAtPeriodEnd = true;
    }
    user.subscription = s;
    saveJson(SUBS_FILE, subs);
    return sendJson(res, 200, mePayload(user));
  }
  if (url.pathname === '/api/waitlist' && req.method === 'POST') {
    try {
      if (rateLimit(waitAttempts, requestIp(req), 12, 3600000)) return sendJson(res, 429, { ok: false, error: 'Too many attempts. Try again later.' });
      const body = await readBody(req);
      const email = cleanEmail(body.email);
      if (!email) return sendJson(res, 400, { ok: false, error: 'Enter a valid email' });
      const platform = body.platform === 'android' ? 'android' : 'ios';
      const settings = opsSettings();
      const existing = waitlist.filter(function (w) { return w.email === email; })[0];
      if (existing) {
        if (body.name) existing.name = cleanText(body.name, 80);
        if (!existing.country) existing.country = countryOf(req);
        saveJson(WAIT_FILE, waitlist);
        return sendJson(res, 200, {
          ok: true, duplicate: true, platform: existing.platform,
          position: waitlistPosition(existing.email, existing.platform),
          seats: { used: waitlistCount(existing.platform), total: settings.betaSeats, left: Math.max(0, settings.betaSeats - waitlistCount(existing.platform)) },
          emailSent: existing.emailStatus === 'sent',
          message: existing.emailStatus === 'sent' ? 'You already have a seat. Check your inbox for the install link.' : 'You already have a seat. We will send your install link to this address.'
        });
      }
      if (waitlistCount(platform) >= settings.betaSeats) {
        return sendJson(res, 409, { ok: false, full: true, error: 'This platform is full. Join the other platform or contact us for the next wave.' });
      }
      const entry = {
        id: crypto.createHash('sha1').update(email + platform).digest('hex').slice(0, 12),
        email: email,
        name: cleanText(body.name, 80),
        platform: platform,
        country: countryOf(req),
        source: cleanText(body.source || 'website', 60),
        status: 'new',
        at: new Date().toISOString(),
        createdAt: new Date().toISOString(),
        invitedAt: null,
        joinedAt: null,
        emailStatus: 'pending'
      };
      waitlist.push(entry);
      saveJson(WAIT_FILE, waitlist);
      const day = isoDay();
      if (!analytics.days[day]) analytics.days[day] = { views: 0, visitors: {}, users: {}, countries: {}, paths: {}, signups: 0 };
      analytics.days[day].signups = (analytics.days[day].signups || 0) + 1;
      saveJson(ANALYTICS_FILE, analytics);
      const welcome = sendBetaWelcome(entry);
      const owner = sendBetaOwnerNotice(entry);
      const result = await Promise.allSettled([welcome, owner]);
      const welcomeResult = result[0] && result[0].value ? result[0].value : null;
      entry.emailStatus = welcomeResult && welcomeResult.ok ? 'sent' : 'queued';
      saveJson(WAIT_FILE, waitlist);
      return sendJson(res, 200, {
        ok: true,
        platform: platform,
        position: waitlistPosition(entry.email, platform),
        seats: { used: waitlistCount(platform), total: settings.betaSeats, left: Math.max(0, settings.betaSeats - waitlistCount(platform)) },
        emailSent: !!(welcomeResult && welcomeResult.ok),
        message: welcomeResult && welcomeResult.ok ? 'Seat confirmed. Check your inbox.' : 'Seat confirmed. We will send your install link by email.'
      });
    } catch (e) {
      return sendJson(res, 400, { ok: false, error: 'Could not save your request' });
    }
  }
  if (url.pathname === '/api/founder' && req.method === 'POST') {
try {
if (rateLimit(founderAttempts, 'founder:' + requestIp(req), 5, 3600000)) return sendJson(res, 429, { ok: false, error: 'Too many attempts. Try again later.' });
const user = ensureUser(req, res);
const body = await readBody(req);
grantFounder(user, body);
saveJson(SUBS_FILE, subs);
return sendJson(res, 200, Object.assign(mePayload(user), { activated: true, founder: true }));
} catch (e) {
return sendJson(res, 400, { ok: false, error: e.message || 'Could not unlock founder access' });
}
}
if (url.pathname === '/api/competitions' && req.method === 'GET') {
try {
const user = ensureUser(req, res);
return sendJson(res, 200, { ok: true, canCreate: canCreateCompetitions(user), plan: subView(user).plan, competitions: competitionRows(user) });
} catch (e) {
return sendJson(res, 400, { ok: false, error: 'Could not load competitions' });
}
}
if (url.pathname === '/api/competitions' && req.method === 'POST') {
 if (rateLimit(competitionAttempts, 'competitions:' + requestIp(req), 30, 3600000)) return sendJson(res, 429, { ok: false, error: 'Too many competition changes. Try again later.' });
try {
const user = ensureUser(req, res);
if (!canCreateCompetitions(user)) return sendJson(res, 402, { ok: false, upgrade: true, error: 'Competition creation is included with Club and Founder access.' });
const body = await readBody(req);
const name = cleanText(body.name, 80);
if (!name) return sendJson(res, 400, { ok: false, error: 'Give your competition a name' });
const existing = competitions.rows.filter(function (c) { return c.ownerId === user.id; });
if (existing.length >= 24) return sendJson(res, 400, { ok: false, error: 'You have reached the 24-competition limit' });
const format = ['league', 'knockout', 'group-knockout'].indexOf(String(body.format || '')) > -1 ? String(body.format) : 'league';
const teams = Math.max(2, Math.min(64, Math.round(Number(body.teams) || 0)));
const row = { id: crypto.randomUUID(), ownerId: user.id, name: name, country: cleanText(body.country, 80), season: cleanText(body.season, 40), format: format, teams: teams, notes: cleanText(body.notes, 280), status: 'draft', createdAt: Date.now(), updatedAt: Date.now() };
competitions.rows.push(row);
saveJson(COMP_FILE, competitions);
return sendJson(res, 200, { ok: true, competition: competitionRows(user).filter(function (c) { return c.id === row.id; })[0], competitions: competitionRows(user) });
} catch (e) {
return sendJson(res, 400, { ok: false, error: 'Could not create the competition' });
}
}
if (/^\/api\/competitions\/[a-f0-9-]{36}$/.test(url.pathname) && req.method === 'DELETE') {
 if (rateLimit(competitionAttempts, 'competitions-delete:' + requestIp(req), 30, 3600000)) return sendJson(res, 429, { ok: false, error: 'Too many competition changes. Try again later.' });
try {
const user = ensureUser(req, res);
if (!canCreateCompetitions(user)) return sendJson(res, 402, { ok: false, upgrade: true, error: 'Competition access required' });
const id = url.pathname.split('/').pop();
const before = competitions.rows.length;
competitions.rows = competitions.rows.filter(function (c) { return !(c.id === id && c.ownerId === user.id); });
if (competitions.rows.length === before) return sendJson(res, 404, { ok: false, error: 'Competition not found' });
saveJson(COMP_FILE, competitions);
return sendJson(res, 200, { ok: true, competitions: competitionRows(user) });
} catch (e) {
return sendJson(res, 400, { ok: false, error: 'Could not delete the competition' });
}
}
if (url.pathname === '/api/profile' && req.method === 'POST') {
  if (rateLimit(accountAttempts, 'profile:' + requestIp(req), 12, 3600000)) return sendJson(res, 429, { ok: false, error: 'Too many attempts. Try again later.' });
  try {
    const user = ensureUser(req, res);
    const body = await readBody(req);
    const email = cleanEmail(body.email) || cleanEmail(user.email);
    if (!email) return sendJson(res, 400, { ok: false, error: 'Enter a valid email.' });
    const existing = findUserByEmail(email);
    if (existing && existing.id !== user.id) return sendJson(res, 409, { ok: false, error: 'This email is already linked to another Kestrel account.' });
    user.email = email;
    user.emailCapturedAt = Date.now();
    user.leadSource = user.leadSource || 'account';
    const claimedCountry = cleanCountryCode(body.country);
    if (claimedCountry) user.country = claimedCountry;
    else if (!user.country) user.country = countryOf(req) || countryFromLocale(body.locale) || '';
    if (body.club !== undefined) user.club = cleanText(body.club, 120);
    if (body.division !== undefined) user.division = cleanDivision(body.division);
    if (body.role !== undefined) user.role = cleanRole(body.role);
    if (body.locale) user.locale = cleanText(body.locale, 32);
    user.lastSeen = Date.now();
    if (!user.firstSeen) user.firstSeen = user.createdAt || user.lastSeen;
    saveJson(SUBS_FILE, subs);
    return sendJson(res, 200, Object.assign(mePayload(user), { profileSaved: true }));
  } catch (e) {
    return sendJson(res, 400, { ok: false, error: e.message || 'Could not save your email' });
  }
}
if (url.pathname === '/api/demo' && req.method === 'POST') {
  if (rateLimit(demoAttempts, 'demo:' + requestIp(req), 6, 3600000)) return sendJson(res, 429, { ok: false, error: 'Too many demo requests. Try again later.' });
  try {
    const user = ensureUser(req, res);
    if (subView(user).active) return sendJson(res, 409, { ok: false, error: 'Your account already has access.' });
    if (user.demoUsedAt || (user.subscription && user.subscription.plan === 'demo')) return sendJson(res, 409, { ok: false, error: 'The 7-day demo has already been used on this account. Choose a plan to continue.' });
    const body = await readBody(req);
    const email = cleanEmail(body.email) || cleanEmail(user.email);
    if (!email) return sendJson(res, 400, { ok: false, error: 'Enter a valid email to start the demo.' });
    const existing = findUserByEmail(email);
    if (existing && existing.id !== user.id) return sendJson(res, 409, { ok: false, error: 'This email is already linked to another Kestrel account.' });
    if (body.name && !user.name) user.name = cleanText(body.name, 80);
    const claimedCountry = cleanCountryCode(body.country);
    if (claimedCountry) user.country = claimedCountry;
    else if (!user.country) user.country = countryOf(req) || countryFromLocale(body.locale) || '';
    if (body.club !== undefined) user.club = cleanText(body.club, 120);
    if (body.division !== undefined) user.division = cleanDivision(body.division);
    if (body.role !== undefined) user.role = cleanRole(body.role);
    user.email = email;
    user.emailCapturedAt = Date.now();
    user.leadSource = user.leadSource || 'demo';
    user.locale = cleanText(body.locale, 32) || user.locale || '';
    user.timeZone = cleanText(body.timezone, 64) || user.timeZone || '';
    const now = Date.now();
    user.lastSeen = now;
    if (!user.firstSeen) user.firstSeen = user.createdAt || now;
    user.demoUsedAt = now;
    user.subscription = { status: 'active', plan: 'demo', startedAt: now, renewsAt: now + DEMO_DAYS * 86400000, endsAt: now + DEMO_DAYS * 86400000, grantedBy: 'demo', demo: true, cancelAtPeriodEnd: false };
    user.request = null;
    user.requestedPlan = '';
    saveJson(SUBS_FILE, subs);
    return sendJson(res, 200, Object.assign(mePayload(user), { demoStarted: true }));
  } catch (e) {
    return sendJson(res, 400, { ok: false, error: e.message || 'Could not start the demo' });
  }
}
if (url.pathname === '/api/access-request' && req.method === 'POST') {
    try {
      if (rateLimit(waitAttempts, 'access:' + requestIp(req), 8, 3600000)) return sendJson(res, 429, { ok: false, error: 'Too many attempts. Try again later.' });
      const body = await readBody(req);
      const request = accessRequest(body, req, res);
      if (request.existing) return sendJson(res, 200, { ok: true, sent: true, message: 'If this email belongs to a Kestrel account, a sign-in link is on its way.' });
      return sendJson(res, 200, Object.assign(request.me, { requested: true, plan: request.plan, email: request.email, url: '/#/account', emailSent: false }));
    } catch (e) {
      return sendJson(res, 400, { ok: false, error: e.message || 'Could not send your request' });
    }
  }
  if (url.pathname === '/api/auth/magic' && req.method === 'POST') {
    try {
      if (rateLimit(magicAttempts, requestIp(req), 6, 3600000)) return sendJson(res, 429, { ok: false, error: 'Too many attempts. Try again later.' });
      const body = await readBody(req);
      const email = cleanEmail(body.email);
      if (!email) return sendJson(res, 400, { ok: false, error: 'Enter a valid email' });
      const user = findUserByEmail(email);
      if (user) sendMagicLink(user, req).catch(function () {});
      return sendJson(res, 200, { ok: true, sent: true, message: 'If this email belongs to a Kestrel account, a sign-in link is on its way.' });
    } catch (e) {
      return sendJson(res, 400, { ok: false, error: 'Could not send the sign-in link' });
    }
  }


  if (url.pathname === '/auth') {
    if (rateLimit(authAttempts, 'auth:' + requestIp(req), 60, 600000)) {
      res.setHeader('Retry-After', '600');
      return sendJson(res, 429, { ok: false, error: 'Too many sign-in attempts. Try again later.' });
    }
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    const raw = url.searchParams.get('token') || '';
    const hash = crypto.createHash('sha256').update(raw).digest('hex');
    const token = authTokens.filter(function (t) { return t.hash === hash && !t.used && t.expiresAt > Date.now(); })[0];
    if (!token) {
      res.writeHead(302, { Location: baseUrl(req) + '/?auth=invalid#/account' });
      return res.end();
    }
    const user = findUserByEmail(token.email);
    if (!user) {
      res.writeHead(302, { Location: baseUrl(req) + '/?auth=invalid#/account' });
      return res.end();
    }
    token.used = true;
    token.usedAt = new Date().toISOString();
    saveJson(AUTH_FILE, authTokens);
    setPrivateCookie(req, res, 'kestrel_uid', user.id, 31536000, 'Lax');
    res.writeHead(302, { Location: baseUrl(req) + '/?auth=ok#/account' });
    return res.end();
  }

  if (url.pathname === '/api/logout' && req.method === 'POST') {
    setPrivateCookie(req, res, 'kestrel_uid', '', 0, 'Lax');
    return sendJson(res, 200, { ok: true });
  }
  if (url.pathname === '/api/admin/login' && req.method === 'POST') {
    try {
      if (!OPS_ENABLED) return sendJson(res, 503, { ok: false, error: 'Owner sign-in is not configured' });
      if (rateLimit(adminAttempts, requestIp(req), 7, 900000)) return sendJson(res, 429, { ok: false, error: 'Too many attempts. Wait 15 minutes.' });
      const body = await readBody(req);
      const supplied = String(body.password || '').slice(0, 200);
      const valid = secureEqual(supplied, OPS_PASSWORD);
      if (!valid) { securityLog('admin-login-failed', req); return sendJson(res, 401, { ok: false, error: 'Incorrect password' }); }
      const expires = issueAdminSession(req, res);
      return sendJson(res, 200, { ok: true, expires: expires });
    } catch (e) { securityLog('admin-login-error', req, e.message); return sendJson(res, 400, { ok: false, error: 'Bad request' }); }
  }
  if (url.pathname === '/api/admin/logout' && req.method === 'POST') {
    setPrivateCookie(req, res, adminCookieName(req), '', 0, 'Strict');
    return sendJson(res, 200, { ok: true });
  }
  if (url.pathname === '/api/admin/me') {
    if (!isAdmin(req)) return sendJson(res, 401, { ok: false, error: 'Owner sign-in required' });
    return sendJson(res, 200, { ok: true, signedIn: true });
  }
  if (url.pathname === '/api/admin/summary') {
    if (!requireAdmin(req, res)) return;
    return sendJson(res, 200, adminSummary());
  }
  if (url.pathname === '/api/admin/waitlist') {
    if (!requireAdmin(req, res)) return;
    const q = cleanText(url.searchParams.get('q'), 100).toLowerCase();
    const platform = url.searchParams.get('platform');
    const status = url.searchParams.get('status');
    const rows = waitlist.filter(function (w) {
      if (platform && platform !== 'all' && w.platform !== platform) return false;
      if (status && status !== 'all' && w.status !== status) return false;
      if (q && (w.email + ' ' + w.name + ' ' + w.country).toLowerCase().indexOf(q) === -1) return false;
      return true;
    }).slice().sort(function (a, b) { return new Date(b.at) - new Date(a.at); });
    return sendJson(res, 200, { ok: true, total: rows.length, rows: rows, seats: opsSettings().betaSeats, counts: { ios: waitlistCount('ios'), android: waitlistCount('android') } });
  }
  if (url.pathname === '/api/admin/invite' && req.method === 'POST') {
    if (!requireAdmin(req, res)) return;
    try {
      const body = await readBody(req);
      const email = cleanEmail(body.email);
      if (!email) return sendJson(res, 400, { ok: false, error: 'Enter a valid email' });
      let entry = waitlist.filter(function (w) { return w.email === email; })[0];
      if (!entry) {
        entry = { id: crypto.randomUUID(), email: email, name: cleanText(body.name, 80), platform: body.platform === 'android' ? 'android' : 'ios', country: '', source: 'owner', status: 'new', at: new Date().toISOString(), createdAt: new Date().toISOString(), invitedAt: null, joinedAt: null, emailStatus: 'pending' };
        waitlist.push(entry);
      }
      const result = await waitlistInvite(entry, body.url, req);
      saveJson(WAIT_FILE, waitlist);
      return sendJson(res, 200, { ok: true, sent: !!(result && result.ok), queued: !!(result && result.queued), error: result && !result.ok ? (result.error || 'Email queued') : '' });
    } catch (e) { return sendJson(res, 400, { ok: false, error: e.message || 'Invite failed' }); }
  }
  if (url.pathname === '/api/admin/grant' && req.method === 'POST') {
    if (!requireAdmin(req, res)) return;
    try {
      const body = await readBody(req);
      const granted = grantAccess(body.email, body.plan, body.name, req);
      await granted.welcome;
      return sendJson(res, 200, { ok: true, member: { email: granted.user.email, plan: subView(granted.user).plan, active: subView(granted.user).active } });
    } catch (e) { return sendJson(res, 400, { ok: false, error: e.message || 'Could not activate member' }); }
  }
  if (url.pathname === '/api/admin/revoke' && req.method === 'POST') {
    if (!requireAdmin(req, res)) return;
    try {
      const body = await readBody(req);
      const user = findUserByEmail(cleanEmail(body.email));
      if (!user) return sendJson(res, 404, { ok: false, error: 'Member not found' });
      user.subscription = Object.assign({}, user.subscription, { status: 'cancelled', endsAt: Date.now() });
      saveJson(SUBS_FILE, subs);
      return sendJson(res, 200, { ok: true });
    } catch (e) { return sendJson(res, 400, { ok: false, error: 'Could not revoke access' }); }
  }
  if (url.pathname === '/api/admin/mark' && req.method === 'POST') {
    if (!requireAdmin(req, res)) return;
    try {
      const body = await readBody(req);
      const email = cleanEmail(body.email);
      const entry = waitlist.filter(function (w) { return w.email === email; })[0];
      if (!entry) return sendJson(res, 404, { ok: false, error: 'Beta request not found' });
      const status = ['new', 'invited', 'joined'].indexOf(body.status) > -1 ? body.status : entry.status;
      entry.status = status;
      if (status === 'joined') entry.joinedAt = new Date().toISOString();
      saveJson(WAIT_FILE, waitlist);
      return sendJson(res, 200, { ok: true });
    } catch (e) { return sendJson(res, 400, { ok: false, error: 'Could not update beta list' }); }
  }
  if (url.pathname === '/api/admin/settings' && req.method === 'POST') {
    if (!requireAdmin(req, res)) return;
    try {
      const body = await readBody(req);
      const settings = saveOpsSettings(body);
      return sendJson(res, 200, { ok: true, settings: settings, emailConfigured: !!RESEND_KEY });
    } catch (e) { return sendJson(res, 400, { ok: false, error: e.message || 'Could not save settings' }); }
  }
  if (url.pathname === '/api/admin/test-email' && req.method === 'POST') {
    if (!requireAdmin(req, res)) return;
    try {
      const settings = opsSettings();
      if (!settings.adminEmail) return sendJson(res, 400, { ok: false, error: 'Add your notification email first' });
      const result = await ownerEmail('Kestrel owner email test', 'Email delivery is working.', '<p>This is a test from your Kestrel owner console.</p><p>New beta requests, payment requests and member activity will arrive at this address.</p>', 'test');
      return sendJson(res, 200, { ok: !!result.ok, queued: !!result.queued, error: result.error || '' });
    } catch (e) { return sendJson(res, 400, { ok: false, error: 'Could not send test email' }); }
  }
  if (url.pathname === '/api/admin/request' && req.method === 'POST') {
    if (!requireAdmin(req, res)) return;
    try {
      const body = await readBody(req);
      if (!Array.isArray(ops.requests)) ops.requests = [];
      const request = ops.requests.filter(function (r) { return r.id === body.id; })[0];
      if (!request) return sendJson(res, 404, { ok: false, error: 'Request not found' });
      request.status = ['new', 'contacted', 'paid', 'closed'].indexOf(body.status) > -1 ? body.status : 'new';
      saveJson(OPS_FILE, ops);
      return sendJson(res, 200, { ok: true });
    } catch (e) { return sendJson(res, 400, { ok: false, error: 'Could not update request' }); }
  }
  if (url.pathname === '/api/admin/export') {
    if (!requireAdmin(req, res)) return;
    const cols = ['email', 'name', 'platform', 'country', 'status', 'at', 'invitedAt', 'source'];
    const csv = [cols.join(',')].concat(waitlist.map(function (w) {
      return cols.map(function (col) {
        let value = String(w[col] == null ? '' : w[col]);
        if (/^[=+\-@\t\r]/.test(value)) value = "'" + value;
        return '"' + value.replace(/"/g, '""') + '"';
      }).join(',');
    })).join('\n');
    res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="kestrel-beta-list.csv"', 'Cache-Control': 'no-store' });
    return res.end('\ufeff' + csv);
  }
  if (url.pathname === '/api/billing/portal' && req.method === 'POST') {
    if (!process.env.STRIPE_SECRET_KEY) return sendJson(res, 400, { ok: false, error: 'Billing is not configured' });
    const user = ensureUser(req, res);
    const customer = user.subscription && user.subscription.stripeCustomer;
    if (!customer) return sendJson(res, 400, { ok: false, error: 'No Stripe customer on this account' });
    try {
      const form = new URLSearchParams();
      form.set('customer', customer);
      form.set('return_url', baseUrl(req) + '/#/account');
      const sr = await fetch('https://api.stripe.com/v1/billing_portal/sessions', {
        method: 'POST', headers: { 'Authorization': 'Bearer ' + process.env.STRIPE_SECRET_KEY, 'Content-Type': 'application/x-www-form-urlencoded' }, body: form.toString()
      });
      const sj = await sr.json();
      if (!sr.ok) return sendJson(res, 502, { ok: false, error: (sj.error && sj.error.message) || 'Stripe error' });
      return sendJson(res, 200, { ok: true, url: sj.url });
    } catch (e) { return sendJson(res, 502, { ok: false, error: 'Could not open billing portal' }); }
  }

  try {
    /* ---------- Paddle billing routes ---------- */
if (url.pathname === '/api/paddle/webhook' && req.method === 'POST') {
if (!PADDLE_SECRET) return sendJson(res, 503, { ok: false, error: 'Paddle webhook secret is not configured' });
let raw = '';
try { raw = await readRawBody(req); } catch (e) { return sendJson(res, 400, { ok: false, error: 'Could not read the notification' }); }
if (!verifyPaddleSignature(raw, req.headers['paddle-signature'])) return sendJson(res, 401, { ok: false, error: 'Invalid signature' });
let event = null;
try { event = JSON.parse(raw); } catch (e) { return sendJson(res, 400, { ok: false, error: 'Invalid JSON' }); }
const seen = String((event && event.event_id) || '');
if (!seen) return sendJson(res, 400, { ok: false, error: 'Missing event id' });
if (!Array.isArray(subs.paddleEvents)) subs.paddleEvents = [];
if (subs.paddleEvents.indexOf(seen) > -1) return sendJson(res, 200, { ok: true, duplicate: true });
try {
const result = await handlePaddleEvent(event);
subs.paddleEvents.push(seen);
if (subs.paddleEvents.length > 1000) subs.paddleEvents = subs.paddleEvents.slice(-1000);
saveJson(SUBS_FILE, subs);
return sendJson(res, 200, Object.assign({ ok: true, event: event.event_type }, result));
} catch (e) {
console.error('Paddle webhook failed (' + (event && event.event_type) + '):', e.message);
return sendJson(res, 500, { ok: false, error: 'Could not apply the notification' });
}
}
if (url.pathname === '/api/paddle/config') {
const us = posterCountry(req);
const user = ensureUser(req, res);
const cu = String(process.env.PADDLE_CLIENT_TOKEN || '').trim();
return sendJson(res, 200, {
ok: true,
enabled: paddleCheckoutReady(),
environment: PADDLE_ENV || null,
test: PADDLE_TEST,
clientToken: cu,
country: us.code || null,
userId: user.id,
plans: PLAN_LIST.map(function (p) { return { plan: p.id, ready: !!paddlePriceId(p.id), priceId: paddlePriceId(p.id) || null }; })
});
}
if (url.pathname === '/api/paddle/checkout' && req.method === 'POST') {
 if (rateLimit(checkoutAttempts, 'paddle-checkout:' + requestIp(req), 8, 3600000)) return sendJson(res, 429, { ok: false, error: 'Too many checkout attempts. Try again later.' });
if (!paddleCheckoutReady()) return sendJson(res, 503, { ok: false, code: 'PAYMENT_SETUP', error: 'Paddle is not configured yet.' });
try {
const user = ensureUser(req, res);
const body = await readBody(req);
const plan = PLANS[body.plan];
if (!plan) return sendJson(res, 400, { ok: false, error: 'Unknown plan' });
if (subView(user).active) return sendJson(res, 409, { ok: false, error: 'This browser already has an active membership' });
if (body.name) user.name = cleanText(body.name, 80);
saveJson(SUBS_FILE, subs);
return sendJson(res, 200, await startPaddleCheckout(user, plan, body.email));
} catch (e) {
return sendJson(res, 502, { ok: false, error: String(e.message || 'Checkout unavailable').slice(0, 200) });
}
}
if (url.pathname === '/api/paddle/confirm' && req.method === 'POST') {
 if (rateLimit(confirmAttempts, 'paddle-confirm:' + requestIp(req), 30, 3600000)) return sendJson(res, 429, { ok: false, error: 'Too many confirmation attempts. Try again later.' });
if (!PADDLE_KEY) return sendJson(res, 400, { ok: false, error: 'Paddle is not configured' });
try {
const user = ensureUser(req, res);
const body = await readBody(req);
const subscriptionId = String(body.subscriptionId || '');
const transactionId = String(body.transactionId || (user.paddleCheckout && user.paddleCheckout.transaction) || '');
if (!/^sub_[a-z\d]{26}$/.test(subscriptionId) && !/^txn_[a-z\d]{26}$/.test(transactionId)) return sendJson(res, 400, { ok: false, error: 'Invalid reference' });
let sub = null;
if (subscriptionId) {
sub = await paddleCall('GET', '/subscriptions/' + encodeURIComponent(subscriptionId));
const owner = escrowByCustomer(sub.customer_id);
if (!owner || owner.userId !== user.id) return sendJson(res, 403, { ok: false, error: 'This subscription belongs to another account' });
} else {
const tx = await paddleCall('GET', '/transactions/' + encodeURIComponent(transactionId));
if (tx.status !== 'completed' && tx.status !== 'paid') return sendJson(res, 402, { ok: false, error: 'Payment is not complete yet' });
const txCustom = tx.custom_data || {};
if (!txCustom.user_id || txCustom.user_id !== user.id) return sendJson(res, 403, { ok: false, error: 'This checkout belongs to another account' });
const owner = escrowByCustomer(tx.customer_id);
if (owner && owner.userId && owner.userId !== user.id) return sendJson(res, 403, { ok: false, error: 'This checkout belongs to another account' });
if (!owner && tx.customer_id) rememberPaddleCustomer(tx.customer_id, Object.assign({ user_id: user.id, email: user.email || '' }, txCustom));
if (tx.subscription_id) sub = await paddleCall('GET', '/subscriptions/' + encodeURIComponent(tx.subscription_id));
}
if (!sub) return sendJson(res, 402, { ok: false, error: 'Payment is still processing' });
const linked = escrowByCustomer(sub.customer_id);
if (!linked || linked.userId !== user.id) return sendJson(res, 403, { ok: false, error: 'This subscription is not linked to this account' });
const applied = applyPaddleSubscription(sub, new Date().toISOString());
return sendJson(res, 200, Object.assign(mePayload(user), { activated: !!(applied && applied.status), paddle: true }));
} catch (e) {
return sendJson(res, 502, { ok: false, error: String(e.message || 'Could not verify the payment').slice(0, 200) });
}
}
if (url.pathname === '/api/paddle/portal' && req.method === 'POST') {
if (!PADDLE_KEY) return sendJson(res, 400, { ok: false, error: 'Paddle is not configured' });
const user = ensureUser(req, res);
const customerId = (user.subscription && user.subscription.paddleCustomer) || paddleCustomerForUser(user.id);
if (!customerId) return sendJson(res, 400, { ok: false, error: 'No Paddle customer on this account' });
try {
const subscriptionIds = paddleSubscriptionsForUser(user.id);
if (!subscriptionIds.length && user.subscription && user.subscription.paddleSubscription) subscriptionIds.push(user.subscription.paddleSubscription);
const session = await paddleCall('POST', '/customers/' + encodeURIComponent(customerId) + '/portal-sessions', { subscription_ids: subscriptionIds });
const overview = session && session.urls && session.urls.general && session.urls.general.overview;
if (!overview) return sendJson(res, 502, { ok: false, error: 'Paddle did not return a portal link' });
return sendJson(res, 200, { ok: true, url: overview });
} catch (e) {
return sendJson(res, 502, { ok: false, error: 'Could not open the Paddle portal' });
}
}
  if (req.method !== 'GET' && req.method !== 'HEAD') return sendJson(res, 405, { ok: false, error: 'Method not allowed' });
await serveStatic(req, res, url.pathname);
  } catch (e) {
    send(res, 500, 'Server error');
  }
});

server.on('clientError', function (err, socket) {
 if (socket && socket.writable) socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
});
process.on('unhandledRejection', function (err) { console.error('[kestrel] unhandled rejection', err && err.message ? err.message : err); });
process.on('uncaughtException', function (err) { console.error('[kestrel] uncaught exception', err && err.stack ? err.stack : err); setTimeout(function () { process.exit(1); }, 100); });
(async function start() {
  await initStore();
  server.listen(PORT, () => {
    console.log('');
    console.log('  KESTREL — Football Intelligence');
    console.log('  ───────────────────────────────');
    console.log('  Local:    http://localhost:' + PORT);
    console.log('  Photos:   cached in assets/img/players');
    console.log('');
  });
})();
