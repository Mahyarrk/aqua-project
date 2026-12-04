# Tests

## Logic tests (no browser needed)

```bash
node tests/logic.test.mjs
```

Pure-logic checks that run in plain Node: environment cycling, speed/density
curves, name sanitization, and the coin-banking rules (revive must not
double-bank, one run counts once).

## Runtime verification (headless browser)

Requires Playwright + Chromium (not a repo dependency — install separately):

```bash
npm i playwright && npx playwright install chromium
node <path-to>/verify.mjs http://localhost:8081/index.html
```

Boots the real game headless (SwiftShader WebGL), plays it with scripted
keyboard input, and asserts via the `window.__game` debug hook:

- scenery objects always sit ahead of the boat and never leak runaway z values
  (regression test for the scenery coordinate bug)
- entities (coins/obstacles/hazards) spawn and flow during a run
- a longer soak with steering stays error-free

CI (`.github/workflows/ci.yml`) runs the syntax checks and logic tests on
every push; the runtime test is run manually before releases.
