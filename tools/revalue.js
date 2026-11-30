/* ==========================================================================
   KESTREL — anchored model-value recalibration
   Recomputes kv / surplus / value-gap tags across the baked player chunks.
   Usage: node tools/revalue.js [--write]
   ========================================================================== */
'use strict';
const fs = require('fs');
const path = require('path');
const dir = path.join(__dirname, '..', 'assets', 'js', 'data');
const write = process.argv.includes('--write');

function ageFactor(age) {
  if (age <= 20) return 1.10;
  if (age <= 23) return 1.06;
  if (age <= 26) return 1.00;
  if (age <= 29) return 0.93;
  if (age <= 31) return 0.84;
  if (age <= 33) return 0.72;
  return 0.60;
}

function modelValue(p) {
  const q = Math.max(0, Math.min(1, (p.ks - 50) / 49));
  const perf = Math.pow(q, 3);
  const market = p.val > 0 ? p.val : Math.max(0.5, perf * 38);
  const raw = market * (0.70 + 0.45 * q) * ageFactor(p.age || 25) + perf * 9;
  return Math.round(Math.max(0.5, Math.min(300, raw)));
}

const stats = { total: 0, min: Infinity, max: -Infinity, sum: 0, surplusMin: Infinity, surplusMax: -Infinity };
const samples = [];

for (let i = 0; i < 8; i++) {
  const file = path.join(dir, 'chunk_' + i + '.js');
  const txt = fs.readFileSync(file, 'utf8');
  const a = txt.indexOf('concat(');
  const b = txt.lastIndexOf(');');
  if (a < 0 || b < 0) throw new Error('Unexpected chunk format: ' + file);
  const players = JSON.parse(txt.slice(a + 7, b));
  for (const p of players) {
    const kv = modelValue(p);
    p.kv = kv;
    p.surplus = Math.round((kv - (p.val || kv)) * 10) / 10;
    if (Array.isArray(p.tags)) {
      const tags = p.tags.filter(t => t !== 'Value gap');
      if (p.surplus > 18) tags.unshift('Value gap');
      p.tags = tags.slice(0, 4);
    }
    stats.total++;
    stats.min = Math.min(stats.min, kv);
    stats.max = Math.max(stats.max, kv);
    stats.sum += kv;
    stats.surplusMin = Math.min(stats.surplusMin, p.surplus);
    stats.surplusMax = Math.max(stats.surplusMax, p.surplus);
    if (samples.length < 8 && p.val > 0 && p.ks >= 94) samples.push({ n: p.n, age: p.age, ks: p.ks, val: p.val, kv: p.kv, surplus: p.surplus });
  }
  if (write) fs.writeFileSync(file, 'window.KDB.players=window.KDB.players.concat(' + JSON.stringify(players) + ');\n');
}

console.log('players', stats.total);
console.log('model value €m: min', stats.min, 'max', stats.max, 'avg', Math.round(stats.sum / stats.total));
console.log('surplus €m: min', stats.surplusMin, 'max', stats.surplusMax);
console.log('samples', JSON.stringify(samples, null, 2));
console.log(write ? 'chunks rewritten' : 'dry run — pass --write to update chunks');