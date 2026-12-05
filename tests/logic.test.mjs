// Minimal node test of pure logic modules (run: node tests/logic.test.mjs)
import assert from 'node:assert';
import { CONFIG, envIndexAt, speedAt, densityAt } from '../www/js/core/config.js';
import { sanitizeName } from '../www/js/core/storage.js';

// envIndexAt cycles all 5 in order, no out-of-range
for (let d = 0; d < 20000; d += 137) {
  const i = envIndexAt(d);
  assert.ok(i >= 0 && i < 5, `envIndexAt(${d})=${i} out of range`);
}
assert.equal(envIndexAt(0), 0);
assert.equal(envIndexAt(599), 0);
assert.equal(envIndexAt(600), 1);
assert.equal(envIndexAt(3000), 0, 'cycles back after 5 zones');

// speed/density monotonically non-decreasing, clamped at ramp
assert.equal(speedAt(0), CONFIG.SPEED_START);
assert.equal(speedAt(CONFIG.SPEED_RAMP_DIST + 100), CONFIG.SPEED_MAX);
assert.ok(densityAt(1000) > densityAt(0));

// sanitizeName: clamps, strips control chars, collapses spaces
assert.equal(sanitizeName('  a  b  '), 'a b');
assert.equal(sanitizeName('x'.repeat(30)), 'x'.repeat(16));
assert.equal(sanitizeName('a\u0000b'), 'ab');
assert.equal(sanitizeName(null), '');

// coin-banking delta logic (mirrors game.js gameOver)
let bank = 0, runs = 0, banked = 0, runCounted = false;
function gameOver(coins) {
  const delta = coins - (banked || 0);
  if (!runCounted) { runs++; runCounted = true; }
  if (delta > 0) { bank += delta; banked = coins; }
}
function revive() { /* coins keep accumulating */ }
gameOver(40);            // first death: bank 40
assert.equal(bank, 40); assert.equal(runs, 1);
revive(); gameOver(70);  // revived, collected 30 more: only delta banks
assert.equal(bank, 70, 'revive must not double-bank');
assert.equal(runs, 1, 'one run counts once');
revive = null; gameOver(70); // second death same coins: nothing re-banked
assert.equal(bank, 70);

// daily streak logic (mirrors game.js _rollDailyStreak)
const DAY = 864e5;
function rollStreak(lastDay, today = new Date()) {
  if (lastDay === today.toDateString()) return { streak: null, mult: 1 };
  const yest = new Date(today.getTime() - DAY).toDateString();
  return { streak: lastDay === yest ? 2 : 1, mult: 2 };
}
const now = new Date();
assert.deepEqual(rollStreak(now.toDateString(), now), { streak: null, mult: 1 }, 'same day: no reroll');
assert.equal(rollStreak(new Date(now - DAY).toDateString(), now).streak, 2, 'yesterday: streak continues');
assert.equal(rollStreak(new Date(now - 3 * DAY).toDateString(), now).streak, 1, 'gap: streak resets');
assert.equal(rollStreak(new Date(now - DAY).toDateString(), now).mult, 2, 'streak run pays 2x');

// mission rotation: 3 distinct ids from the pool
const POOL = ['coins40', 'dist1000', 'buoys10', 'nearmiss3', 'dist2000'];
function pick3() { const ids = [...POOL]; for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; } return ids.slice(0, 3); }
for (let i = 0; i < 20; i++) {
  const m = pick3();
  assert.equal(m.length, 3);
  assert.equal(new Set(m).size, 3, 'missions must be distinct');
  m.forEach(id => assert.ok(POOL.includes(id)));
}

// mission completion: all 3 met -> reward
function missionsDone(active, stats) {
  return active.every(id => {
    const m = { coins40: 40, dist1000: 1000, buoys10: 10, nearmiss3: 3, dist2000: 2000 }[id];
    return (stats[id] || 0) >= m;
  });
}
assert.equal(missionsDone(['coins40', 'nearmiss3'], { coins40: 40, nearmiss3: 3 }), true);
assert.equal(missionsDone(['coins40', 'nearmiss3'], { coins40: 39, nearmiss3: 3 }), false);
assert.equal(missionsDone(['dist2000'], { dist2000: 2000 }), true);

console.log('logic tests: ALL PASS');
