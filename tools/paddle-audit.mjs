#!/usr/bin/env node
/* Read-only Paddle go-live audit. Never creates, changes or deletes anything.
Usage: PADDLE_ENV=sandbox|production PADDLE_API_KEY=... node tools/paddle-audit.mjs
Requires the same PADDLE_CLIENT_TOKEN and PADDLE_PRICE_* variables the server uses. */
import process from 'node:process';

const env = (name) => String(process.env[name] || '').trim();
const target = env('PADDLE_ENV').toLowerCase();
const problems = [];
const passes = [];
const check = (ok, detail) => (ok ? passes : problems).push(detail);

const EXPECTED = [
  { key: 'PADDLE_PRICE_PRO_MONTHLY', amount: 1900, interval: 'month', label: 'Pro monthly' },
  { key: 'PADDLE_PRICE_PRO_YEARLY', amount: 18000, interval: 'year', label: 'Pro annual' },
  { key: 'PADDLE_PRICE_CLUB_MONTHLY', amount: 4900, interval: 'month', label: 'Club monthly' }
];

if (!['sandbox', 'production'].includes(target)) problems.push('PADDLE_ENV must be sandbox or production.');
const key = env('PADDLE_API_KEY');
const expectedPrefix = target === 'sandbox' ? 'pdl_sdbx_apikey_' : 'pdl_live_apikey_';
check(key.startsWith(expectedPrefix), 'PADDLE_API_KEY matches ' + target + ' prefix.');
const token = env('PADDLE_CLIENT_TOKEN');
check(token.startsWith(target === 'sandbox' ? 'test_' : 'live_'), 'PADDLE_CLIENT_TOKEN matches ' + target + ' prefix.');
check(env('PADDLE_WEBHOOK_SECRET').startsWith('pdl_ntfset_'), 'PADDLE_WEBHOOK_SECRET is a notification signing secret.');
check(/^https:\/\//.test(env('PUBLIC_URL')), 'PUBLIC_URL is an absolute https URL.');

const base = env('PADDLE_API_BASE') || (target === 'sandbox' ? 'https://sandbox-api.paddle.com' : 'https://api.paddle.com');
const api = async (path) => {
  const res = await fetch(base + path, { headers: { Authorization: 'Bearer ' + key, 'Paddle-Version': '1' } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(path + ' -> HTTP ' + res.status + ' ' + ((body.error && body.error.detail) || ''));
  return body.data;
};

if (key.startsWith(expectedPrefix) && ['sandbox', 'production'].includes(target)) {
  try {
    const prices = await api('/prices?status=active&per_page=200');
    const byId = new Map(prices.map((p) => [p.id, p]));
    for (const want of EXPECTED) {
      const id = env(want.key);
      check(/^pri_[a-z\d]{26}$/.test(id), want.key + ' is a Paddle price ID.');
      const price = byId.get(id);
      check(!!price, want.label + ' exists and is active.');
      if (price) {
        check(price.unit_price && price.unit_price.currency_code === 'EUR', want.label + ' is priced in EUR.');
        check(price.unit_price && String(price.unit_price.amount) === String(want.amount), want.label + ' is ' + want.amount + ' minor units.');
        check(price.billing_cycle && price.billing_cycle.interval === want.interval, want.label + ' bills ' + want.interval + 'ly.');
      }
    }
  } catch (err) { problems.push('Catalog read failed: ' + err.message); }

  try {
    const destinations = await api('/notification-settings');
    const wanted = env('PUBLIC_URL').replace(/\/$/, '') + '/api/paddle/webhook';
    const found = destinations.find((d) => d.destination === wanted && d.active !== false);
    check(!!found, 'Active webhook destination points at ' + wanted + '.');
    if (found) {
      const events = (found.subscribed_events || []).map((e) => (typeof e === 'string' ? e : e && e.name)).filter(Boolean);
      for (const ev of ['transaction.completed', 'subscription.created', 'subscription.updated', 'subscription.canceled', 'customer.created', 'customer.updated']) {
        check(events.includes(ev), 'Destination subscribes to ' + ev + '.');
      }
    }
  } catch (err) { problems.push('Notification destination read failed: ' + err.message); }

  try {
    const settings = await api('/settings/checkout-url');
    const url = settings && settings.default_url;
    check(!!url && !/localhost|127\.0\.0\.1/.test(url), 'Default payment link is set to an owner-domain URL.');
  } catch (err) { problems.push('Default payment link read failed: ' + err.message); }

  if (target === 'production') {
    try {
      const domains = await api('/checkout-domains');
      const host = new URL(env('PUBLIC_URL')).hostname;
      const domain = domains.find((d) => d.domain === host);
      check(!!domain && domain.status === 'approved', 'Checkout domain ' + host + ' is approved for live checkout.');
    } catch (err) { problems.push('Checkout domain read failed: ' + err.message); }
  }
}

for (const line of passes) console.log('PASS  ' + line);
for (const line of problems) console.log('FAIL  ' + line);
console.log('');
console.log(passes.length + ' passed, ' + problems.length + ' failed (' + (target || 'no environment') + ').');
if (problems.length) process.exit(1);
