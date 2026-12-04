/* ============================================================
   AquaRush — Game Controller
   Run state machine: lanes, jump, bubble-dive, hearts, recovery,
   revive, spawn pools, collisions, FX, camera shake, frame loop.
   ============================================================ */

import * as THREE from '../vendor/three.module.js';
import { CONFIG, speedAt, densityAt } from '../core/config.js';
import { World } from './world.js';
import { createBoat, createCoin, createRock, createLog, createBuoy, createFish, createBird, createBubble, createSplashPool, NightGlow } from './entities.js';
import { Audio } from '../core/audio.js';
import { hapticLight, hapticHit, hapticSuccess } from '../core/haptics.js';
import { flushSoon } from '../core/storage.js';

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

    this.pools = { coin: [], rock: [], log: [], buoy: [], fish: [], bird: [] };
    this.active = [];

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
  }

  start() {
    this.reset();
    this.state = 'running';
    Audio.startMusic();
    Audio.startEngine();
    this.ui.show('screen-hud');
    this._clock.getDelta();
    if (!this._raf) this._raf = requestAnimationFrame(this._loop);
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

    const canRevive = !this.revivedThisRun && this.profile.bank >= CONFIG.REVIVE_COST;
    this.ui.showGameOver(score, this.profile.bestScore, this.coins, wasBest, canRevive);
    this.ui.refreshBank();
    this.ui.show('screen-gameover');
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
  _take(kind) {
    let obj = this.pools[kind].pop();
    if (!obj) {
      obj = kind === 'coin' ? createCoin()
        : kind === 'rock' ? createRock()
        : kind === 'log' ? createLog()
        : kind === 'buoy' ? createBuoy()
        : kind === 'fish' ? createFish()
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

    // coins: a row of 3-7 in one free lane — the lane must be clear of
    // ALL obstacles/hazards across the coin row's entire z-span, including
    // hazards from previous rows (e.g. fish placed at z+13).
    if (Math.random() < 0.75 && freeLanes.length) {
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
  }

  /* ---------------- actions from input ---------------- */
  action(a) {
    if (this.state !== 'running') return;
    if (a === 'left' || a === 'right') {
      const next = Math.max(0, Math.min(CONFIG.LANES - 1, this.lane + (a === 'left' ? -1 : 1)));
      if (next !== this.lane) {
        this.lane = next;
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
        e.obj.position.y = 1.1 + Math.sin(performance.now() * 0.004 + e.phase) * 0.18;
      }

      if (e.z < dist - CONFIG.DESPAWN_BEHIND) {
        e.obj.visible = false;
        this.pools[e.kind].push(e.obj);
        this.active.splice(i, 1);
        continue;
      }

      if (Math.abs(relZ) < 1.4 && this.state === 'running') {
        const laneOk = Math.abs(e.obj.position.x - this.boat.position.x) < CONFIG.LANE_WIDTH * 0.55;
        const boatY = this.boat.position.y;

        if (e.kind === 'coin') {
          if (laneOk && Math.abs(boatY - e.obj.position.y) < 1.6) {
            this.coins++;
            Audio.sfx('coin');
            if (this.coins % 10 === 0) hapticLight();
            this._burst(e.obj.position, 3, 0.3);
            e.obj.visible = false;
            this.pools.coin.push(e.obj);
            this.active.splice(i, 1);
            continue;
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
            if (this.jumping && boatY > (e.kind === 'buoy' ? 2.2 : 0.9)) dodged = true;
          }
          if (laneOk && !dodged) this._hit(e);
        }
      }
    }
  }

  _hit(e) {
    if (this.ghost > 0 || this.state !== 'running') return;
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
      this.speed = speedAt(this.distance);
      this.distance += this.speed * dt;

      if (this.recoveryLeft > 0) {
        this.recoveryLeft -= dt;
        if (this.recoveryLeft <= 0 && this.hearts < CONFIG.MAX_HEARTS) {
          this.hearts = CONFIG.MAX_HEARTS;
          Audio.sfx('heal');
        }
      }
      if (this.ghost > 0) this.ghost -= dt;

      this._spawnAhead();
      this._updateEntities(dt);
      this._updateBoat(dt);
      this._updateFx(dt);

      Audio.setEngineIntensity((this.speed - CONFIG.SPEED_START) / (CONFIG.SPEED_MAX - CONFIG.SPEED_START));

      this.ui.setHud(this.hearts, this.recoveryLeft > 0, Math.floor(this.distance), this.coins);
    } else {
      this._updateBoat(dt);
      this._updateFx(dt);
    }

    // river drifts on menu/game-over, freezes during pause
    const worldSpeed = this.state === 'running' ? this.speed
      : (this.state === 'paused' ? 0 : 2.5);
    this.world.update(dt, worldSpeed, this.boatX);

    let nightTarget = 0;
    const mode = this.profile.settings.daynight;
    if (mode === 'night') nightTarget = 1;
    else if (mode === 'day') nightTarget = 0;
    else nightTarget = World.nightAmountFromClock();
    this.world.setDayNight(nightTarget, dt);
    Audio.setNight(nightTarget > 0.5);

    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt * 1.4);
      this.camera.position.x = (Math.random() - 0.5) * this.shake * 0.5;
      this.camera.position.y = 4.6 + (Math.random() - 0.5) * this.shake * 0.5;
    } else {
      this.camera.position.x = 0;
      this.camera.position.y = 4.6;
    }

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
