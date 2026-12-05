/* ============================================================
   AquaRush — Procedural Audio Engine
   100% Web Audio API: no audio files, fully offline.
   - Music: looping chord pad + pentatonic plucks + soft perc,
     dreamier & slower at night.
   - SFX: coin, jump, dive, surface, hit, heal, gameover, revive,
     click, swipe, env flourish, newbest.
   - Engine: low boat putter that speeds up with the run.
   ============================================================ */

import { CONFIG } from './config.js';
import { hapticLight } from './haptics.js';

const NOTE = (n) => 440 * Math.pow(2, (n - 69) / 12); // midi -> Hz

// Cute C-major pentatonic, two octaves
const SCALE = [60, 62, 64, 67, 69, 72, 74, 76, 79, 81];
const PROG_DAY = [
  [60, 64, 67, 71], // Cmaj7
  [57, 60, 64, 67], // Am7
  [53, 57, 60, 64], // Fmaj7
  [55, 59, 62, 65], // G7
];
const PROG_NIGHT = [
  [57, 60, 64, 67], // Am7
  [53, 57, 60, 64], // Fmaj7
  [62, 65, 69, 72], // Dm7
  [60, 64, 67, 71], // Cmaj7
];

class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.musicBus = null;
    this.sfxBus = null;
    this.musicVol = 0.7;
    this.sfxVol = 0.9;
    this.playingMusic = false;
    this.night = false;
    this._nextChordAt = 0;
    this._chordIdx = 0;
    this._nextPluckAt = 0;
    this._pluckIdx = 0;
    this._nextPercAt = 0;
    this._nextBassAt = 0;
    this._bassStep = 0;
    this._musicTimer = null;
    this._engineOsc = null;
    this._engineLfo = null;
    this._engineLfoGain = null;
    this._engineGain = null;
  }

  // Must be triggered by a user gesture to unlock audio on mobile
  ensureCtx() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      this.ctx = new AC();
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -18;
      comp.ratio.value = 4;
      comp.connect(this.ctx.destination);
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.9;
      this.master.connect(comp);
      this.musicBus = this.ctx.createGain();
      this.musicBus.gain.value = this.musicVol * CONFIG.MUSIC_GAIN;
      this.musicBus.connect(this.master);
      this.sfxBus = this.ctx.createGain();
      this.sfxBus.gain.value = this.sfxVol * CONFIG.SFX_GAIN;
      this.sfxBus.connect(this.master);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return true;
  }

  setVolumes(music, sfx) {
    this.musicVol = music / 100;
    this.sfxVol = sfx / 100;
    if (this.musicBus) this.musicBus.gain.value = this.musicVol * CONFIG.MUSIC_GAIN;
    if (this.sfxBus) this.sfxBus.gain.value = this.sfxVol * CONFIG.SFX_GAIN;
  }

  setNight(night) { this.night = !!night; }

  // ---------------- MUSIC ----------------
  startMusic() {
    if (!this.ensureCtx() || this.playingMusic) return;
    this.playingMusic = true;
    const now = this.ctx.currentTime;
    this._nextChordAt = now + 0.1;
    this._nextPluckAt = now + 0.6;
    this._nextPercAt = now + 1.2;
    this._nextBassAt = now + 0.2;
    this._bassStep = 0;
    this._chordIdx = 0;
    this._pluckIdx = 0;
    const tick = () => {
      if (!this.playingMusic) return;
      try { this._scheduleMusicWindow(); } catch (e) { /* keep ticking */ }
      this._musicTimer = setTimeout(tick, 120);
    };
    tick();
  }

  stopMusic() {
    this.playingMusic = false;
    clearTimeout(this._musicTimer);
  }

  _scheduleMusicWindow() {
    const now = this.ctx.currentTime;
    const lookahead = 0.6;
    const prog = this.night ? PROG_NIGHT : PROG_DAY;

    // after a background/suspend, cursors can lag far behind: resync instead
    // of scheduling every missed event at once (audio burst + frame hitch)
    for (const k of ['_nextChordAt', '_nextPluckAt', '_nextPercAt', '_nextBassAt']) {
      if (this[k] < now - 1) this[k] = now + 0.05;
    }

    if (this.night) {
      // ---- NIGHT: dreamy & calm ----
      const chordDur = 3.2;
      while (this._nextChordAt < now + lookahead) {
        const t = this._nextChordAt;
        const chord = prog[this._chordIdx % prog.length];
        chord.forEach((midi, i) => this._pad(NOTE(midi), t, chordDur, 0.10 - i * 0.012));
        this._chordIdx++;
        this._nextChordAt += chordDur;
      }
      const pluckStep = 0.55;
      while (this._nextPluckAt < now + lookahead) {
        const t = this._nextPluckAt;
        if ((this._pluckIdx % 4 !== 3) || Math.random() < 0.35) {
          const idx = (this._pluckIdx * 3 + Math.floor(this._pluckIdx / 5)) % SCALE.length;
          this._pluck(NOTE(SCALE[idx]), t, 0.06);
        }
        this._pluckIdx++;
        this._nextPluckAt += pluckStep;
      }
      const percStep = 0.3;
      while (this._nextPercAt < now + lookahead) {
        const t = this._nextPercAt;
        const beat = Math.round(t / percStep);
        if (beat % 2 === 0) this._plop(t, 0.10);
        else if (Math.random() < 0.5) this._shaker(t);
        this._nextPercAt += percStep;
      }
      return;
    }

    // ---- DAY: happy, urgent, full-speed-ahead groove at ~136 BPM ----
    const beat = 0.44;            // quarter note
    const bar = beat * 4;
    const chordDur = bar;          // one chord per bar

    // Chord stabs: short & punchy
    while (this._nextChordAt < now + lookahead) {
      const t = this._nextChordAt;
      const chord = prog[this._chordIdx % prog.length];
      chord.forEach((midi, i) => this._pad(NOTE(midi), t, chordDur * 0.8, 0.08 - i * 0.011));
      this._chordIdx++;
      this._nextChordAt += chordDur;
    }

    // Galloping 8th-note bass ostinato: R R 5 R 8va R 5 R
    const bassPat = [0, 0, 7, 0, 12, 0, 7, 5];
    while (this._nextBassAt < now + lookahead) {
      const t = this._nextBassAt;
      const barIdx = Math.floor(this._bassStep / 8);
      const root = prog[barIdx % prog.length][0] - 24;
      this._bass(NOTE(root + bassPat[this._bassStep % 8]), t);
      this._bassStep++;
      this._nextBassAt += beat / 2;
    }

    // Melody: bright ascending 8th-note runs + grace notes, up an octave
    const pluckStep = beat / 2;
    while (this._nextPluckAt < now + lookahead) {
      const t = this._nextPluckAt;
      const idx = (this._pluckIdx * 2 + Math.floor(this._pluckIdx / 8)) % SCALE.length;
      this._pluck(NOTE(SCALE[idx] + 12), t, 0.10);
      if (this._pluckIdx % 4 === 3) {
        this._pluck(NOTE(SCALE[(idx + 2) % SCALE.length] + 12), t + pluckStep * 0.5, 0.07);
      }
      this._pluckIdx++;
      this._nextPluckAt += pluckStep;
    }

    // Drums: kick on 1 & 3, snare on 2 & 4, hats on the off-8ths
    const percStep = beat / 2;
    while (this._nextPercAt < now + lookahead) {
      const t = this._nextPercAt;
      const s = Math.round(t / percStep) % 8;
      if (s === 0 || s === 4) {
        this._plop(t, 0.22);
        // haptic tick locked to the downbeat (scheduled ahead — delay to beat time)
        const delay = Math.max(0, (t - this.ctx.currentTime) * 1000);
        setTimeout(() => hapticLight(), delay);
      }
      else if (s === 2 || s === 6) this._snare(t);
      else this._hat(t);
      this._nextPercAt += percStep;
    }
  }

  _pad(freq, t, dur, gain) {
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    const f = this.ctx.createBiquadFilter();
    o.type = 'triangle';
    o.frequency.value = freq;
    f.type = 'lowpass';
    f.frequency.value = 900;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(Math.max(gain, 0.02), t + dur * 0.25);
    g.gain.linearRampToValueAtTime(0, t + dur);
    o.connect(f); f.connect(g); g.connect(this.musicBus);
    o.start(t); o.stop(t + dur + 0.05);
  }

  _pluck(freq, t, gain) {
    const o = this.ctx.createOscillator();
    const o2 = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    const g2 = this.ctx.createGain();
    o.type = 'sine'; o.frequency.value = freq;
    o2.type = 'triangle'; o2.frequency.value = freq * 2.01;
    g2.gain.value = 0.3;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
    o.connect(g); o2.connect(g2); g2.connect(g); g.connect(this.musicBus);
    o.start(t); o2.start(t); o.stop(t + 0.55); o2.stop(t + 0.55);
  }

  _plop(t, gain) {
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(160, t);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    o.connect(g); g.connect(this.musicBus);
    o.start(t); o.stop(t + 0.2);
  }

  _bass(freq, t) {
    // bouncy upright-style bass root for the upbeat day groove
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    const f = this.ctx.createBiquadFilter();
    o.type = 'triangle';
    o.frequency.setValueAtTime(freq * 2, t);
    o.frequency.exponentialRampToValueAtTime(freq, t + 0.05);
    f.type = 'lowpass';
    f.frequency.value = 700;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.22, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.38);
    o.connect(f); f.connect(g); g.connect(this.musicBus);
    o.start(t); o.stop(t + 0.4);
  }

  _snare(t) {
    const len = 0.14;
    const buf = this._noiseBuf('s', len, (d, n) => { for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 1.6); });
    const src = this.ctx.createBufferSource();
    const f = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    f.type = 'bandpass';
    f.frequency.value = 1900;
    f.Q.value = 0.9;
    g.gain.value = 0.15;
    src.buffer = buf;
    src.connect(f); f.connect(g); g.connect(this.musicBus);
    src.start(t);
  }

  _hat(t) {
    const buf = this._noiseBuf('h', 0.045, (d, n) => { for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n); });
    const src = this.ctx.createBufferSource();
    const f = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    f.type = 'highpass';
    f.frequency.value = 8000;
    g.gain.value = 0.05;
    src.buffer = buf;
    src.connect(f); f.connect(g); g.connect(this.musicBus);
    src.start(t);
  }

  _shaker(t) {
    const buf = this._noiseBuf('h', 0.08, (d, n) => { for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n); });
    const src = this.ctx.createBufferSource();
    const f = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    f.type = 'highpass'; f.frequency.value = 5200;
    g.gain.value = 0.05;
    src.buffer = buf;
    src.connect(f); f.connect(g); g.connect(this.musicBus);
    src.start(t);
  }

  // noise buffers are allocated once per (type, length) and reused — no per-hit GC
  _noiseBuf(type, dur, fill) {
    this._noiseCache = this._noiseCache || {};
    const key = type;
    if (this._noiseCache[key]) return this._noiseCache[key];
    const buf = this.ctx.createBuffer(1, Math.max(1, Math.floor(this.ctx.sampleRate * dur)), this.ctx.sampleRate);
    fill(buf.getChannelData(0), buf.length);
    this._noiseCache[key] = buf;
    return buf;
  }

  // ---------------- ENGINE (boat putter) ----------------
  startEngine() {
    if (!this.ensureCtx() || this._engineOsc) return;
    this._engineOsc = this.ctx.createOscillator();
    this._engineLfo = this.ctx.createOscillator();
    this._engineLfoGain = this.ctx.createGain();
    this._engineGain = this.ctx.createGain();
    const f = this.ctx.createBiquadFilter();
    this._engineOsc.type = 'sawtooth';
    this._engineOsc.frequency.value = 52;
    this._engineLfo.type = 'sine';
    this._engineLfo.frequency.value = 9;
    this._engineLfoGain.gain.value = 7;
    f.type = 'lowpass';
    f.frequency.value = 240;
    this._engineLfo.connect(this._engineLfoGain);
    this._engineLfoGain.connect(this._engineOsc.frequency);
    this._engineOsc.connect(f);
    f.connect(this._engineGain);
    this._engineGain.gain.value = 0.07;
    this._engineGain.connect(this.master);
    this._engineOsc.start();
    this._engineLfo.start();
  }

  setEngineIntensity(speedNorm) {
    if (!this._engineOsc) return;
    const base = 48 + speedNorm * 26;
    this._engineOsc.frequency.setTargetAtTime(base, this.ctx.currentTime, 0.3);
    this._engineLfo.frequency.setTargetAtTime(7 + speedNorm * 8, this.ctx.currentTime, 0.3);
  }

  stopEngine() {
    if (this._engineOsc) {
      try {
        this._engineGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.1);
        this._engineOsc.stop(this.ctx.currentTime + 0.3);
        this._engineLfo.stop(this.ctx.currentTime + 0.3);
      } catch (e) { /* already stopped */ }
      this._engineOsc = null;
      this._engineLfo = null;
      this._engineGain = null;
    }
  }

  // ---------------- SFX ----------------
  sfx(name) {
    if (!this.ensureCtx()) return;
    const t = this.ctx.currentTime;
    switch (name) {
      case 'coin': this._coin(t); break;
      case 'jump': this._jump(t); break;
      case 'dive': this._dive(t); break;
      case 'surface': this._surface(t); break;
      case 'hit': this._hit(t); break;
      case 'heal': this._heal(t); break;
      case 'gameover': this._gameover(t); break;
      case 'revive': this._revive(t); break;
      case 'click': this._click(t); break;
      case 'swipe': this._swipe(t); break;
      case 'env': this._envFlourish(t); break;
      case 'newbest': this._newbest(t); break;
      case 'magnet': this._magnet(t); break;
      case 'shieldup': this._shieldUp(t); break;
      case 'boostup': this._boostUp(t); break;
    }
  }

  // magnet: quick two-step magnetic pull-up
  _magnet(t) {
    [0, 0.08].forEach((dt, i) => {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'square';
      o.frequency.setValueAtTime(300 + i * 220, t + dt);
      o.frequency.exponentialRampToValueAtTime(700 + i * 250, t + dt + 0.09);
      g.gain.setValueAtTime(0.001, t + dt);
      g.gain.linearRampToValueAtTime(0.09, t + dt + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, t + dt + 0.16);
      o.connect(g); g.connect(this.sfxBus);
      o.start(t + dt); o.stop(t + dt + 0.2);
    });
  }

  // shield: soft major-third chime with a shimmer overtone
  _shieldUp(t) {
    [[72, 0], [76, 0.07], [79, 0.14]].forEach(([m, dt]) => {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'sine';
      o.frequency.value = NOTE(m);
      g.gain.setValueAtTime(0, t + dt);
      g.gain.linearRampToValueAtTime(0.11, t + dt + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + dt + 0.5);
      o.connect(g); g.connect(this.sfxBus);
      o.start(t + dt); o.stop(t + dt + 0.55);
    });
    this._noiseBurst(t, 0.3, 6000, 0.03);
  }

  // boost: rising noise whoosh with a low engine-rev blip
  _boostUp(t) {
    this._noiseBurst(t, 0.45, 500, 0.16, true);
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(70, t);
    o.frequency.exponentialRampToValueAtTime(240, t + 0.4);
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.12, t + 0.08);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 900;
    o.connect(f); f.connect(g); g.connect(this.sfxBus);
    o.start(t); o.stop(t + 0.5);
  }

  _coin(t) {
    const base = NOTE(88 + Math.floor(Math.random() * 3));
    [0, 0.07].forEach((dt, i) => {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'sine';
      o.frequency.value = base * (i ? 1.5 : 1);
      g.gain.setValueAtTime(0, t + dt);
      g.gain.linearRampToValueAtTime(0.11, t + dt + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, t + dt + 0.28);
      o.connect(g); g.connect(this.sfxBus);
      o.start(t + dt); o.stop(t + dt + 0.3);
    });
  }

  _jump(t) {
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(300, t);
    o.frequency.exponentialRampToValueAtTime(880, t + 0.22);
    g.gain.setValueAtTime(0.18, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    o.connect(g); g.connect(this.sfxBus);
    o.start(t); o.stop(t + 0.35);
    this._noiseBurst(t, 0.12, 1200, 0.10);
  }

  _dive(t) {
    [0, 0.09, 0.18].forEach((dt, i) => {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(500 - i * 90, t + dt);
      o.frequency.exponentialRampToValueAtTime(160 - i * 30, t + dt + 0.12);
      g.gain.setValueAtTime(0.14, t + dt);
      g.gain.exponentialRampToValueAtTime(0.001, t + dt + 0.16);
      o.connect(g); g.connect(this.sfxBus);
      o.start(t + dt); o.stop(t + dt + 0.2);
    });
    this._noiseBurst(t, 0.25, 800, 0.12);
  }

  _surface(t) {
    this._noiseBurst(t, 0.2, 900, 0.14);
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(200, t);
    o.frequency.exponentialRampToValueAtTime(600, t + 0.15);
    g.gain.setValueAtTime(0.12, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    o.connect(g); g.connect(this.sfxBus);
    o.start(t); o.stop(t + 0.25);
  }

  _hit(t) {
    this._noiseBurst(t, 0.35, 500, 0.30);
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(180, t);
    o.frequency.exponentialRampToValueAtTime(50, t + 0.3);
    g.gain.setValueAtTime(0.30, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
    o.connect(g); g.connect(this.sfxBus);
    o.start(t); o.stop(t + 0.45);
  }

  _heal(t) {
    [67, 72, 76].forEach((m, i) => {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'sine';
      o.frequency.value = NOTE(m);
      const t0 = t + i * 0.07;
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(0.12, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.35);
      o.connect(g); g.connect(this.sfxBus);
      o.start(t0); o.stop(t0 + 0.4);
    });
  }

  _gameover(t) {
    [72, 67, 64, 60].forEach((m, i) => {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'triangle';
      o.frequency.value = NOTE(m);
      const t0 = t + i * 0.16;
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(0.16, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.5);
      o.connect(g); g.connect(this.sfxBus);
      o.start(t0); o.stop(t0 + 0.55);
    });
  }

  _revive(t) {
    [60, 64, 67, 72, 76].forEach((m, i) => {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'sine';
      o.frequency.value = NOTE(m);
      const t0 = t + i * 0.06;
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(0.15, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.4);
      o.connect(g); g.connect(this.sfxBus);
      o.start(t0); o.stop(t0 + 0.45);
    });
  }

  _click(t) {
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(700, t);
    o.frequency.exponentialRampToValueAtTime(950, t + 0.04);
    g.gain.setValueAtTime(0.10, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    o.connect(g); g.connect(this.sfxBus);
    o.start(t); o.stop(t + 0.1);
  }

  _swipe(t) {
    this._noiseBurst(t, 0.12, 2400, 0.06, true);
  }

  _envFlourish(t) {
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(NOTE(72), t);
    o.frequency.exponentialRampToValueAtTime(NOTE(84), t + 0.5);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.13, t + 0.1);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.6);
    o.connect(g); g.connect(this.sfxBus);
    o.start(t); o.stop(t + 0.65);
  }

  _newbest(t) {
    [72, 76, 79, 84].forEach((m, i) => {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'sine';
      o.frequency.value = NOTE(m);
      const t0 = t + i * 0.1;
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(0.16, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.5);
      o.connect(g); g.connect(this.sfxBus);
      o.start(t0); o.stop(t0 + 0.55);
    });
  }

  _noiseBurst(t, dur, cutoff, gain, sweep) {
    const buf = this.ctx.createBuffer(1, Math.max(1, Math.floor(this.ctx.sampleRate * dur)), this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    const src = this.ctx.createBufferSource();
    const f = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(cutoff, t);
    if (sweep) f.frequency.exponentialRampToValueAtTime(Math.max(cutoff * 0.4, 40), t + dur);
    f.Q.value = 1.1;
    g.gain.value = gain;
    src.buffer = buf;
    src.connect(f); f.connect(g); g.connect(this.sfxBus);
    src.start(t);
  }
}

export const Audio = new AudioEngine();
