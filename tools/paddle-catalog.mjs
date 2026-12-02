#!/usr/bin/env node
/**
 * Kestrel — create the Paddle catalog that matches the live pricing page.
 *
 *   PADDLE_API_KEY="pdl_sdbx_..." node tools/paddle-catalog.mjs --environment sandbox
 *
 * The catalog is intentionally the project catalog, not Paddle's generic example:
 *   Pro   — EUR 19.00 / month, EUR 180.00 / year
 *   Club  — EUR 49.00 / month
 *
 * Products are reused by exact name. Prices are reused by exact description.
 * If a matching price exists with different money terms, the script stops and
 * asks you to archive it first, because changing a price in place can alter what
 * existing subscribers are billed.
 */
import fs from 'node:fs';

const BASES = {
  sandbox: 'https://sandbox-api.paddle.com',
  live: 'https://api.paddle.com'
};

const CATALOG = [
  {
    key: 'pro',
    product: {
      name: 'Kestrel Pro',
      tax_category: 'saas',
      description: 'Kestrel Pro — individual scouting workbench'
    },
    prices: [
      {
        key: 'pro-monthly',
        description: 'Kestrel Pro monthly (EUR 19.00)',
        name: 'Monthly',
        amount: '1900',
        currency: 'EUR',
        interval: 'month'
      },
      {
        key: 'pro-yearly',
        description: 'Kestrel Pro annual (EUR 180.00)',
        name: 'Annual',
        amount: '18000',
        currency: 'EUR',
        interval: 'year'
      }
    ]
  },
  {
    key: 'club',
    product: {
      name: 'Kestrel Club',
      tax_category: 'saas',
      description: 'Kestrel Club — shared recruitment workspace'
    },
    prices: [
      {
        key: 'club-monthly',
        description: 'Kestrel Club monthly (EUR 49.00)',
        name: 'Monthly',
        amount: '4900',
        currency: 'EUR',
        interval: 'month'
      }
    ]
  }
];

function argValue(name) {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : '';
}
function fail(message) {
  console.error('\nERROR: ' + message + '\n');
  process.exit(1);
}
function idOk(prefix, id) {
  return new RegExp('^' + prefix + '_[a-z0-9]{26}$').test(String(id || ''));
}
function priceShape(price) {
  const unit = price.unit_price || {};
  const cycle = price.billing_cycle || {};
  return {
    amount: String(unit.amount || ''),
    currency: String(unit.currency_code || ''),
    interval: String(cycle.interval || ''),
    frequency: Number(cycle.frequency || 1)
  };
}

const envArg = (argValue('--environment') || process.env.PADDLE_ENV || 'sandbox').toLowerCase();
const environment = envArg === 'production' ? 'live' : envArg;
if (!BASES[environment]) fail('Use --environment sandbox, production or live.');
if (environment === 'live' && !process.argv.includes('--confirm-live')) {
  fail('Live is protected. Re-run with --environment live --confirm-live after a sandbox purchase works.');
}
const apiKey = String(process.env.PADDLE_API_KEY || '').trim();
if (!apiKey) fail('Set PADDLE_API_KEY to a Paddle ' + environment + ' API key. Do not paste it into chat.');
const base = String(process.env.PADDLE_API_BASE || '').replace(/\/+$/, '') || BASES[environment];

async function api(path, options = {}) {
  const url = /^https?:\/\//.test(path) ? path : base + path;
  const res = await fetch(url, {
    method: options.method || 'GET',
    headers: {
      Authorization: 'Bearer ' + apiKey,
      'Paddle-Version': '1',
      'Content-Type': 'application/json'
    },
    body: options.body
  });
  const text = await res.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch (e) { body = null; }
  if (!res.ok) {
    const detail = body && body.error && (body.error.detail || body.error.code);
    fail('Paddle ' + res.status + ': ' + (detail || text || res.statusText));
  }
  return body;
}
async function listAll(path) {
  const out = [];
  let next = path;
  while (next) {
    const body = await api(next);
    if (body && Array.isArray(body.data)) out.push.apply(out, body.data);
    next = body && body.meta && body.meta.pagination && body.meta.pagination.next;
  }
  return out;
}

const mapping = {};
const report = { ok: true, environment: environment, products: [] };

for (const entry of CATALOG) {
  const products = await listAll('/products?per_page=200&status=active');
  let product = products.find(function (p) { return p.name === entry.product.name; });
  if (!product) {
    const created = await api('/products', { method: 'POST', body: JSON.stringify(entry.product) });
    product = created && created.data;
    if (!product) fail('Paddle did not return the created product for ' + entry.product.name);
  }
  if (!idOk('pro', product.id)) fail('Unexpected Paddle product ID: ' + product.id);

  const productReport = { plan: entry.key, name: product.name, productId: product.id, prices: [] };
  const prices = await listAll('/prices?per_page=200&product_id=' + encodeURIComponent(product.id));
  for (const item of entry.prices) {
    let price = prices.find(function (p) { return p.description === item.description; });
    if (price) {
      const got = priceShape(price);
      if (got.amount !== item.amount || got.currency !== item.currency || got.interval !== item.interval || got.frequency !== 1) {
        fail('Price "' + item.description + '" exists with different money terms (' + JSON.stringify(got) + '). Archive it in Paddle, then rerun.');
      }
    } else {
      const payload = {
        product_id: product.id,
        description: item.description,
        name: item.name,
        unit_price: { amount: item.amount, currency_code: item.currency },
        billing_cycle: { interval: item.interval, frequency: 1 },
        quantity: { minimum: 1, maximum: 1 }
      };
      const created = await api('/prices', { method: 'POST', body: JSON.stringify(payload) });
      price = created && created.data;
      if (!price) fail('Paddle did not return the created price for ' + item.description);
    }
    if (!idOk('pri', price.id)) fail('Unexpected Paddle price ID: ' + price.id);
    productReport.prices.push({
      key: item.key,
      name: item.name,
      description: item.description,
      amount: item.amount,
      currency: item.currency,
      interval: item.interval,
      priceId: price.id
    });
  }
  report.products.push(productReport);

  if (entry.key === 'pro') {
    productReport.prices.forEach(function (p) {
      if (p.key === 'pro-monthly') mapping.PADDLE_PRICE_PRO_MONTHLY = p.priceId;
      if (p.key === 'pro-yearly') mapping.PADDLE_PRICE_PRO_YEARLY = p.priceId;
    });
  }
  if (entry.key === 'club') {
    productReport.prices.forEach(function (p) {
      if (p.key === 'club-monthly') mapping.PADDLE_PRICE_CLUB_MONTHLY = p.priceId;
    });
  }
}

report.mapping = mapping;
const out = argValue('--out');
if (out) fs.writeFileSync(out, JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report, null, 2));
console.log('\nRender environment mapping:');
Object.keys(mapping).forEach(function (k) { console.log('  ' + k + '=' + mapping[k]); });
