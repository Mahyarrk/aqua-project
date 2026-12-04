/* ============================================================
   AquaRush — World Module (v2: rich scenery)
   Scene, camera rig, sky, animated water, riverbanks, mountain
   ranges, pines, round trees, bushes, reeds, lilies, flowers,
   ducks, turtles, bunnies, butterflies, clouds, fireflies,
   5 environments, day/night cycle. All procedural, all pooled.
   ============================================================ */

import * as THREE from '../vendor/three.module.js';
import { CONFIG, envIndexAt } from '../core/config.js';
import { waterNormal, skyGradient, cloud, duck, softDot } from './textures.js';

const _C_DAY = new THREE.Color(0xcfeffd);
const _C_NIGHT_HEMI = new THREE.Color(0x2a3f66);
const _C_GROUND = new THREE.Color(0x7fb98a);
const _C_NIGHT_GROUND = new THREE.Color(0x1a2a3a);
const _C_NIGHT_WATER = new THREE.Color(0x1a3a5a);
const _C_NIGHT_FOG = new THREE.Color(0x0e1e33);

export class World {
  constructor(renderer, qualityKey) {
    this.renderer = renderer;
    this.Q = CONFIG.QUALITY[qualityKey] || CONFIG.QUALITY.med;
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(0x9fe8ff, this.Q.fogNear, 170);

    this.camera = new THREE.PerspectiveCamera(62, 1, 0.1, 500);
    this.camRig = new THREE.Group();
    this.camRig.add(this.camera);
    this.scene.add(this.camRig);
    this.camera.position.set(0, 4.6, 8.2);
    this.camera.lookAt(0, 1.2, -6);

    this.buildLights();
    this.buildSky();
    this.buildWater();
    this.buildBanks();
    this.buildMountains();
    this.buildSceneryPools();
    this.buildClouds();
    this.buildFireflies();
    this.buildButterflies();

    this.envIdx = 0;
    this.env = CONFIG.ENVIRONMENTS[0];
    this.dayNightMix = 0;
    this._lerp = null;
    this.travel = 0;
    this._sceneryNextZ = 20;
    this.applyEnvironment(0, true);
  }

  buildLights() {
    this.hemi = new THREE.HemisphereLight(0xcfeffd, 0x7fb98a, 0.95);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffffff, 1.15);
    this.sun.position.set(6, 12, 4);
    this.scene.add(this.sun);
    if (this.Q.shadowMap) {
      this.sun.castShadow = true;
      this.sun.shadow.mapSize.set(1024, 1024);
      this.sun.shadow.camera.left = -18;
      this.sun.shadow.camera.right = 18;
      this.sun.shadow.camera.top = 18;
      this.sun.shadow.camera.bottom = -18;
      this.sun.shadow.camera.far = 60;
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    }
    this.ambient2 = new THREE.AmbientLight(0x6688aa, 0.25);
    this.scene.add(this.ambient2);
  }

  buildSky() {
    this.skyMat = new THREE.MeshBasicMaterial({
      map: skyGradient(0x38b6ff, 0x9fe8ff, 0xe8fbff),
      side: THREE.BackSide,
      fog: false,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(400, 24, 16), this.skyMat);
    this.scene.add(this.sky);

    this.sunDisc = new THREE.Sprite(new THREE.SpriteMaterial({
      map: softDot('#fff7c9'), transparent: true, fog: false, depthWrite: false,
    }));
    this.sunDisc.scale.set(30, 30, 1);
    this.sunDisc.position.set(50, 70, -220);
    this.scene.add(this.sunDisc);

    this.moonDisc = new THREE.Sprite(new THREE.SpriteMaterial({
      map: softDot('#e8f0ff'), transparent: true, fog: false, depthWrite: false,
    }));
    this.moonDisc.scale.set(20, 20, 1);
    this.moonDisc.position.set(-55, 62, -220);
    this.moonDisc.material.opacity = 0;
    this.scene.add(this.moonDisc);

    const starGeo = new THREE.BufferGeometry();
    const starCount = 240;
    const arr = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 150 + Math.random() * 180;
      const h = 30 + Math.random() * 260;
      arr[i * 3] = Math.cos(a) * r;
      arr[i * 3 + 1] = h;
      arr[i * 3 + 2] = Math.sin(a) * r - 60;
    }
    starGeo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    this.stars = new THREE.Points(starGeo, new THREE.PointsMaterial({
      map: softDot('#ffffff'), size: 2.4, transparent: true, opacity: 0, fog: false, depthWrite: false,
    }));
    this.scene.add(this.stars);
  }

  buildWater() {
    const normalMap = waterNormal();
    const W = 90, L = 300;
    const geo = new THREE.PlaneGeometry(W, L, 1, 1);
    geo.rotateX(-Math.PI / 2);

    this.waterMat = new THREE.MeshPhongMaterial({
      color: CONFIG.ENVIRONMENTS[0].water,
      specular: 0xbfe9ff,
      shininess: 100,
      normalMap,
      normalScale: new THREE.Vector2(0.6, 0.6),
      fog: true,
    });
    normalMap.repeat.set(9, 34);

    this.water = new THREE.Mesh(geo, this.waterMat);
    this.water.position.set(0, 0, -L / 2 + 30);
    this.scene.add(this.water);
  }

  buildBanks() {
    this.bankMatL = new THREE.MeshToonMaterial({ color: CONFIG.ENVIRONMENTS[0].grass });
    this.bankMatR = this.bankMatL.clone();
    const geo = new THREE.BoxGeometry(60, 4, 440);
    const bankL = new THREE.Mesh(geo, this.bankMatL);
    bankL.position.set(-(CONFIG.RIVER_HALF + 30), 0.5, -160);
    const bankR = new THREE.Mesh(geo, this.bankMatR);
    bankR.position.set(CONFIG.RIVER_HALF + 30, 0.5, -160);
    this.scene.add(bankL, bankR);

    const shoreMat = new THREE.MeshToonMaterial({ color: 0xf7e8b0 });
    const shoreGeo = new THREE.BoxGeometry(3.0, 0.35, 440);
    const shoreL = new THREE.Mesh(shoreGeo, shoreMat);
    shoreL.position.set(-(CONFIG.RIVER_HALF + 1.3), 0.14, -160);
    const shoreR = new THREE.Mesh(shoreGeo, shoreMat);
    shoreR.position.set(CONFIG.RIVER_HALF + 1.3, 0.14, -160);
    this.scene.add(shoreL, shoreR);
  }

  makePeak(h, r, mat) {
    const g = new THREE.Group();
    const cone = new THREE.Mesh(new THREE.ConeGeometry(r, h, 5), mat);
    cone.position.y = h / 2 - 0.5;
    cone.rotation.y = Math.random() * Math.PI;
    g.add(cone);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(r * 0.38, h * 0.32, 5), this.snowMat);
    cap.position.y = h * 0.86 - 0.5;
    cap.rotation.y = cone.rotation.y;
    g.add(cap);
    return g;
  }

  buildMountains() {
    this.snowMat = new THREE.MeshToonMaterial({ color: 0xf4fbff });
    this.mtnMatFar = new THREE.MeshToonMaterial({ color: 0x7fa8c8 });
    this.mtnMatNear = new THREE.MeshToonMaterial({ color: 0x4f7a9f });
    this.mtnFar = [];
    this.mtnNear = [];

    for (let i = 0; i < 10; i++) {
      const h = 26 + Math.random() * 22;
      const m = this.makePeak(h, 10 + Math.random() * 8, this.mtnMatFar);
      const side = i % 2 === 0 ? -1 : 1;
      m.position.set(side * (34 + Math.random() * 26), 0, -60 - Math.random() * 180);
      this.scene.add(m);
      this.mtnFar.push({ obj: m, parallax: 0.06 });
    }
    for (let i = 0; i < 12; i++) {
      const h = 10 + Math.random() * 12;
      const m = this.makePeak(h, 6 + Math.random() * 5, this.mtnMatNear);
      const side = i % 2 === 0 ? -1 : 1;
      m.position.set(side * (22 + Math.random() * 14), 0, -40 - Math.random() * 200);
      this.scene.add(m);
      this.mtnNear.push({ obj: m, parallax: 0.16 });
    }
  }

  toonMat(color) { return new THREE.MeshToonMaterial({ color }); }

  makeTree() {
    const g = new THREE.Group();
    const trunkH = 1.2 + Math.random() * 1.4;
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.2, trunkH, 8),
      this.toonMat(0x9a6238)
    );
    trunk.position.y = trunkH / 2;
    g.add(trunk);
    const blobs = 2 + Math.floor(Math.random() * 2);
    for (let i = 0; i < blobs; i++) {
      const r = 0.55 + Math.random() * 0.5;
      const blob = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 10), this.toonMat(0x22c23c));
      blob.position.set(
        (Math.random() - 0.5) * 0.6,
        trunkH + r * 0.55 + i * 0.5,
        (Math.random() - 0.5) * 0.6
      );
      g.add(blob);
    }
    return g;
  }

  makePine() {
    const g = new THREE.Group();
    const trunkH = 0.7 + Math.random() * 0.6;
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.09, 0.13, trunkH, 7),
      this.toonMat(0x7a4a28)
    );
    trunk.position.y = trunkH / 2;
    g.add(trunk);
    for (let i = 0; i < 3; i++) {
      const r = 0.75 - i * 0.2;
      const h = 0.8 + Math.random() * 0.3;
      const tier = new THREE.Mesh(new THREE.ConeGeometry(r, h, 8), this.toonMat(0x0c9c30));
      tier.position.y = trunkH + i * 0.55 + h * 0.4;
      g.add(tier);
    }
    return g;
  }

  makeBush() {
    const g = new THREE.Group();
    const n = 2 + Math.floor(Math.random() * 2);
    for (let i = 0; i < n; i++) {
      const r = 0.3 + Math.random() * 0.28;
      const blob = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), this.toonMat(0x35b04a));
      blob.position.set((Math.random() - 0.5) * 0.5, r * 0.7, (Math.random() - 0.5) * 0.5);
      g.add(blob);
    }
    if (Math.random() < 0.3) {
      const berry = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), this.toonMat(0xff5f7a));
      berry.position.set(0.25, 0.45, 0.1);
      g.add(berry);
    }
    return g;
  }

  makeReeds() {
    const g = new THREE.Group();
    for (let i = 0; i < 5; i++) {
      const h = 0.8 + Math.random() * 1.0;
      const reed = new THREE.Mesh(
        new THREE.CylinderGeometry(0.02, 0.045, h, 5),
        this.toonMat(0x4f9e4a)
      );
      reed.position.set((Math.random() - 0.5) * 0.9, h / 2, (Math.random() - 0.5) * 0.9);
      reed.rotation.z = (Math.random() - 0.5) * 0.3;
      g.add(reed);
      if (Math.random() < 0.5) {
        const top = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.15, 4, 6), this.toonMat(0x7a5230));
        top.position.y = h / 2 + 0.4;
        reed.add(top);
      }
    }
    return g;
  }

  makeLilyPad() {
    const g = new THREE.Group();
    const pad = new THREE.Mesh(
      new THREE.CircleGeometry(0.5 + Math.random() * 0.35, 14, 0.5, Math.PI * 1.7),
      new THREE.MeshToonMaterial({ color: 0x3fc94f, side: THREE.DoubleSide })
    );
    pad.rotation.x = -Math.PI / 2;
    pad.position.y = 0.05;
    g.add(pad);
    if (Math.random() < 0.35) {
      const flower = new THREE.Mesh(
        new THREE.SphereGeometry(0.16, 10, 8),
        this.toonMat([0xff8fa8, 0xffd166, 0xffffff][Math.floor(Math.random() * 3)])
      );
      flower.position.y = 0.18;
      g.add(flower);
    }
    return g;
  }

  makeDuckSprite() {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({
      map: duck(), transparent: true, depthWrite: false,
    }));
    s.scale.set(1.0, 1.0, 1);
    return s;
  }

  makeTurtle() {
    const g = new THREE.Group();
    const shell = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 9), this.toonMat(0x4fae56));
    shell.scale.y = 0.55;
    shell.position.y = 0.16;
    g.add(shell);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 7), this.toonMat(0x7ed957));
    head.position.set(0, 0.18, -0.34);
    g.add(head);
    for (const sx of [-1, 1]) {
      const flipper = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), this.toonMat(0x7ed957));
      flipper.scale.set(1.6, 0.5, 1);
      flipper.position.set(sx * 0.28, 0.08, 0.1);
      g.add(flipper);
    }
    return g;
  }

  makeBunny() {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), this.toonMat(0xf7f2e7));
    body.scale.set(1, 0.9, 1.25);
    body.position.y = 0.18;
    g.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), this.toonMat(0xf7f2e7));
    head.position.set(0, 0.34, -0.16);
    g.add(head);
    for (const sx of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.CapsuleGeometry(0.03, 0.14, 4, 6), this.toonMat(0xffffff));
      ear.position.set(sx * 0.05, 0.52, -0.14);
      ear.rotation.z = sx * 0.15;
      g.add(ear);
    }
    const tail = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), this.toonMat(0xffffff));
    tail.position.set(0, 0.2, 0.2);
    g.add(tail);
    return g;
  }

  makeFlower() {
    const g = new THREE.Group();
    const stem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.02, 0.02, 0.35, 5),
      this.toonMat(0x4f9e4a)
    );
    stem.position.y = 0.17;
    g.add(stem);
    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.09, 8, 6),
      this.toonMat([0xff5f7a, 0xffd166, 0xff9f43, 0xffffff][Math.floor(Math.random() * 4)])
    );
    head.position.y = 0.38;
    g.add(head);
    return g;
  }

  buildSceneryPools() {
    this.scenery = { trees: [], pines: [], bushes: [], reeds: [], lilies: [], ducks: [], turtles: [], bunnies: [], flowers: [] };
    const spawnCounts = { trees: 22, pines: 22, bushes: 20, reeds: 16, lilies: 10, ducks: 6, turtles: 6, bunnies: 8, flowers: 22 };
    const makers = {
      trees: () => this.makeTree(),
      pines: () => this.makePine(),
      bushes: () => this.makeBush(),
      reeds: () => this.makeReeds(),
      lilies: () => this.makeLilyPad(),
      ducks: () => this.makeDuckSprite(),
      turtles: () => this.makeTurtle(),
      bunnies: () => this.makeBunny(),
      flowers: () => this.makeFlower(),
    };
    for (const kind of Object.keys(spawnCounts)) {
      for (let i = 0; i < spawnCounts[kind]; i++) {
        const obj = makers[kind]();
        obj.visible = false;
        this.scene.add(obj);
        this.scenery[kind].push({ obj, active: false, z: 0, seed: Math.random() * 10 });
      }
    }
  }

  // reset scenery state between runs: deactivate live slots, rewind spawn cursor
  resetScenery() {
    for (const kind of Object.keys(this.scenery))
      for (const s of this.scenery[kind]) { s.active = false; s.obj.visible = false; }
    this._sceneryNextZ = 20;
  }

  spawnSceneryRow(z) {
    const step = this.Q.sceneryStep;
    const q = this.env;
    const place = (kind, count, xMin, xMax, y = 0.12) => {
      const pool = this.scenery[kind];
      for (let n = 0; n < count; n++) {
        const slot = pool.find(s => !s.active);
        if (!slot) return;
        const side = Math.random() < 0.5 ? -1 : 1;
        let x = side * (xMin + Math.random() * (xMax - xMin));
        let yy = y;
        if (kind === 'lilies' || kind === 'ducks' || kind === 'turtles') {
          x = side * (CONFIG.RIVER_HALF * (0.55 + Math.random() * 0.35));
          yy = kind === 'lilies' ? 0.06 : 0.1;
        }
        // z is the world-ahead distance; jitter it once and store it in slot.z
        const jitter = (Math.random() - 0.5) * step;
        slot.obj.position.set(x, yy, -(z + jitter - this.travel));
        slot.active = true;
        slot.z = z + jitter;
        slot.obj.visible = true;
        if (slot.obj.rotation) slot.obj.rotation.y = Math.random() * Math.PI * 2;
        // ducks are drawn facing right: mirror on the right bank so they face the river
        if (kind === 'ducks') slot.obj.scale.x = side === 1 ? -1 : 1;
      }
    };
    place('trees', Math.random() < 0.7 ? 1 : 0, CONFIG.RIVER_HALF + 4.0, CONFIG.RIVER_HALF + 17);
    place('pines', Math.random() < 0.7 ? 1 : 0, CONFIG.RIVER_HALF + 3.5, CONFIG.RIVER_HALF + 15);
    place('bushes', Math.random() < 0.75 ? 2 : 1, CONFIG.RIVER_HALF + 2.4, CONFIG.RIVER_HALF + 10);
    place('reeds', Math.random() < 0.6 ? 2 : 1, CONFIG.RIVER_HALF + 0.6, CONFIG.RIVER_HALF + 2.2);
    place('lilies', Math.random() < 0.5 ? 1 : 0, 0, 0);
    place('ducks', Math.random() < 0.16 ? 1 : 0, 0, 0);
    place('turtles', Math.random() < 0.14 ? 1 : 0, 0, 0);
    place('bunnies', Math.random() < 0.18 ? 1 : 0, CONFIG.RIVER_HALF + 2.8, CONFIG.RIVER_HALF + 8);
    place('flowers', q.flower ? (Math.random() < 0.7 ? 2 : 1) : 0, CONFIG.RIVER_HALF + 2.2, CONFIG.RIVER_HALF + 7);
  }

  buildClouds() {
    this.clouds = [];
    const tex = cloud();
    const n = 7;
    for (let i = 0; i < n; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({
        map: tex, transparent: true, opacity: 0.9, depthWrite: false, fog: false,
      }));
      const sc = 9 + Math.random() * 15;
      s.scale.set(sc, sc * 0.5, 1);
      s.position.set(
        (Math.random() - 0.5) * 140,
        28 + Math.random() * 28,
        -70 - Math.random() * 240
      );
      this.scene.add(s);
      this.clouds.push({ sprite: s, speed: 0.4 + Math.random() * 0.7 });
    }
  }

  buildFireflies() {
    this.fireflies = [];
    const n = this.Q.fireflies;
    const tex = softDot('#d9ffa3');
    for (let i = 0; i < n; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({
        map: tex, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending,
      }));
      s.scale.set(0.5, 0.5, 1);
      this.scene.add(s);
      this.fireflies.push({
        sprite: s,
        seed: Math.random() * 100,
        x: (Math.random() - 0.5) * 26,
        y: 0.5 + Math.random() * 3,
        z: -Math.random() * 90,
      });
    }
  }

  buildButterflies() {
    this.butterflies = [];
    const n = Math.max(4, Math.floor(this.Q.fireflies * 0.15));
    for (let i = 0; i < n; i++) {
      const g = new THREE.Group();
      const mat = this.toonMat([0xff8fa8, 0x7cd4ff, 0xffd166][i % 3]);
      const wings = [];
      for (const sx of [-1, 1]) {
        const wing = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), mat);
        wing.scale.set(1, 0.25, 0.8);
        g.add(wing);
        wings.push({ mesh: wing, side: sx });
      }
      g.visible = false;
      this.scene.add(g);
      this.butterflies.push({
        obj: g, wings, active: false,
        seed: Math.random() * 100,
        x: 0, y: 1.2, z: 0, t: 0,
      });
    }
  }

  _updateButterflies(dt) {
    for (const b of this.butterflies) {
      if (!b.active) {
        if (this.dayNightMix < 0.3 && Math.random() < 0.003) {
          b.active = true;
          b.obj.visible = true;
          b.t = 0;
          const side = Math.random() < 0.5 ? -1 : 1;
          b.x = side * (CONFIG.RIVER_HALF * (0.2 + Math.random() * 1.3));
          b.y = 0.8 + Math.random() * 1.6;
          b.z = -(20 + Math.random() * 60);
        }
        continue;
      }
      b.t += dt;
      if (b.t > 14 || this.dayNightMix > 0.5) {
        b.active = false;
        b.obj.visible = false;
        continue;
      }
      const now = performance.now() * 0.001 + b.seed;
      b.obj.position.set(
        b.x + Math.sin(now * 1.3) * 1.2,
        b.y + Math.sin(now * 2.1) * 0.35,
        b.z + Math.cos(now * 0.8) * 1.0
      );
      const flap = Math.abs(Math.sin(now * 18)) * 0.35;
      b.wings[0].mesh.position.x = -flap - 0.07;
      b.wings[1].mesh.position.x = flap + 0.07;
      b.wings[0].mesh.rotation.z = -flap;
      b.wings[1].mesh.rotation.z = flap;
    }
  }

  applyEnvironment(idx, instant = false) {
    this.envIdx = idx;
    const env = CONFIG.ENVIRONMENTS[idx % CONFIG.ENVIRONMENTS.length];
    this.env = env;
    this._lerp = {
      water: new THREE.Color(env.water),
      grass: new THREE.Color(env.grass),
      tree: new THREE.Color(env.tree),
      fog: new THREE.Color(env.fog),
      sky: new THREE.Color(env.sky),
      t: instant ? 1 : 0,
    };
    if (instant) this._finishEnvLerp();
  }

  _finishEnvLerp() {
    const l = this._lerp;
    this.waterMat.color.copy(l.water);
    this.scene.fog.color.copy(l.fog);
    this.bankMatL.color.copy(l.grass);
    this.bankMatR.color.copy(l.grass);
    this.skyMat.map = skyGradient(l.sky.getHex(), l.fog.getHex(), 0xf0fdfc);
    this.skyMat.needsUpdate = true;
    this.mtnMatFar.color.copy(l.sky).lerp(new THREE.Color(0xffffff), 0.25);
    this.mtnMatNear.color.copy(l.sky).lerp(new THREE.Color(0x2a4a5a), 0.2);
    const tintFoliage = (slot, kind) => {
      slot.obj.traverse(o => {
        if (!o.isMesh) return;
        const isFoliage = (kind === 'pines') ? o.geometry.type === 'ConeGeometry' : o.geometry.type === 'SphereGeometry';
        if (isFoliage && o.material.color.getHex() !== 0x9a6238) {
          if (!o.userData._ownMat) { o.material = o.material.clone(); o.userData._ownMat = true; }
          o.material.color.copy(l.tree);
        }
      });
    };
    for (const s of this.scenery.trees) tintFoliage(s, 'trees');
    for (const s of this.scenery.pines) tintFoliage(s, 'pines');
    this._lerp = null;
  }

  setDayNight(target, dt) {
    const prev = this.dayNightMix;
    this.dayNightMix += (target - this.dayNightMix) * Math.min(1, dt * 0.8);
    const n = this.dayNightMix;
    if (Math.abs(n - prev) < 0.0005) return;

    this.sun.intensity = 1.15 * (1 - n) + 0.15 * n;
    this.hemi.intensity = 0.95 * (1 - n) + 0.35 * n;
    this.hemi.color.copy(_C_DAY).lerp(_C_NIGHT_HEMI, n);
    this.hemi.groundColor.copy(_C_GROUND).lerp(_C_NIGHT_GROUND, n);
    this.ambient2.intensity = 0.25 + n * 0.35;
    this.sunDisc.material.opacity = 1 - n;
    this.moonDisc.material.opacity = n;
    this.stars.material.opacity = n * 0.9;

    // NIGHT SKY: crossfade the sky dome gradient to a deep night palette.
    // skyMat.map is swapped between the env's day gradient and a night one;
    // we rebuild the night gradient lazily per environment and cache it.
    if (this._skyDayTex !== this.skyMat.map || !this._skyNightTex) {
      this._skyDayTex = this.skyMat.map;
      const env = this.env;
      const nightMid = new THREE.Color(env.fog).multiplyScalar(0.16).add(new THREE.Color(0x101a30));
      this._skyNightTex = skyGradient(
        0x060b18,                                  // deep space top
        nightMid.getHex(),                          // env-tinted horizon
        0x1a2440                                    // low horizon glow
      );
    }
    // choose which texture to show by threshold (cheap crossfade proxy)
    if (n > 0.5) {
      if (this.skyMat.map !== this._skyNightTex) { this.skyMat.map = this._skyNightTex; this.skyMat.needsUpdate = true; }
    } else {
      if (this.skyMat.map !== this._skyDayTex) { this.skyMat.map = this._skyDayTex; this.skyMat.needsUpdate = true; }
    }

    // PROP ILLUMINATION at night: buoy lamps, cabin windows
    if (this.onNightGlow) this.onNightGlow(n);

    if (!this._lerp) {
      this.waterMat.color.copy(new THREE.Color(this.env.water)).lerp(_C_NIGHT_WATER, n * 0.55);
      this.scene.fog.color.copy(new THREE.Color(this.env.fog)).lerp(_C_NIGHT_FOG, n * 0.7);
    }

    const now = performance.now() * 0.004;
    for (const f of this.fireflies) {
      f.sprite.material.opacity = n * (0.5 + 0.5 * Math.sin(f.seed + now));
    }
  }

  static nightAmountFromClock(date = new Date()) {
    const h = date.getHours() + date.getMinutes() / 60;
    if (h >= 21 || h < 5) return 1;
    if (h >= 7 && h < 19) return 0;
    if (h >= 19 && h < 21) return (h - 19) / 2;
    return 1 - (h - 5) / 2;
  }

  update(dt, speed, boatX) {
    this.travel += speed * dt;

    const nm = this.waterMat.normalMap;
    nm.offset.y -= speed * dt * 0.045;
    nm.offset.x = Math.sin(this.travel * 0.02) * 0.05;

    while (this._sceneryNextZ < this.travel + CONFIG.SCENERY_DEPTH) {
      this.spawnSceneryRow(this._sceneryNextZ);
      this._sceneryNextZ += this.Q.sceneryStep;
    }

    for (const kind of Object.keys(this.scenery)) {
      for (const s of this.scenery[kind]) {
        if (!s.active) continue;
        // s.z stores the world-ahead distance; river z = travel - s.z (negative ahead)
        const relZ = this.travel - s.z;
        if (relZ > 16) {
          s.active = false;
          s.obj.visible = false;
        } else {
          s.obj.position.z = relZ;
          if (kind === 'lilies' || kind === 'ducks' || kind === 'turtles') {
            const base = kind === 'lilies' ? 0.06 : 0.1;
            s.obj.position.y = base + Math.sin(this.travel * 0.6 + s.seed) * 0.05;
          }
          if (kind === 'bunnies') {
            s.obj.position.y = 0.12 + Math.abs(Math.sin(this.travel * 1.4 + s.seed)) * 0.08;
          }
        }
      }
    }

    for (const m of this.mtnFar) {
      m.obj.position.z += speed * dt * m.parallax;
      if (m.obj.position.z > 24) m.obj.position.z = -240 - Math.random() * 40;
    }
    for (const m of this.mtnNear) {
      m.obj.position.z += speed * dt * m.parallax;
      if (m.obj.position.z > 24) m.obj.position.z = -240 - Math.random() * 40;
    }

    for (const c of this.clouds) {
      c.sprite.position.x += c.speed * dt;
      if (c.sprite.position.x > 80) c.sprite.position.x = -80;
    }

    if (this.dayNightMix > 0.05) {
      const now = performance.now() * 0.001;
      for (const f of this.fireflies) {
        f.sprite.position.set(
          f.x + Math.sin(now * 0.7 + f.seed) * 1.5,
          f.y + Math.sin(now * 1.1 + f.seed * 2) * 0.5,
          ((f.z + this.travel * 0.2) % 90 + 90) % 90 * -1
        );
      }
    }

    this._updateButterflies(dt);

    if (this._lerp) {
      this._lerp.t = Math.min(1, this._lerp.t + dt * 0.25);
      if (this._lerp.t >= 1) this._finishEnvLerp();
    }

    const idx = envIndexAt(this.travel);
    if (idx !== this.envIdx) this.applyEnvironment(idx);

    this.camRig.position.x += (boatX * 0.55 - this.camRig.position.x) * Math.min(1, dt * 3);
  }

  resize(w, h) {
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }
}
