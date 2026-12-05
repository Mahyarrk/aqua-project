/* ============================================================
   AquaRush — Entry Point
   Boot sequence: storage → profile (create on first launch) →
   UI → Game → Input. Resize handling, clock chip, persistence.
   ============================================================ */

import { initStorage, loadProfile, saveProfile, wipeProfile, setCache, saveNow, flushSoon, DEFAULT_PROFILE } from './core/storage.js';
import { initHaptics, setHapticsEnabled } from './core/haptics.js';
import { Audio } from './core/audio.js';
import { UI } from './ui/ui.js';
import { Game } from './game/game.js';
import { Input } from './game/input.js';
import { CONFIG } from './core/config.js';
import { hapticLight } from './core/haptics.js';

async function boot() {
  await initStorage();
  initHaptics();

  // load or create the single profile
  let profile = await loadProfile();
  if (!profile) {
    profile = JSON.parse(JSON.stringify(DEFAULT_PROFILE));
    await saveProfile(profile);
  }
  setCache(profile);

  const canvas = document.getElementById('game-canvas');

  // UI with all callbacks wired (game/input defined below, closures are fine)
  const ui = new UI(profile, {
    startRun: () => game.start(),
    pause: () => game.pause(),
    resume: () => game.resume(),
    restart: () => game.start(),
    quit: () => game.quitToMenu(),
    revive: () => game.revive(),
    shareRun: () => ui.captureShare(game),
    buy: (id) => {
      const item = CONFIG.SHOP.find(s => s.id === id);
      const lvl = profile.upgrades[id] || 0;
      if (!item || lvl >= item.costs.length) return;
      const cost = item.costs[lvl];
      if (profile.bank < cost) { ui.toast('Not enough coins'); return; }
      profile.bank -= cost;
      profile.upgrades[id] = lvl + 1;
      flushSoon();
      Audio.sfx('newbest');
      hapticLight();
      ui.renderShop();
    },
    applySettings: (s) => {
      if (s.haptics !== undefined) setHapticsEnabled(s.haptics);
      if (s.sensitivity !== undefined) input.setSensitivity(s.sensitivity);
      game.applySettings(s);
      flushSoon();
    },
    resetProfile: async () => {
      const fresh = await wipeProfile();
      setCache(fresh);
      Object.assign(profile, fresh);
      ui.refreshMenu();
      ui.syncSettings();
      setHapticsEnabled(fresh.settings.haptics);
      input.setSensitivity(fresh.settings.sensitivity);
      Audio.setVolumes(fresh.settings.music, fresh.settings.sfx);
      Audio.setNight(false);
    },
  });

  // Game + Input
  const game = new Game(canvas, profile, ui);
  const input = new Input(canvas, (a) => game.action(a));
  input.setSensitivity(profile.settings.sensitivity);
  setHapticsEnabled(profile.settings.haptics);
  Audio.setVolumes(profile.settings.music, profile.settings.sfx);
  ui.syncSettings(); // apply persisted settings to controls + HUD (e.g. showFps)

  // initial screen
  ui.refreshMenu();
  ui.show(profile.name ? 'screen-menu' : 'screen-onboard');

  // resize handling (portrait app)
  const onResize = () => game.resize();
  window.addEventListener('resize', onResize);
  window.addEventListener('orientationchange', () => setTimeout(onResize, 250));
  onResize();

  // clock chip on the menu
  const tickClock = () => {
    const d = new Date();
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    ui.updateClock(`🕐 ${hh}:${mm}`);
  };
  tickClock();
  setInterval(tickClock, 30000);

  // start the render loop (menu shows the river flowing behind the glass)
  game._loop();

  // persistence: changes flush via flushSoon(); save on app background/close
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) saveNow();
  });

  // unlock Web Audio on first touch (mobile autoplay policy)
  const unlock = () => {
    Audio.ensureCtx();
  };
  window.addEventListener('touchstart', unlock, { once: true });
  window.addEventListener('mousedown', unlock, { once: true });

  console.log('AquaRush ready. Fair seas, ' + (profile.name || 'Captain') + '!');
  window.__game = game; // dev/test hook: runtime probes and smoke tests
}

boot().catch((err) => {
  console.error('Boot failed:', err);
  const t = document.getElementById('toast');
  if (t) {
    t.textContent = 'Something went wrong - restart the app';
    t.classList.remove('hidden');
    t.classList.add('show');
  }
});
