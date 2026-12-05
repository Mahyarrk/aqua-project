/* ============================================================
   AquaRush — UI Controller
   Screen switching, settings bindings, toasts, HUD updates.
   Pure DOM — liquid glass lives in glass.css.
   ============================================================ */

import { Audio } from '../core/audio.js';
import { hapticLight } from '../core/haptics.js';
import { sanitizeName, flushSoon } from '../core/storage.js';
import { CONFIG } from '../core/config.js';

const $ = (id) => document.getElementById(id);

const SCREENS = ['screen-onboard', 'screen-menu', 'screen-settings', 'screen-hud', 'screen-pause', 'screen-gameover'];

export class UI {
  constructor(profile, callbacks) {
    this.profile = profile;
    this.cb = callbacks; // {startRun, resume, restart, quit, revive, pause, applySettings, setName, resetProfile, shareRun}
    this.toastTimer = null;
    this._confirmReset = false;
    this._lastHud = '';
    this._bannerTimer = null;
    this._bonusTimer = null;
    this._bind();
  }

  show(id) {
    for (const s of SCREENS) $(s).classList.toggle('hidden', s !== id);
  }

  toast(msg, ms = 1800) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.remove('hidden');
    requestAnimationFrame(() => t.classList.add('show'));
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      t.classList.remove('show');
      setTimeout(() => t.classList.add('hidden'), 350);
    }, ms);
  }

  _bind() {
    // --- onboarding ---
    $('onboard-start').addEventListener('click', () => {
      const name = sanitizeName($('onboard-name').value);
      if (!name) { this.toast('Give yourself a name, captain!'); return; }
      Audio.sfx('click');
      hapticLight();
      this.profile.name = name;
      flushSoon();
      this.cb.setName && this.cb.setName(name);
      this.refreshMenu();
      this.show('screen-menu');
    });

    // --- menu ---
    $('btn-play').addEventListener('click', () => { Audio.sfx('click'); hapticLight(); this.cb.startRun(); });
    $('btn-settings').addEventListener('click', () => { Audio.sfx('click'); this.show('screen-settings'); });

    // --- settings ---
    $('set-back').addEventListener('click', () => {
      Audio.sfx('click');
      this.show(this.profile.name ? 'screen-menu' : 'screen-onboard');
    });

    const bindSlider = (id, key, apply) => {
      const el = $(id);
      el.value = this.profile.settings[key];
      el.addEventListener('input', () => {
        this.profile.settings[key] = parseInt(el.value, 10);
        apply && apply(parseInt(el.value, 10));
        flushSoon();
      });
    };
    const bindToggle = (id, key, apply) => {
      const el = $(id);
      el.checked = this.profile.settings[key];
      el.addEventListener('change', () => {
        this.profile.settings[key] = el.checked;
        Audio.sfx('click');
        apply && apply(el.checked);
        flushSoon();
      });
    };
    const bindSegment = (id, key, apply) => {
      const wrap = $(id);
      const sync = () => {
        for (const b of wrap.querySelectorAll('button'))
          b.classList.toggle('active', b.dataset.val === this.profile.settings[key]);
      };
      sync();
      wrap.addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        this.profile.settings[key] = b.dataset.val;
        Audio.sfx('click');
        sync();
        apply && apply(b.dataset.val);
        flushSoon();
      });
    };

    bindSlider('set-music', 'music', (v) => this.cb.applySettings({ music: v }));
    bindSlider('set-sfx', 'sfx', (v) => this.cb.applySettings({ sfx: v }));
    bindSlider('set-sensitivity', 'sensitivity', (v) => this.cb.applySettings({ sensitivity: v }));
    bindToggle('set-haptics', 'haptics', (v) => this.cb.applySettings({ haptics: v }));
    bindToggle('set-fps', 'showFps', (v) => {
      $('hud-fps').hidden = !v;
      this.cb.applySettings({ showFps: v });
    });
    bindSegment('set-quality', 'quality', (v) => {
      this.cb.applySettings({ quality: v });
      this.toast('Graphics applied on next app start');
    });
    bindSegment('set-daynight', 'daynight', (v) => this.cb.applySettings({ daynight: v }));

    $('set-reset').addEventListener('click', async () => {
      if (this._confirmReset) {
        this._confirmReset = false;
        try {
          await this.cb.resetProfile();
        } catch (e) {
          this.toast('Reset failed — try again');
          return;
        }
        this.toast('Profile wiped. Fresh waters!');
        this.show('screen-onboard');
      } else {
        this._confirmReset = true;
        this.toast('Tap again to confirm reset', 2500);
        setTimeout(() => (this._confirmReset = false), 2600);
      }
    });

    // --- pause ---
    $('btn-pause').addEventListener('click', () => { Audio.sfx('click'); this.cb.pause(); });
    $('btn-resume').addEventListener('click', () => { Audio.sfx('click'); this.cb.resume(); });
    $('btn-restart').addEventListener('click', () => { Audio.sfx('click'); this.cb.restart(); });
    $('btn-quit').addEventListener('click', () => { Audio.sfx('click'); this.cb.quit(); });

    // --- game over ---
    $('btn-revive').addEventListener('click', () => { Audio.sfx('click'); this.cb.revive(); });
    $('btn-again').addEventListener('click', () => { Audio.sfx('click'); this.cb.restart(); });
    $('btn-gmenu').addEventListener('click', () => { Audio.sfx('click'); this.cb.quit(); });
    $('btn-share').addEventListener('click', () => { Audio.sfx('click'); this.cb.shareRun && this.cb.shareRun(); });
  }

  refreshMenu() {
    $('menu-profile').textContent = '\u2693 ' + (this.profile.name || 'Captain');
    $('menu-best').textContent = this.profile.bestScore;
    $('menu-bank').textContent = this.profile.bank;
    // daily streak flame
    const streak = $('menu-streak');
    if (this.profile.streak >= 2) {
      streak.hidden = false;
      streak.textContent = `\ud83d\udd25 ${this.profile.streak}`;
    } else streak.hidden = true;
    // active missions line
    const texts = (this.profile.missions || [])
      .map(id => (CONFIG.MISSIONS.find(m => m.id === id) || {}).text || '')
      .filter(Boolean);
    $('menu-missions').textContent = texts.length ? '\ud83c\udfaf ' + texts.join(' \u00b7 ') : '';
  }

  // floating bonus text in the HUD (near-misses, power-ups, checkpoints)
  bonus(text, ms = 1100) {
    const el = $('hud-bonus');
    if (!el) return;
    el.textContent = text;
    el.classList.remove('pop');
    void el.offsetWidth; // restart the animation
    el.classList.add('pop');
    clearTimeout(this._bonusTimer);
    this._bonusTimer = setTimeout(() => el.classList.remove('pop'), ms);
  }

  // biome transition banner sliding in over the HUD
  showBanner(text, ms = 2200) {
    const el = $('hud-banner');
    if (!el) return;
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(this._bannerTimer);
    this._bannerTimer = setTimeout(() => el.classList.remove('show'), ms);
  }

  shareSupported() {
    return !!(navigator.canShare || navigator.share);
  }

  // share a screenshot of the best run (must be called from a user gesture)
  async captureShare(game) {
    try {
      const dataUrl = game.captureFrame();
      const blob = await (await fetch(dataUrl)).blob();
      const file = new File([blob], 'aquarush-best.png', { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: 'AquaRush', text: `New best: ${game.profile.bestScore} m!` });
      } else if (navigator.share) {
        await navigator.share({ title: 'AquaRush', text: `New best: ${game.profile.bestScore} m!` });
      } else {
        this.toast('Sharing not supported here');
      }
    } catch (e) {
      if (e && e.name !== 'AbortError') this.toast('Could not share');
    }
  }

  // re-read profile into all settings controls (after profile reset)
  syncSettings() {
    const s = this.profile.settings;
    $('set-music').value = s.music;
    $('set-sfx').value = s.sfx;
    $('set-sensitivity').value = s.sensitivity;
    $('set-haptics').checked = s.haptics;
    $('set-fps').checked = s.showFps;
    $('hud-fps').hidden = !s.showFps;
    for (const [id, key] of [['set-quality', 'quality'], ['set-daynight', 'daynight']]) {
      for (const b of $(id).querySelectorAll('button'))
        b.classList.toggle('active', b.dataset.val === s[key]);
    }
  }

  updateClock(str) { $('menu-clock').textContent = str; }

  /* --- HUD --- */
  setHud(hearts, recovery, score, coins) {
    // skip DOM writes when nothing visible changed (called every frame)
    const sig = hearts + '|' + recovery + '|' + score + '|' + coins;
    if (sig === this._lastHud) return;
    this._lastHud = sig;
    const hs = $('hud-hearts').querySelectorAll('.heart');
    hs.forEach((h, i) => {
      h.classList.toggle('heart-full', i < hearts);
      h.classList.toggle('heart-empty', i >= hearts);
    });
    $('hud-recovery').hidden = !recovery;
    $('hud-score').innerHTML = score + '<span class="hud-sub">m</span>';
    $('hud-coins').textContent = coins;
  }

  showFps(fps) {
    const el = $('hud-fps');
    if (!el.hidden) el.textContent = fps + ' fps';
  }

  showGameOver(score, best, coins, newBest, reviveAvailable, showShare) {
    $('over-score').textContent = score;
    $('over-best').textContent = best;
    $('over-coins').textContent = coins;
    $('over-newbest').classList.toggle('hidden', !newBest);
    const btn = $('btn-revive');
    btn.disabled = !reviveAvailable;
    btn.style.opacity = reviveAvailable ? '1' : '0.45';
    btn.textContent = reviveAvailable
      ? `Revive \u00b7 ${CONFIG.REVIVE_COST} \ud83e\ude99`
      : `Need ${CONFIG.REVIVE_COST} \ud83e\ude99 to revive`;
    const share = $('btn-share');
    share.hidden = !(showShare && this.shareSupported());
  }

  showPauseStats(score, coins) {
    $('pause-stats').textContent = score + ' m \u2022 ' + coins + ' coins';
  }

  refreshBank() { $('menu-bank').textContent = this.profile.bank; }
}
