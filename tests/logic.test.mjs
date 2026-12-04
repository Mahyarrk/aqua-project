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

console.log('logic tests: ALL PASS');
