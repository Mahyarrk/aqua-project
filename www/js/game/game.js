/* ============================================================
   AquaRush — Game Controller
   Run state machine: lanes, jump, bubble-dive, hearts, recovery,
   revive, spawn pools, collisions, FX, camera shake, frame loop.
   ============================================================ */

import * as THREE from '../vendor/three.module.js';
import { CONFIG, speedAt, densityAt } from '../core/config.js';
import { World } from './world.js';
import { createBoat, createCoin, createRock, createLog, createBuoy, createFish, createBird, createBubble, createSplashPool, createMagnet, createShieldToken, createBoostPad, createGoldenDuck, createMarker, NightGlow } from './entities.js';
import { Audio } from '../core/audio.js';
import { hapticLight, hapticHit, hapticSuccess } from '../core/haptics.js';
import { flushSoon } from '../core/storage.js';
import { softDot } from './textures.js';

const LANE_X = (i) => (i - (CONFIG.LANES - 1) / 2) * CONFIG.LANE_WIDTH;

export class Game {
  constructor(canvas, profile, ui) {
    this.canvas = canvas;
    this.profile = profile;
    this.ui = ui;
    this.Q = CONFIG.QUALITY[profile.settings.quality] || CONFIG.QUALITY.med;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: this.Q.antialias,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.Q.pixelRatio));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.world = new World(this.renderer, profile.settings.quality);
    this.world.onNightGlow = (n) => NightGlow.setNight(n);
    this.scene = this.world.scene;
    this.camera = this.world.camera;

    this.boat = createBoat();
    this.scene.add(this.boat);
    this.bubble = createBubble();
    this.bubble.visible = false;
    this.boat.add(this.bubble);

    this.splash = createSplashPool(Math.round(14 * this.Q.particles));
    for (const p of this.splash) this.scene.add(p.sprite);

    this.pools = { coin: [], rock: [], log: [], buoy: [], fish: [], bird: [], magnet: [], shield: [], boost: [], gduck: [], marker: [] };
    this.active = [];

    // power-up & extras state
    this.magnetT = 0;
    this.shieldOn = false;
    this.boostT = 0;
    this.slowmoT = 0;
    this.buoysPassed = 0;
    this.nearMisses = 0;
    this.reachedFrost = false;
    this._nextCheckpoint = CONFIG.CHECKPOINT_EVERY;
    this._lastEnvIdx = 0;

    // wake trail: fading foam sprites behind the boat
    this.wake = [];
    const wakeTex = softDot('#eaf8ff');
    for (let i = 0; i < 18; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({
        map: wakeTex, transparent: true, opacity: 0, depthWrite: false,
      }));
      s.visible = false;
      this.scene.add(s);
      this.wake.push({ sprite: s, life: 0 });
    }
    this._wakeTimer = 0;

    if (!this.profile.missions || !this.profile.missions.length) this._pickMissions();

    this.state = 'menu';
    this.reset();
    this._fpsAcc = 0;
    this._fpsFrames = 0;
    this._fps = 60;

    this._clock = new THREE.Clock();
    this._raf = null;
    this._loop = this._loop.bind(this);
  }

  reset() {
    for (const e of this.active) { e.obj.visible = false; this.pools[e.kind].push(e.obj); }
    this.active.length = 0;

    this.distance = 0;
    this.coins = 0;
    this.speed = CONFIG.SPEED_START;
    this.lane = 2;
    this.boatX = LANE_X(2);
    this.boat.position.set(this.boatX, 0, 0);
    this.jumpT = 0;
    this.jumping = false;
    this.diveT = 0;
    this.diving = false;
    this.hearts = CONFIG.MAX_HEARTS;
    this.recoveryLeft = 0;
    this.ghost = 0;
    this.shake = 0;
    this._spawnZ = 40;
    this.world.travel = 0;
    this.world.resetScenery();
    this.world.applyEnvironment(0, true);
    this.bubble.visible = false;
    this.revivedThisRun = false;
    this.bankedCoins = 0;
    this._runCounted = false;
    this.magnetT = 0;
    this.shieldOn = false;
    this.boostT = 0;
    this.slowmoT = 0;
    this.landGrace = 0;
    this.buoysPassed = 0;
    this.nearMisses = 0;
    this.reachedFrost = false;
    this._nextCheckpoint = CONFIG.CHECKPOINT_EVERY;
    this._lastEnvIdx = 0;
    this.coinsMult = 1;
    this.bubble.visible = false;
    this.boat.userData.snowDust.visible = false;
    for (const w of this.wake) { w.life = 0; w.sprite.visible = false; }
  }

  start() {
    this.reset();
    this.state = 'running';
    this._rollDailyStreak();
    this._applyUpgrades();
    this._spawnGhost();
    this.runTime = 0;
    this._laneLog = [{ t: 0, lane: this.lane }];
    Audio.startMusic();
    Audio.startEngine();
    this.ui.show('screen-hud');
    this._clock.getDelta();
    if (!this._raf) this._raf = requestAnimationFrame(this._loop);
  }

  // shop upgrades: magnet duration, max hearts, wake color
  _applyUpgrades() {
    const u = this.profile.upgrades || { magnet: 0, hearts: 0, trail: 0 };
    this.magnetDuration = CONFIG.MAGNET_TIME + u.magnet * 2;
    this.maxHearts = CONFIG.MAX_HEARTS + u.hearts;
    this.hearts = this.maxHearts;
    const trailColor = CONFIG.TRAIL_COLORS[u.trail % CONFIG.TRAIL_COLORS.length];
    for (const w of this.wake) w.sprite.material.color.set(trailColor);
    this.ui.renderHearts(this.maxHearts);
  }

  // ghost rival: translucent boat replays the best run's lane log
  _spawnGhost() {
    const log = this.profile.ghostRun;
    if (!log || log.length < 2) { if (this.ghostBoat) this.ghostBoat.visible = false; return; }
    if (!this.ghostBoat) {
      this.ghostBoat = createBoat();
      this.ghostBoat.traverse((o) => {
        if (o.isMesh || o.isSprite) {
          o.material = o.material.clone();
          o.material.transparent = true;
          o.material.opacity = 0.28;
          o.material.depthWrite = false;
        }
      });
      for (const s of this.ghostBoat.userData.smoke) s.visible = false;
      this.scene.add(this.ghostBoat);
    }
    this.ghostBoat.visible = true;
    this._ghostLog = log;
    this._ghostIdx = 0;
  }

  _updateGhost(dt) {
    if (!this.ghostBoat || !this.ghostBoat.visible) return;
    this.runTime += dt;
    const log = this._ghostLog;
    if (this.runTime >= log[log.length - 1].t) { this.ghostBoat.visible = false; return; }
    while (this._ghostIdx < log.length - 2 && log[this._ghostIdx + 1].t <= this.runTime) this._ghostIdx++;
    const a = log[this._ghostIdx], b = log[Math.min(this._ghostIdx + 1, log.length - 1)];
    const span = Math.max(0.001, b.t - a.t);
    const f = Math.max(0, Math.min(1, (this.runTime - a.t) / span));
    const laneX = LANE_X(a.lane) + (LANE_X(b.lane) - LANE_X(a.lane)) * f;
    this.ghostBoat.position.set(laneX, Math.sin(performance.now() * 0.003) * 0.05, 2.3);
  }

  // daily streak: first run of a day continues/starts the streak and doubles coins
  _rollDailyStreak() {
    const today = new Date().toDateString();
    if (this.profile.lastDay === today) { this.coinsMult = 1; return; }
    const yesterday = new Date(Date.now() - 864e5).toDateString();
    this.profile.streak = this.profile.lastDay === yesterday ? this.profile.streak + 1 : 1;
    this.profile.lastDay = today;
    this.coinsMult = 2;
    this.ui.toast(`Day ${this.profile.streak} streak — 2× coins today!`);
    flushSoon();
    this.ui.refreshMenu();
  }

  // pick 3 random mission ids for the profile
  _pickMissions() {
    const ids = CONFIG.MISSIONS.map(m => m.id);
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [ids[i], ids[j]] = [ids[j], ids[i]];
    }
    this.profile.missions = ids.slice(0, 3);
    flushSoon();
  }

  pause() {
    if (this.state !== 'running') return;
    this.state = 'paused';
    Audio.stopEngine();
    this.ui.showPauseStats(Math.floor(this.distance), this.coins);
    this.ui.show('screen-pause');
  }

  resume() {
    if (this.state !== 'paused') return;
    this.state = 'running';
    Audio.startEngine();
    this.ui.show('screen-hud');
    this._clock.getDelta();
  }

  quitToMenu() {
    const abandoned = this.state === 'running' || this.state === 'paused';
    this.state = 'menu';
    Audio.stopEngine();
    Audio.stopMusic();
    if (abandoned) {
      // a quit is still a run: bank collected coins so nothing is lost
      this._bankCoins();
      if (!this._runCounted) { this.profile.runs++; this._runCounted = true; }
      const score = Math.floor(this.distance);
      if (score > this.profile.bestScore) this.profile.bestScore = score;
      flushSoon();
    }
    this.ui.refreshMenu();
    this.ui.show('screen-menu');
  }

  // bank coins collected since the last bank point (revive/quit share the run)
  _bankCoins() {
    const delta = this.coins - (this.bankedCoins || 0);
    if (delta > 0) {
      this.profile.bank += delta;
      this.profile.totalCoins += delta;
      this.bankedCoins = this.coins;
    }
  }

  gameOver() {
    if (this.state !== 'running') return; // revive re-entry guard
    this.state = 'over';
    Audio.sfx('gameover');
    Audio.stopEngine();
    hapticHit();

    const score = Math.floor(this.distance);
    const wasBest = score > this.profile.bestScore;
    // bank only coins collected since the last bank (revive continues the same run)
    if (!this._runCounted) { this.profile.runs++; this._runCounted = true; }
    this._bankCoins();
    if (wasBest) {
      this.profile.bestScore = score;
      Audio.sfx('newbest');
      hapticSuccess();
    }

    // bank the run: distance into lifetime stats, ghost log on a new best
    this.profile.totalDistance += score;
    this.profile.bestStreakRun = Math.max(this.profile.bestStreakRun || 0, this.profile.streak || 0);
    if (wasBest && this._laneLog && this._laneLog.length > 2) {
      this.profile.ghostRun = this._laneLog;
    }

    const canRevive = !this.revivedThisRun && this.profile.bank >= CONFIG.REVIVE_COST;
    this._checkMissions(score);
    this._checkAchievements(score);
    this.ui.showGameOver(score, this.profile.bestScore, this.coins, wasBest, canRevive, wasBest);
    this.ui.refreshBank();
    this.ui.show('screen-gameover');
  }

  // missions: evaluate per-run stats when a run ends; rotate on full completion
  _checkMissions(score) {
    const stats = { coins40: this.coins, dist1000: score, buoys10: this.buoysPassed, nearmiss3: this.nearMisses, dist2000: score };
    let allDone = true;
    for (const id of this.profile.missions) {
      const m = CONFIG.MISSIONS.find(m => m.id === id);
      if (m && (stats[id] || 0) < m.goal) allDone = false;
    }
    if (!allDone) return;
    this.profile.bank += CONFIG.MISSION_REWARD;
    this._pickMissions();
    this.ui.toast(`Missions complete! +${CONFIG.MISSION_REWARD} 🪙`, 2600);
    this.ui.refreshMenu();
  }

  // achievements: unlock once, toast on the run-end screen
  _checkAchievements(score) {
    const unlocked = (id) => this.profile.achievements.includes(id);
    const earn = (id) => {
      if (unlocked(id)) return;
      this.profile.achievements.push(id);
      const a = CONFIG.ACHIEVEMENTS.find(a => a.id === id);
      if (a) this.ui.toast(`🏆 ${a.text}`, 2600);
    };
    if (this.revivedThisRun) earn('first_revive');
    if (score >= 1000) earn('dist1000');
    if (score >= 2500) earn('dist2500');
    if (this.profile.bank >= 2000) earn('bank2000');
    if (this._nightRun) earn('night');
    if (this.reachedFrost) earn('frost');
    flushSoon();
  }

  // capture the current frame as PNG bytes for the share sheet
  captureFrame() {
    this.renderer.render(this.scene, this.camera);
    return this.renderer.domElement.toDataURL('image/png');
  }

  revive() {
    if (this.revivedThisRun || this.state !== 'over') return;
    if (this.profile.bank < CONFIG.REVIVE_COST) return;
    this.profile.bank -= CONFIG.REVIVE_COST;
    this.revivedThisRun = true;
    this.hearts = CONFIG.MAX_HEARTS;
    this.ghost = CONFIG.REVIVE_GRACE;
    this.recoveryLeft = 0;
    this.state = 'running';
    Audio.sfx('revive');
    hapticSuccess();
    this.ui.refreshBank();
    this.ui.show('screen-hud');
    this._clock.getDelta();
  }

  /* ---------------- entity spawn / recycle ---------------- */
  _take(kind, meters) {
    let obj = this.pools[kind].pop();
    if (!obj) {
      obj = kind === 'coin' ? createCoin()
        : kind === 'rock' ? createRock()
        : kind === 'log' ? createLog()
        : kind === 'buoy' ? createBuoy()
        : kind === 'fish' ? createFish()
        : kind === 'magnet' ? createMagnet()
        : kind === 'shield' ? createShieldToken()
        : kind === 'boost' ? createBoostPad()
        : kind === 'gduck' ? createGoldenDuck()
        : kind === 'marker' ? createMarker(meters)
        : createBird();
      this.scene.add(obj);
    }
    obj.visible = true;
    return obj;
  }

  _spawnAhead() {
    while (this._spawnZ < this.distance + CONFIG.SPAWN_AHEAD) {
      this._spawnRow(this._spawnZ);
      const gap = (1 / densityAt(this.distance)) * (7 + Math.random() * 6);
      this._spawnZ += gap;
    }
    // checkpoint stones every 500 m at the river edge (not pooled: each shows its own distance)
    while (this._nextCheckpoint < this.distance + CONFIG.SPAWN_AHEAD) {
      const side = Math.random() < 0.5 ? -1 : 1;
      const obj = createMarker(this._nextCheckpoint);
      this.scene.add(obj);
      obj.position.set(side * (CONFIG.RIVER_HALF - 0.6), 0, -(this._nextCheckpoint - this.distance));
      this.active.push({ obj, kind: 'marker', lane: -1, z: this._nextCheckpoint, passed: false, phase: 0, startZ: this._nextCheckpoint, dirX: 1 });
      this._nextCheckpoint += CONFIG.CHECKPOINT_EVERY;
    }
  }

  _spawnRow(z) {
    const dist = this.distance;
    const t = Math.min(dist / CONFIG.SPEED_RAMP_DIST, 1);
    const freeLanes = [0, 1, 2, 3, 4];

    // lanes blocked by existing coins from previous rows (their spans)
    const coinBlocked = new Set();
    for (const other of this.active) {
      if (other.kind !== 'coin') continue;
      if (Math.abs(other.z - z) < 4.5) coinBlocked.add(other.lane);
    }
    for (const l of coinBlocked) {
      const idx = freeLanes.indexOf(l);
      if (idx >= 0) freeLanes.splice(idx, 1);
    }

    const placeKind = (kind, lane, zz) => {
      const obj = this._take(kind);
      const e = {
        obj, kind, lane, z: zz, passed: false,
        phase: Math.random() * Math.PI * 2,
        startZ: zz,
        dirX: Math.random() < 0.5 ? -1 : 1,
      };
      obj.position.set(LANE_X(lane), 0, -(zz - dist));
      this.active.push(e);
    };

    // obstacles: 1-3 per row, keep >= 2 free lanes
    let nObs = 1 + Math.floor(Math.random() * (1 + t * 2.2));
    nObs = Math.min(nObs, 3);
    const kinds = ['rock', 'log', 'buoy'];
    for (let i = 0; i < nObs && freeLanes.length > 2; i++) {
      const li = Math.floor(Math.random() * freeLanes.length);
      const lane = freeLanes.splice(li, 1)[0];
      placeKind(kinds[Math.floor(Math.random() * kinds.length)], lane, z);
    }

    // hazards ramp in with difficulty
    if (t > 0.08) {
      const r = Math.random();
      if (r < 0.22 * (0.4 + t) && freeLanes.length > 2) {
        const li = Math.floor(Math.random() * freeLanes.length);
        const lane = freeLanes.splice(li, 1)[0];
        placeKind('fish', lane, z + 13);
      } else if (r < 0.38 * (0.4 + t) && freeLanes.length > 2) {
        const li = Math.floor(Math.random() * freeLanes.length);
        const lane = freeLanes.splice(li, 1)[0];
        placeKind('bird', lane, z);
      }
    }

    // coins: a row of 3-5 in one free lane — the lane must be clear of
    // ALL obstacles/hazards across the coin row's entire z-span, including
    // hazards from previous rows (e.g. fish placed at z+13).
    if (Math.random() < CONFIG.COIN_ROW_CHANCE && freeLanes.length) {
      const n = CONFIG.COIN_ROW_MIN + Math.floor(Math.random() * (CONFIG.COIN_ROW_MAX - CONFIG.COIN_ROW_MIN + 1));
      const span = (n - 1) * 2.2;
      const zEnd = z + span;
      // lanes blocked by any existing obstacle/hazard overlapping [z, zEnd]
      const blocked = new Set();
      for (const other of this.active) {
        if (other.kind === 'coin') continue;
        const oz = other.z;
        if (oz > z - 1.5 && oz < zEnd + 1.5) {
          blocked.add(other.lane);
          // a wobbling bird sweeps ~0.8 wide: block neighbors too
          if (other.kind === 'bird') {
            blocked.add(Math.max(0, other.lane - 1));
            blocked.add(Math.min(CONFIG.LANES - 1, other.lane + 1));
          }
        }
      }
      // candidate lanes: free this row AND not blocked
      const candidates = freeLanes.filter(l => !blocked.has(l));
      if (candidates.length) {
        const lane = candidates[Math.floor(Math.random() * candidates.length)];
        for (let i = 0; i < n; i++) {
          const zz = z + i * 2.2;
          const obj = this._take('coin');
          const e = { obj, kind: 'coin', lane, z: zz, passed: false, phase: Math.random() * Math.PI * 2, startZ: zz, dirX: 1 };
          obj.position.set(LANE_X(lane), 1.1, -(zz - dist));
          this.active.push(e);
        }
      }
    }

    // power-up tokens & the golden duck (rare, only on free lanes)
    if (freeLanes.length) {
      const r = Math.random();
      const pickLane = () => freeLanes[Math.floor(Math.random() * freeLanes.length)];
      if (r < 0.05) this._placeToken('magnet', pickLane(), z);
      else if (r < 0.10) this._placeToken('shield', pickLane(), z);
      else if (r < 0.16) this._placeToken('boost', pickLane(), z);
      else if (r < 0.18) this._placeToken('gduck', pickLane(), z + 5);
    }
  }

  _placeToken(kind, lane, z) {
    const dist = this.distance;
    const obj = this._take(kind);
    const y = kind === 'boost' ? 0 : 1.1;
    obj.position.set(LANE_X(lane), y, -(z - dist));
    this.active.push({
      obj, kind, lane, z, passed: false,
      phase: Math.random() * Math.PI * 2, startZ: z, dirX: 1,
    });
  }

  /* ---------------- actions from input ---------------- */
  action(a) {
    if (this.state !== 'running') return;
    if (a === 'left' || a === 'right') {
      const next = Math.max(0, Math.min(CONFIG.LANES - 1, this.lane + (a === 'left' ? -1 : 1)));
      if (next !== this.lane) {
        this.lane = next;
        this._laneLog && this._laneLog.push({ t: +this.runTime.toFixed(2), lane: this.lane });
        Audio.sfx('swipe');
        hapticLight();
      }
    } else if (a === 'up') {
      if (!this.jumping && !this.diving) {
        this.jumping = true;
        this.jumpT = 0;
        Audio.sfx('jump');
        hapticLight();
        this._burst(this.boat.position, 6, 0.5);
      }
    } else if (a === 'down') {
      if (!this.diving && !this.jumping) {
        this.diving = true;
        this.diveT = 0;
        Audio.sfx('dive');
        hapticLight();
        this._burst(this.boat.position, 8, 0.4);
      }
    }
  }

  /* ---------------- splash fx ---------------- */
  // wake trail: foam puffs peeling off the stern while moving
  _updateWake(dt) {
    const speedNorm = this.state === 'running' ? (this.speed - CONFIG.SPEED_START) / (CONFIG.SPEED_MAX - CONFIG.SPEED_START) : 0.2;
    this._wakeTimer -= dt;
    if (this._wakeTimer <= 0 && (this.state === 'running' || this.state === 'menu')) {
      this._wakeTimer = 0.05 - speedNorm * 0.025;
      let spawned = 0;
      for (const w of this.wake) {
        if (w.life > 0) continue;
        w.life = 1.2;
        w.sprite.visible = true;
        const side = spawned === 0 ? -1 : 1; // alternate sides for a symmetric V
        w.side = side;
        w.sprite.position.set(
          this.boat.position.x + side * (0.34 + Math.random() * 0.12),
          0.08,
          this.boat.position.z + 0.85 + Math.random() * 0.25
        );
        w.seed = Math.random() * 6;
        if (++spawned >= 2) break;
      }
    }
    for (const w of this.wake) {
      if (w.life <= 0) continue;
      w.life -= dt * 1.1;
      if (w.life <= 0) { w.sprite.visible = false; w.sprite.material.opacity = 0; continue; }
      const t = 1 - w.life / 1.2;
      w.sprite.position.z += dt * 2.4;
      w.sprite.position.x += (w.side || 1) * dt * 1.6; // spread outward → V-shaped wake
      const s = 0.3 + t * 1.0;
      w.sprite.scale.set(s, s, 1);
      w.sprite.material.opacity = 0.6 * (1 - t);
    }
  }

  _burst(at, count, spread) {
    for (const p of this.splash) {
      if (p.life > 0) continue;
      p.life = 1;
      p.sprite.visible = true;
      p.sprite.position.set(at.x, at.y + 0.2, at.z);
      p.vel.set(
        (Math.random() - 0.5) * spread * 4,
        1.5 + Math.random() * 2.5,
        (Math.random() - 0.5) * spread * 4
      );
      if (--count <= 0) break;
    }
  }

  _updateFx(dt) {
    for (const p of this.splash) {
      if (p.life <= 0) continue;
      p.life -= dt * 1.6;
      if (p.life <= 0) { p.sprite.visible = false; p.sprite.material.opacity = 0; continue; }
      p.vel.y -= 9.5 * dt;
      p.sprite.position.addScaledVector(p.vel, dt);
      p.sprite.material.opacity = Math.min(0.9, p.life);
      const s = 0.3 + (1 - p.life) * 0.6;
      p.sprite.scale.set(s, s, s);
    }
  }

  /* ---------------- collisions & hits ---------------- */
  _updateEntities(dt) {
    const dist = this.distance;
    for (let i = this.active.length - 1; i >= 0; i--) {
      const e = this.active[i];
      const relZ = -(e.z - dist);
      e.obj.position.z = relZ;

      if (e.kind === 'fish') {
        // leap from 13 ahead to 4 behind so the fish is mid-arc AT the boat
        const prog = Math.max(0, Math.min(1, (13 - (e.z - dist)) / 17));
        const arc = Math.sin(prog * Math.PI);
        e.obj.position.y = -0.6 + arc * CONFIG.FISH_JUMP_HEIGHT;
        e.obj.rotation.x = arc * 0.6;
      } else if (e.kind === 'bird') {
        const t2 = performance.now() * 0.003 + e.phase;
        e.obj.position.y = CONFIG.BIRD_HEIGHT + Math.sin(t2 * 2) * 0.4;
        e.obj.position.x = LANE_X(e.lane) + Math.sin(t2) * 0.8;
        const w = e.obj.userData.wings;
        if (w) {
          w[0].rotation.z = Math.sin(t2 * 6) * 0.7;
          w[1].rotation.z = -Math.sin(t2 * 6) * 0.7;
        }
      } else if (e.kind === 'coin') {
        e.obj.userData.coin.rotation.y += dt * e.obj.userData.spin;
        // magnet: suck the coin INTO the boat — pull x, y and z, then gulp it
        if (this.magnetT > 0 && e.z - dist < CONFIG.MAGNET_RANGE) {
          const pull = Math.min(1, dt * 6);
          e.obj.position.x += (this.boat.position.x - e.obj.position.x) * pull;
          e.obj.position.y += (this.boat.position.y + 0.8 - e.obj.position.y) * pull * 1.4;
          e.z += (dist + 0.2 - e.z) * pull * 1.2; // accelerate its approach
        } else {
          e.obj.position.y = 1.1 + Math.sin(performance.now() * 0.004 + e.phase) * 0.18;
        }
      } else if (e.kind === 'magnet' || e.kind === 'shield') {
        e.obj.rotation.y += dt * e.obj.userData.spin;
        e.obj.position.y = 1.1 + Math.sin(performance.now() * 0.003 + e.phase) * 0.15;
      } else if (e.kind === 'gduck') {
        e.obj.position.y = Math.sin(performance.now() * 0.004 + e.phase) * 0.12;
        e.obj.rotation.y = Math.sin(performance.now() * 0.001) * 0.4;
      }

      if (e.z < dist - CONFIG.DESPAWN_BEHIND) {
        if (e.kind === 'buoy') this.buoysPassed++;
        e.obj.visible = false;
        if (e.kind === 'marker') this.scene.remove(e.obj);
        else this.pools[e.kind].push(e.obj);
        this.active.splice(i, 1);
        continue;
      }

      // near-miss awarded the moment the obstacle slides past the stern
      if (e.closeCall && !e.closeAwarded && relZ > 1.6 && this.state === 'running') {
        e.closeAwarded = true;
        this.nearMisses++;
        this._awardNearMiss();
      }

      if (Math.abs(relZ) < 1.4 && this.state === 'running') {
        const laneOk = Math.abs(e.obj.position.x - this.boat.position.x) < CONFIG.LANE_WIDTH * 0.55;
        const boatY = this.boat.position.y;

        if (e.kind === 'coin') {
          if (laneOk && Math.abs(boatY - e.obj.position.y) < 1.6) {
            this.coins += this.coinsMult;
            Audio.sfx('coin');
            if (this.coins % 10 === 0) hapticLight();
            this._burst(e.obj.position, 3, 0.3);
            e.obj.visible = false;
            this.pools.coin.push(e.obj);
            this.active.splice(i, 1);
            continue;
          }
        } else if (e.kind === 'magnet' || e.kind === 'shield' || e.kind === 'boost' || e.kind === 'gduck') {
          // power-ups: generous pickup, any height
          if (laneOk || (e.kind === 'boost' && Math.abs(e.obj.position.x - this.boat.position.x) < CONFIG.LANE_WIDTH * 0.8)) {
            this._collectPowerup(e.kind);
            this._burst(e.obj.position, 6, 0.5);
            e.obj.visible = false;
            this.pools[e.kind].push(e.obj);
            this.active.splice(i, 1);
            continue;
          }
        } else if (e.kind === 'marker') {
          // checkpoint pass: celebratory chime only once
          if (!e.passed) {
            e.passed = true;
            Audio.sfx('env');
            this.ui.bonus(`${e.z} m`);
          }
        } else {
          let dodged = false;
          if (e.kind === 'fish') {
            if (e.obj.position.y < 0.5) dodged = true;
            if (this.diving) dodged = true;
            // a well-timed jump clears a leaping fish (apex 2.6 vs fish 2.2)
            if (this.jumping && boatY > 1.2) dodged = true;
          } else if (e.kind === 'bird') {
            if (this.diving) dodged = true;
          } else {
            // sticky clear: once above an obstacle during a jump, you've cleared it —
            // the descent must not re-collide with what's already under the stern
            const need = e.kind === 'buoy' ? 2.2 : 0.9;
            if (this.jumping && boatY > need) e.cleared = true;
            if (e.cleared) dodged = true;
            else if (this.landGrace > 0 && e.kind !== 'buoy') dodged = true;
          }
          if (laneOk && !dodged) this._hit(e);
          else if (laneOk && dodged) e.closeCall = true; // near-miss candidate
        }
      }
    }
  }

  // tint the dive/shield bubble (it's a group wrapping the sphere mesh)
  _setBubbleTint(color, opacity) {
    for (const child of this.bubble.children) {
      if (child.material && child.material.color) {
        child.material.color.set(color);
        child.material.opacity = opacity;
      }
    }
  }

  _awardNearMiss() {
    this.slowmoT = CONFIG.NEAR_MISS_SLOWMO;
    this.ui.bonus(`Close! +${CONFIG.NEAR_MISS_POINTS}`);
    this.distance += CONFIG.NEAR_MISS_POINTS; // points ride on the distance score
    Audio.sfx('swipe');
    hapticLight();
  }

  _collectPowerup(kind) {
    if (kind === 'magnet') {
      this.magnetT = this.magnetDuration || CONFIG.MAGNET_TIME;
      this.ui.bonus('Coin Magnet!');
      Audio.sfx('magnet');
    } else if (kind === 'shield') {
      this.shieldOn = true;
      this._setBubbleTint(0x7cd4ff, 0.32);
      this.ui.bonus('Shield!');
      Audio.sfx('shieldup');
    } else if (kind === 'boost') {
      this.boostT = CONFIG.BOOST_TIME;
      this.ghost = Math.max(this.ghost, CONFIG.BOOST_TIME);
      this.ui.bonus('Boost!');
      Audio.sfx('boostup');
    } else if (kind === 'gduck') {
      this.coins += CONFIG.GOLDEN_DUCK_COINS;
      this.ui.bonus(`Golden duck +${CONFIG.GOLDEN_DUCK_COINS}!`);
      Audio.sfx('newbest');
      hapticSuccess();
    }
    hapticLight();
  }

  _hit(e) {
    if (this.ghost > 0 || this.state !== 'running') return;
    // shield absorbs one hit entirely
    if (this.shieldOn) {
      this.shieldOn = false;
      this.bubble.visible = false;
      this._setBubbleTint(0xbfefff, 0.28);
      this.ghost = 1.0;
      this.shake = 0.3;
      Audio.sfx('dive');
      hapticHit();
      return;
    }
    const idx = this.active.indexOf(e);
    if (idx >= 0) {
      e.obj.visible = false;
      this.pools[e.kind].push(e.obj);
      this.active.splice(idx, 1);
    }
    this.hearts--;
    this.shake = 0.5;
    this._burst(this.boat.position, 10, 0.8);
    Audio.sfx('hit');
    hapticHit();
    if (this.hearts <= 0) {
      this.gameOver();
    } else {
      this.ghost = 1.2;
      this.recoveryLeft = CONFIG.RECOVERY_TIME;
    }
  }

  /* ---------------- boat animation ---------------- */
  _updateBoat(dt) {
    const targetX = LANE_X(this.lane);
    this.boatX += (targetX - this.boatX) * Math.min(1, dt * CONFIG.LANE_LERP);
    this.boat.position.x = this.boatX;

    if (this.jumping) {
      this.jumpT += dt / CONFIG.JUMP_TIME;
      if (this.jumpT >= 1) {
        this.jumping = false;
        this.jumpT = 0;
        this.landGrace = 0.12; // brief post-landing grace: don't get hit by what you just cleared
        this.boat.position.y = 0;
        Audio.sfx('surface');
        this._burst(this.boat.position, 5, 0.6);
      } else {
        this.boat.position.y = Math.sin(this.jumpT * Math.PI) * CONFIG.JUMP_HEIGHT;
      }
    }

    if (this.diving) {
      this.diveT += dt / CONFIG.DIVE_TIME;
      if (this.diveT >= 1) {
        this.diving = false;
        this.diveT = 0;
        this.bubble.visible = false;
        this.boat.position.y = 0;
        Audio.sfx('surface');
        this._burst(this.boat.position, 6, 0.6);
      } else {
        const dip = Math.sin(this.diveT * Math.PI);
        this.boat.position.y = -dip * 0.9;
        this.bubble.visible = true;
        this.bubble.scale.setScalar(0.6 + dip * 0.5);
        this.bubble.position.y = 0.4;
      }
    }

    const bob = this.diving ? 0 : Math.sin(performance.now() * 0.003) * 0.06;
    if (!this.jumping && !this.diving) this.boat.position.y = bob;
    // shield bubble rides the boat outside of dives; dive animation owns it while diving
    if (!this.diving) {
      this.bubble.visible = this.shieldOn;
      if (this.shieldOn) {
        this.bubble.scale.setScalar(0.9 + Math.sin(performance.now() * 0.004) * 0.05);
        this.bubble.position.y = 0.4;
      }
    }
    this.boat.rotation.z = Math.sin(performance.now() * 0.0022) * 0.05 + (targetX - this.boatX) * 0.08;
    this.boat.rotation.x = this.jumping ? -this.jumpT * 0.25 : (this.diving ? this.diveT * 0.2 : Math.sin(performance.now() * 0.0017) * 0.03);

    const smoke = this.boat.userData.smoke;
    const now = performance.now() * 0.001;
    for (const s of smoke) {
      const t = (now * 0.5 + s.userData.seed) % 1;
      s.position.set(0.05 * Math.sin(t * 6), 1.75 + t * 1.2, -0.45 + s.userData.seed * 1.26);
      const sc = 0.25 + t * 0.5;
      s.scale.set(sc, sc, 1);
      s.material.opacity = 0.5 * (1 - t);
    }
    const flag = this.boat.userData.flag;
    flag.rotation.y = Math.sin(now * 6) * 0.3;

    // keep the boat framed in EVERY lane: aim the camera at a point between
    // the river center and the boat, then re-aim every frame
    const camTargetX = this.boatX * 0.7;
    this.camera.lookAt(camTargetX, 1.2, -8);
    this.boat.visible = this.ghost > 0 ? (Math.floor(now * 12) % 2 === 0) : true;
  }

  /* ---------------- main loop ---------------- */
  _loop() {
    this._raf = requestAnimationFrame(this._loop);
    const dt = Math.min(this._clock.getDelta(), 0.05);

    this._fpsAcc += dt; this._fpsFrames++;
    if (this._fpsAcc >= 0.5) {
      this._fps = Math.round(this._fpsFrames / this._fpsAcc);
      this._fpsAcc = 0; this._fpsFrames = 0;
      if (this.profile.settings.showFps) this.ui.showFps(this._fps);
    }

    if (this.state === 'running') {
      if (this.slowmoT > 0) this.slowmoT -= dt;
      const sdt = this.slowmoT > 0 ? dt * 0.6 : dt; // near-miss slow-motion blip
      if (this.boostT > 0) this.boostT -= dt;
      if (this.magnetT > 0) this.magnetT -= dt;

      this.speed = speedAt(this.distance) * (this.boostT > 0 ? CONFIG.BOOST_MULT : 1);
      this.distance += this.speed * sdt;

      if (this.recoveryLeft > 0) {
        this.recoveryLeft -= sdt;
        if (this.recoveryLeft <= 0 && this.hearts < CONFIG.MAX_HEARTS) {
          this.hearts = CONFIG.MAX_HEARTS;
          Audio.sfx('heal');
        }
      }
      if (this.ghost > 0) this.ghost -= sdt;
      if (this.landGrace > 0) this.landGrace -= sdt;

      this._spawnAhead();
      this._updateEntities(sdt);
      this._updateBoat(sdt);
      this._updateWake(sdt);
      this._updateGhost(sdt);
      this._updateFx(sdt);

      // sample the lane log every 0.5 s so the ghost stays smooth between turns
      this._laneLogTimer = (this._laneLogTimer || 0) - sdt;
      if (this._laneLogTimer <= 0) {
        this._laneLogTimer = 0.5;
        this._laneLog && this._laneLog.length < 4000 && this._laneLog.push({ t: +this.runTime.toFixed(2), lane: this.lane });
      }

      // heart recovery restores to the upgraded max
      if (this.recoveryLeft > 0) {
        this.recoveryLeft -= sdt;
        if (this.recoveryLeft <= 0 && this.hearts < this.maxHearts) {
          this.hearts = this.maxHearts;
          Audio.sfx('heal');
        }
      }

      // biome side-effects: banner on change, frost boat trim, frost achievement
      if (this.world.envIdx !== this._lastEnvIdx) {
        this._lastEnvIdx = this.world.envIdx;
        this.ui.showBanner(this.world.env.name);
        if (this.world.env.key === 'frost') {
          this.reachedFrost = true;
          this.boat.userData.snowDust.visible = true;
        } else {
          this.boat.userData.snowDust.visible = false;
        }
      }

      Audio.setEngineIntensity(Math.min(1, (this.speed - CONFIG.SPEED_START) / (CONFIG.SPEED_MAX - CONFIG.SPEED_START)));

      this.ui.setHud(this.hearts, this.recoveryLeft > 0, Math.floor(this.distance), this.coins);
    } else {
      this._updateBoat(dt);
      this._updateFx(dt);
      this._updateWake(dt * 0.5);
    }

    // night run achievement flag
    let nightTarget = 0;
    const mode = this.profile.settings.daynight;
    if (mode === 'night') nightTarget = 1;
    else if (mode === 'day') nightTarget = 0;
    else nightTarget = World.nightAmountFromClock();
    this.world.setDayNight(nightTarget, dt);
    Audio.setNight(nightTarget > 0.5);
    this._nightRun = nightTarget > 0.5;

    // river drifts on menu/game-over, freezes during pause
    const worldSpeed = this.state === 'running' ? this.speed
      : (this.state === 'paused' ? 0 : 2.5);
    this.world.update(dt, worldSpeed, this.boatX);

    // pseudo-curvature: the camera sways and rolls with the river's drift,
    // the boat heels slightly against it — the run never feels dead straight
    const driftPhase = Math.sin(this.world.travel * 0.0025);
    const driftRoll = driftPhase * CONFIG.DRIFT_ROLL;
    const driftX = Math.sin(this.world.travel * 0.0018) * CONFIG.DRIFT_AMPLITUDE;

    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt * 1.4);
      this.camera.position.x = driftX + (Math.random() - 0.5) * this.shake * 0.5;
      this.camera.position.y = 4.6 + (Math.random() - 0.5) * this.shake * 0.5;
    } else {
      this.camera.position.x = driftX;
      this.camera.position.y = 4.6;
    }
    this.camera.rotation.z = driftRoll;
    this.boat.rotation.y = -driftRoll * 0.4; // gentle heel into the drift

    this.renderer.render(this.scene, this.camera);
  }

  applySettings(s) {
    if (s.music !== undefined || s.sfx !== undefined) {
      Audio.setVolumes(
        s.music !== undefined ? s.music : this.profile.settings.music,
        s.sfx !== undefined ? s.sfx : this.profile.settings.sfx
      );
    }
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.world.resize(w, h);
  }
}
