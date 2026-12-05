/* ============================================================
   AquaRush — World Module (v2: rich scenery)
   Scene, camera rig, sky, animated water, riverbanks, mountain
   ranges, pines, round trees, bushes, reeds, lilies, flowers,
   ducks, turtles, bunnies, butterflies, clouds, fireflies,
   5 environments, day/night cycle. All procedural, all pooled.
   ============================================================ */

import * as THREE from '../vendor/three.module.js';
import { CONFIG, envIndexAt } from '../core/config.js';
import { NightGlow } from './entities.js';
import { waterNormal, skyGradient, cloud, duck, softDot, balloon, rainStreak, toonGradient, grassTexture, dirtTexture, sandTexture, rockTexture } from './textures.js';

const _C_DAY = new THREE.Color(0xcfeffd);
const _C_NIGHT_HEMI = new THREE.Color(0x2a3f66);
const _C_GROUND = new THREE.Color(0x7fb98a);
const _C_NIGHT_GROUND = new THREE.Color(0x1a2a3a);
const _C_NIGHT_WATER = new THREE.Color(0x1a3a5a);
const _C_NIGHT_FOG = new THREE.Color(0x0e1e33);
const _TMP1 = new THREE.Color(); // reused: no per-frame allocations in setDayNight
const _TMP2 = new THREE.Color();
const _WHITE = new THREE.Color(0xffffff);
const _C_DEEP = new THREE.Color(0x2a4a5a);

export class World {
  constructor(renderer, qualityKey) {
    this.renderer = renderer;
    this.Q = CONFIG.QUALITY[qualityKey] || CONFIG.QUALITY.med;
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(0x9fe8ff, this.Q.fogNear, 170);

    this.camera = new THREE.PerspectiveCamera(66, 1, 0.1, 500);
    this.camRig = new THREE.Group();
    this.camRig.add(this.camera);
    this.scene.add(this.camRig);
    // fixed camera on the middle lane: the boat moves within the frame,
    // the camera never pans (Subway-Surfers style stability)
    this.camera.position.set(0, 5.6, 11.5);
    this.camera.lookAt(0, 0.8, -10);

    this.buildLights();
    this.buildSky();
    this.buildWater();
    this.buildBanks();
    this.buildMountains();
    this.buildSceneryPools();
    this.buildClouds();
    this.buildFireflies();
    this.buildButterflies();
    this.buildBalloon();
    this.buildWeather();

    this.envIdx = 0;
    this.env = CONFIG.ENVIRONMENTS[0];
    this._sceneryKinds = Object.keys(this.scenery); // cached: no per-frame allocation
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

    // soft lens-flare halo around the sun (day only)
    this.sunFlare = new THREE.Sprite(new THREE.SpriteMaterial({
      map: softDot('#ffe9b0'), transparent: true, opacity: 0.3, fog: false, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    this.sunFlare.scale.set(80, 80, 1);
    this.sunFlare.position.copy(this.sunDisc.position);
    this.scene.add(this.sunFlare);

    this.moonDisc = new THREE.Sprite(new THREE.SpriteMaterial({
      map: softDot('#e8f0ff'), transparent: true, fog: false, depthWrite: false,
    }));
    this.moonDisc.scale.set(20, 20, 1);
    this.moonDisc.position.set(-55, 62, -220);
    this.moonDisc.material.opacity = 0;
    this.scene.add(this.moonDisc);

    // moon glitter path on the water at night
    this.moonReflect = new THREE.Sprite(new THREE.SpriteMaterial({
      map: softDot('#dfeaff'), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    this.moonReflect.scale.set(7, 60, 1);
    this.moonReflect.position.set(-30, 0.3, -80);
    this.scene.add(this.moonReflect);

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
    const segs = this.Q.waterSegs;
    const geo = new THREE.PlaneGeometry(W, L, segs, segs * 3);
    geo.rotateX(-Math.PI / 2);
    this.waterGeo = geo;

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

  // live wave displacement on the water mesh (med/high only — low stays flat).
  // Perf: geometry updates run at half frame-rate (swells are slow — invisible
  // difference), normals only every 8th frame on high; the scrolling normal
  // map carries the surface shading everywhere else.
  _updateWaterWaves(dt) {
    if (this.Q.waterSegs <= 24) return;
    this._waveAcc = (this._waveAcc || 0) + dt;
    if (this._waveAcc < 1 / 30) return; // 30 Hz wave update, time-compensated
    const step = this._waveAcc;
    this._waveAcc = 0;
    const t = performance.now() * 0.001;
    const pos = this.waterGeo.attributes.position;
    // fog hides everything beyond ~170 units: skip those verts entirely (~60% of the plane)
    const minZ = 170 - this.water.position.z + 30; // local z cutoff
    for (let i = 0; i < pos.count; i++) {
      const z = pos.getZ(i); // local z = world y after rotation
      if (z < -minZ) continue;
      const x = pos.getX(i);
      // travel term advects the whole wave field toward the camera with the boat
      const adv = this.travel * 0.55;
      pos.setY(i,
        Math.sin(x * 0.14 + t * 1.6) * 0.22 +
        Math.sin(z * 0.09 - t * 1.1 + adv) * 0.17 +
        Math.sin((x + z) * 0.06 + t * 0.7 + adv * 0.6) * 0.12
      );
    }
    pos.needsUpdate = true;
    // normals: high recomputes rarely (lighting drift is unnoticeable at this
    // scale); med relies on the animating normal map instead
    if (this.Q.waterSegs >= 72) {
      this._waveFrame = (this._waveFrame || 0) + 1;
      if (this._waveFrame % 8 === 0) this.waterGeo.computeVertexNormals();
    }
  }

  buildBanks() {
    this.bankMatL = new THREE.MeshToonMaterial({ color: CONFIG.ENVIRONMENTS[0].grass, map: grassTexture(), gradientMap: toonGradient() });
    this.bankMatR = this.bankMatL.clone();
    // layered riverbank: grass lip overhanging a darker earth face
    this.dirtMatL = new THREE.MeshToonMaterial({ color: new THREE.Color(CONFIG.ENVIRONMENTS[0].grass).multiplyScalar(0.55), map: dirtTexture(), gradientMap: toonGradient() });
    this.dirtMatR = this.dirtMatL.clone();
    const geo = new THREE.BoxGeometry(60, 0.7, 440);
    const grassL = new THREE.Mesh(geo, this.bankMatL);
    grassL.position.set(-(CONFIG.RIVER_HALF + 30), 0.35, -160);
    const grassR = new THREE.Mesh(geo, this.bankMatR);
    grassR.position.set(CONFIG.RIVER_HALF + 30, 0.35, -160);
    this.scene.add(grassL, grassR);
    const dirtGeo = new THREE.BoxGeometry(60, 2.4, 440);
    const dirtL = new THREE.Mesh(dirtGeo, this.dirtMatL);
    dirtL.position.set(-(CONFIG.RIVER_HALF + 30.3), -0.85, -160);
    const dirtR = new THREE.Mesh(dirtGeo, this.dirtMatR);
    dirtR.position.set(CONFIG.RIVER_HALF + 30.3, -0.85, -160);
    this.scene.add(dirtL, dirtR);

    this.shoreMat = new THREE.MeshToonMaterial({ color: 0xf7e8b0, map: sandTexture(), gradientMap: toonGradient() });
    const shoreGeo = new THREE.BoxGeometry(3.0, 0.35, 440);
    const shoreL = new THREE.Mesh(shoreGeo, this.shoreMat);
    shoreL.position.set(-(CONFIG.RIVER_HALF + 1.3), 0.14, -160);
    const shoreR = new THREE.Mesh(shoreGeo, this.shoreMat);
    shoreR.position.set(CONFIG.RIVER_HALF + 1.3, 0.14, -160);
    this.scene.add(shoreL, shoreR);

    // white foam line hugging the waterline (pulse opacity in update)
    this.foamMat = new THREE.MeshBasicMaterial({ color: 0xeaf8ff, transparent: true, opacity: 0.5, depthWrite: false });
    const foamGeo = new THREE.BoxGeometry(0.34, 0.12, 440);
    this.foamL = new THREE.Mesh(foamGeo, this.foamMat);
    this.foamL.position.set(-(CONFIG.RIVER_HALF + 0.35), 0.05, -160);
    this.foamR = new THREE.Mesh(foamGeo, this.foamMat);
    this.foamR.position.set(CONFIG.RIVER_HALF + 0.35, 0.05, -160);
    this.scene.add(this.foamL, this.foamR);
  }

  makePeak(h, r, mat) {
    const g = new THREE.Group();
    const cone = new THREE.Mesh(new THREE.ConeGeometry(r, h, 14, 3), mat);
    // irregular silhouette: jitter each ring so peaks look carved, not extruded
    const p = cone.geometry.attributes.position;
    const seedA = Math.random() * 10, seedB = Math.random() * 10;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      if (Math.abs(y - h / 2) < 0.01) continue; // keep the apex sharp
      const a = Math.atan2(z, x);
      const k = 1 + Math.sin(a * 3 + seedA) * 0.14 + Math.sin(a * 5 + seedB) * 0.09;
      p.setX(i, x * k);
      p.setZ(i, z * k);
      p.setY(i, y + Math.sin(a * 4 + seedB) * h * 0.03);
    }
    cone.geometry.computeVertexNormals();
    cone.position.y = h / 2 - 0.5;
    cone.rotation.y = Math.random() * Math.PI;
    g.add(cone);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(r * 0.38, h * 0.32, 14), this.snowMat);
    cap.position.y = h * 0.86 - 0.5;
    cap.rotation.y = cone.rotation.y;
    g.add(cap);
    return g;
  }

  buildMountains() {
    this.snowMat = new THREE.MeshToonMaterial({ color: 0xf4fbff, gradientMap: toonGradient() });
    this.mtnMatFar = new THREE.MeshToonMaterial({ color: 0x7fa8c8, map: rockTexture(), gradientMap: toonGradient() });
    this.mtnMatNear = new THREE.MeshToonMaterial({ color: 0x4f7a9f, map: rockTexture(), gradientMap: toonGradient() });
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

  toonMat(color) {
    const m = new THREE.MeshToonMaterial({ color, gradientMap: toonGradient() });
    return m;
  }

  makeTree() {
    const g = new THREE.Group();
    const trunkH = 1.2 + Math.random() * 1.4;
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.2, trunkH, 16),
      this.toonMat(0x9a6238)
    );
    trunk.position.y = trunkH / 2;
    g.add(trunk);
    const blobs = 2 + Math.floor(Math.random() * 2);
    for (let i = 0; i < blobs; i++) {
      const r = 0.55 + Math.random() * 0.5;
      const blob = new THREE.Mesh(new THREE.SphereGeometry(r, 22, 18), this.toonMat(0x22c23c));
      blob.position.set(
        (Math.random() - 0.5) * 0.6,
        trunkH + r * 0.55 + i * 0.5,
        (Math.random() - 0.5) * 0.6
      );
      g.add(blob);
    }
    const s = 0.85 + Math.random() * 0.45; // organic size variance
    g.scale.setScalar(s);
    return g;
  }

  makePine() {
    const g = new THREE.Group();
    const trunkH = 0.7 + Math.random() * 0.6;
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.09, 0.13, trunkH, 14),
      this.toonMat(0x7a4a28)
    );
    trunk.position.y = trunkH / 2;
    g.add(trunk);
    for (let i = 0; i < 3; i++) {
      const r = 0.75 - i * 0.2;
      const h = 0.8 + Math.random() * 0.3;
      const tier = new THREE.Mesh(new THREE.ConeGeometry(r, h, 18), this.toonMat(0x0c9c30));
      tier.position.y = trunkH + i * 0.55 + h * 0.4;
      g.add(tier);
    }
    const s = 0.85 + Math.random() * 0.45;
    g.scale.setScalar(s);
    return g;
  }

  makeBush() {
    const g = new THREE.Group();
    const n = 2 + Math.floor(Math.random() * 2);
    for (let i = 0; i < n; i++) {
      const r = 0.3 + Math.random() * 0.28;
      const blob = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 14), this.toonMat(0x35b04a));
      blob.position.set((Math.random() - 0.5) * 0.5, r * 0.7, (Math.random() - 0.5) * 0.5);
      g.add(blob);
    }
    if (Math.random() < 0.3) {
      const berry = new THREE.Mesh(new THREE.SphereGeometry(0.08, 12, 10), this.toonMat(0xff5f7a));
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
    const shell = new THREE.Mesh(new THREE.SphereGeometry(0.3, 20, 16), this.toonMat(0x4fae56));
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
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.18, 16, 12), this.toonMat(0xf7f2e7));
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

  /* ---------- landmark & biome makers (all procedural) ---------- */

  makeHut() {
    const g = new THREE.Group();
    const walls = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.1, 1.4), this.toonMat(0xd9c49a));
    walls.position.y = 0.55;
    g.add(walls);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(1.35, 0.8, 4), this.toonMat(0xa0522d));
    roof.position.y = 1.5;
    roof.rotation.y = Math.PI / 4;
    g.add(roof);
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.7, 0.06), this.toonMat(0x6b4423));
    door.position.set(0, 0.35, 0.71);
    g.add(door);
    // warm window glow at night
    const winMat = this.toonMat(0xffe9b0, { emissive: 0xffb347, emissiveIntensity: 0 });
    NightGlow.registerMat(winMat, 0, 1.4);
    const win = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.05), winMat);
    win.position.set(0.45, 0.65, 0.71);
    g.add(win);
    return g;
  }

  makeWindmill() {
    const g = new THREE.Group();
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.8, 3.2, 18), this.toonMat(0xe8dcc0));
    tower.position.y = 1.6;
    g.add(tower);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.62, 0.6, 18), this.toonMat(0x8a5a3b));
    cap.position.y = 3.45;
    g.add(cap);
    const blades = new THREE.Group();
    const bladeMat = this.toonMat(0xf7f2e7);
    for (let i = 0; i < 4; i++) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.7, 0.05), bladeMat);
      b.position.y = 0.85;
      const arm = new THREE.Group();
      arm.rotation.z = (i * Math.PI) / 2;
      arm.add(b);
      blades.add(arm);
    }
    blades.position.set(0, 3.3, 0.55);
    g.add(blades);
    g.userData.blades = blades;
    return g;
  }

  makeLighthouse() {
    const g = new THREE.Group();
    // red/white banded tower
    for (let i = 0; i < 4; i++) {
      const band = new THREE.Mesh(
        new THREE.CylinderGeometry(0.55 - i * 0.07, 0.62 - i * 0.07, 0.85, 20),
        this.toonMat(i % 2 === 0 ? 0xe05555 : 0xf7f5ef)
      );
      band.position.y = 0.42 + i * 0.85;
      g.add(band);
    }
    const lampMat = this.toonMat(0xfff3c9, { emissive: 0xffc966, emissiveIntensity: 0.4 });
    NightGlow.registerMat(lampMat, 0.4, 3.2);
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.4, 10), lampMat);
    lamp.position.y = 3.75;
    g.add(lamp);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.45, 10), this.toonMat(0x2b3a55));
    roof.position.y = 4.15;
    g.add(roof);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: softDot('#ffe2a8'), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    halo.scale.set(3.5, 3.5, 1);
    halo.position.y = 3.75;
    g.add(halo);
    NightGlow.registerSprite(halo, 0.85);
    return g;
  }

  makeFern() {
    const g = new THREE.Group();
    const n = 5 + Math.floor(Math.random() * 3);
    for (let i = 0; i < n; i++) {
      const frond = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.9 + Math.random() * 0.4, 10), this.toonMat(0x2fae4f));
      const a = (i / n) * Math.PI * 2;
      frond.position.set(Math.cos(a) * 0.18, 0.42, Math.sin(a) * 0.18);
      frond.rotation.set(Math.sin(a) * 0.85, 0, -Math.cos(a) * 0.85);
      g.add(frond);
    }
    return g;
  }

  makeMushroom() {
    const g = new THREE.Group();
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 0.35, 8), this.toonMat(0xf7f2e7));
    stem.position.y = 0.17;
    g.add(stem);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.26, 20, 16, 0, Math.PI * 2, 0, Math.PI / 2), this.toonMat(0xe05555));
    cap.position.y = 0.33;
    g.add(cap);
    for (let i = 0; i < 3; i++) {
      const dot = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 6), this.toonMat(0xffffff));
      const a = Math.random() * Math.PI * 2;
      dot.position.set(Math.cos(a) * 0.13, 0.42 + Math.random() * 0.06, Math.sin(a) * 0.13);
      g.add(dot);
    }
    return g;
  }

  makeStones() {
    const g = new THREE.Group();
    const n = 2 + Math.floor(Math.random() * 2);
    for (let i = 0; i < n; i++) {
      const r = 0.22 + Math.random() * 0.3;
      const st = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 1), this.toonMat(0x8d99a6));
      st.scale.y = 0.7;
      st.position.set((Math.random() - 0.5) * 0.7, r * 0.45, (Math.random() - 0.5) * 0.7);
      st.rotation.y = Math.random() * Math.PI;
      g.add(st);
    }
    return g;
  }

  makeSnowman() {
    const g = new THREE.Group();
    const bottom = new THREE.Mesh(new THREE.SphereGeometry(0.32, 20, 16), this.toonMat(0xf7fbff));
    bottom.position.y = 0.26;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 20, 16), this.toonMat(0xf7fbff));
    head.position.y = 0.68;
    g.add(bottom, head);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.18, 6), this.toonMat(0xff9f43));
    nose.rotation.x = Math.PI / 2;
    nose.position.set(0, 0.7, -0.24);
    g.add(nose);
    for (const sx of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.025, 6, 6), this.toonMat(0x1b2a38));
      eye.position.set(sx * 0.06, 0.74, -0.18);
      g.add(eye);
    }
    // scarf
    const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.045, 6, 14), this.toonMat(0xff6f91));
    scarf.rotation.x = Math.PI / 2;
    scarf.position.y = 0.52;
    g.add(scarf);
    return g;
  }

  makeCampfire() {
    const g = new THREE.Group();
    const logMat = this.toonMat(0x6b4423);
    for (const rz of [-0.6, 0.6]) {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.7, 7), logMat);
      log.rotation.z = Math.PI / 2;
      log.rotation.y = rz;
      log.position.y = 0.07;
      g.add(log);
    }
    // flame always visible; ember halo joins the night-glow registry
    const flame = new THREE.Sprite(new THREE.SpriteMaterial({
      map: softDot('#ffb14e'), transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    flame.scale.set(0.7, 0.9, 1);
    flame.position.y = 0.42;
    g.add(flame);
    g.userData.flame = flame;
    const ember = new THREE.Sprite(new THREE.SpriteMaterial({
      map: softDot('#ffdf9e'), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    ember.scale.set(1.8, 1.8, 1);
    ember.position.y = 0.5;
    g.add(ember);
    NightGlow.registerSprite(ember, 0.6);
    return g;
  }

  buildSceneryPools() {
    this.scenery = {
      trees: [], pines: [], bushes: [], reeds: [], lilies: [], ducks: [], turtles: [], bunnies: [], flowers: [],
      ferns: [], mushrooms: [], huts: [], windmills: [], lighthouses: [], stones: [], snowmen: [], campfires: [],
    };
    const spawnCounts = {
      trees: 60, pines: 44, bushes: 52, reeds: 24, lilies: 14, ducks: 10, turtles: 10, bunnies: 12, flowers: 52,
      ferns: 34, mushrooms: 20, huts: 7, windmills: 3, lighthouses: 2, stones: 20, snowmen: 5, campfires: 7,
    };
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
      ferns: () => this.makeFern(),
      mushrooms: () => this.makeMushroom(),
      huts: () => this.makeHut(),
      windmills: () => this.makeWindmill(),
      lighthouses: () => this.makeLighthouse(),
      stones: () => this.makeStones(),
      snowmen: () => this.makeSnowman(),
      campfires: () => this.makeCampfire(),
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
    // per-row placement: base density + biome extras. The jungle is visibly
    // lusher (more canopy, more undergrowth); keep x-ranges inside the narrow
    // portrait frustum: half-width ≈ 0.27 × distance
    const R = CONFIG.RIVER_HALF;
    const k = q.key;
    const jungle = k === 'jungle';
    const maybe = (p) => (Math.random() < p ? 1 : 0);
    place('trees', jungle ? 2 + Math.floor(Math.random() * 2) : (Math.random() < 0.9 ? 1 + Math.floor(Math.random() * 2) : 0), R + 2.0, R + 9);
    place('pines', jungle ? 1 + Math.floor(Math.random() * 2) : (Math.random() < 0.7 ? 1 + Math.floor(Math.random() * 2) : 0), CONFIG.RIVER_HALF + 2.0, CONFIG.RIVER_HALF + 8);
    place('bushes', jungle ? 3 + Math.floor(Math.random() * 2) : 2 + Math.floor(Math.random() * 2), CONFIG.RIVER_HALF + 1.5, CONFIG.RIVER_HALF + 6);
    place('reeds', Math.random() < 0.7 ? 2 : 1, CONFIG.RIVER_HALF + 0.6, CONFIG.RIVER_HALF + 2.2);
    place('lilies', q.key === 'frost' ? 0 : (Math.random() < 0.5 ? 1 : 0), 0, 0);
    place('ducks', Math.random() < 0.2 ? 1 : 0, 0, 0);
    place('turtles', Math.random() < 0.16 ? 1 : 0, 0, 0);
    place('bunnies', jungle ? 0 : (Math.random() < 0.22 ? 1 : 0), CONFIG.RIVER_HALF + 1.5, CONFIG.RIVER_HALF + 5);
    place('flowers', q.flower ? 2 + Math.floor(Math.random() * 2) : 0, CONFIG.RIVER_HALF + 1.0, CONFIG.RIVER_HALF + 4.5);
    place('ferns', jungle ? 2 + Math.floor(Math.random() * 2) : 0, R + 1.2, R + 6);
    place('mushrooms', jungle ? Math.floor(Math.random() * 3) : 0, R + 1.5, R + 4.5);
    place('huts', (k === 'meadow' || k === 'sunset') ? maybe(0.12) : 0, R + 4, R + 10);
    place('windmills', k === 'meadow' ? maybe(0.06) : 0, R + 5, R + 12);
    place('lighthouses', k === 'sunset' ? maybe(0.045) : 0, R + 5, R + 11);
    place('stones', (k === 'frost' || k === 'sunset') ? maybe(0.5) : 0, R + 1.0, R + 5);
    place('snowmen', k === 'frost' ? maybe(0.10) : 0, R + 2, R + 6);
    place('campfires', k === 'twilight' ? maybe(0.18) : 0, R + 1.5, R + 5);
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

  /* ---------- hot-air balloon: one slow drifting landmark ---------- */
  buildBalloon() {
    this.balloon = new THREE.Sprite(new THREE.SpriteMaterial({
      map: balloon(), transparent: true, depthWrite: false, fog: false, opacity: 0.95,
    }));
    const sc = 9;
    this.balloon.scale.set(sc, sc * 1.5, 1);
    this.balloon.position.set(40, 26, -150);
    this.scene.add(this.balloon);
  }

  /* ---------- weather: rain in the marsh, snow in the peaks ---------- */
  buildWeather() {
    const N = 240;
    const geo = new THREE.BufferGeometry();
    this._weatherPos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      this._weatherPos[i * 3] = (Math.random() - 0.5) * 70;
      this._weatherPos[i * 3 + 1] = Math.random() * 26;
      this._weatherPos[i * 3 + 2] = 20 - Math.random() * 180;
    }
    geo.setAttribute('position', new THREE.BufferAttribute(this._weatherPos, 3));
    this.weatherMat = new THREE.PointsMaterial({
      map: rainStreak(), size: 1.1, transparent: true, opacity: 0, depthWrite: false, color: 0xbfdcff,
    });
    this.weather = new THREE.Points(geo, this.weatherMat);
    this.weather.visible = false;
    this.scene.add(this.weather);
    this.weatherMode = null;   // null | 'rain' | 'snow'
    this.weatherMix = 0;
  }

  _setWeatherMode(mode) {
    if (this.weatherMode === mode) return;
    this.weatherMode = mode;
    if (mode === 'snow') {
      this.weatherMat.map = softDot('#ffffff', false);
      this.weatherMat.size = 0.55;
      this.weatherMat.color.set(0xffffff);
    } else {
      this.weatherMat.map = rainStreak();
      this.weatherMat.size = 1.1;
      this.weatherMat.color.set(0xbfdcff);
    }
  }

  _updateWeather(dt) {
    const target = this.weatherMode ? 0.75 : 0;
    this.weatherMix += (target - this.weatherMix) * Math.min(1, dt * 1.5);
    this.weatherMat.opacity = this.weatherMix;
    this.weather.visible = this.weatherMix > 0.02;
    if (!this.weather.visible) return;
    const fall = this.weatherMode === 'snow' ? 3.2 : 22;
    const drift = this.weatherMode === 'snow' ? 0.8 : 0.15;
    const pos = this._weatherPos;
    for (let i = 0; i < pos.length; i += 3) {
      pos[i + 1] -= fall * dt * (0.8 + (i % 7) / 14);
      pos[i] += Math.sin(this.travel * 0.5 + i) * drift * dt;
      if (pos[i + 1] < 0) {
        pos[i + 1] = 24 + Math.random() * 4;
        pos[i] = (Math.random() - 0.5) * 70;
      }
    }
    this.weather.geometry.attributes.position.needsUpdate = true;
  }

  applyEnvironment(idx, instant = false) {
    this.envIdx = idx;
    const env = CONFIG.ENVIRONMENTS[idx % CONFIG.ENVIRONMENTS.length];
    this.env = env;
    // weather follows the biome: rain in the marsh, snow in the peaks
    // (disabled on the low quality preset)
    this._setWeatherMode(this.Q.fireflies === 0 ? null
      : env.key === 'twilight' ? 'rain' : env.key === 'frost' ? 'snow' : null);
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
    // dirt face follows the grass tone, darker
    this.dirtMatL.color.copy(l.grass).multiplyScalar(0.55);
    this.dirtMatR.color.copy(l.grass).multiplyScalar(0.55);
    this.skyMat.map = skyGradient(l.sky.getHex(), l.fog.getHex(), 0xf0fdfc);
    this.skyMat.needsUpdate = true;
    this.mtnMatFar.color.copy(l.sky).lerp(_WHITE, 0.25);
    this.mtnMatNear.color.copy(l.sky).lerp(_C_DEEP, 0.2);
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
    this.sunFlare.material.opacity = (1 - n) * (0.24 + Math.sin(performance.now() * 0.002) * 0.08);
    this.moonReflect.material.opacity = n * 0.4;
    this.stars.material.opacity = n * 0.9;

    // NIGHT SKY: crossfade the sky dome gradient to a deep night palette.
    // skyMat.map is swapped between the env's day gradient and a night one;
    // we rebuild the night gradient lazily per environment and cache it.
    if (this._skyDayTex !== this.skyMat.map || !this._skyNightTex) {
      this._skyDayTex = this.skyMat.map;
      const env = this.env;
      const nightMid = _TMP1.set(env.fog).multiplyScalar(0.16).add(_TMP2.set(0x101a30));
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
      this.waterMat.color.copy(this.env._waterC || (this.env._waterC = new THREE.Color(this.env.water))).lerp(_C_NIGHT_WATER, n * 0.55);
      this.scene.fog.color.copy(this.env._fogC || (this.env._fogC = new THREE.Color(this.env.fog))).lerp(_C_NIGHT_FOG, n * 0.7);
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
    this._updateWaterWaves(dt);

    const nm = this.waterMat.normalMap;
    nm.offset.y -= speed * dt * 0.045;
    nm.offset.x = Math.sin(this.travel * 0.02) * 0.05;

    // ground textures stream with the boat: 50 v-repeats over a 440-long bank
    // = one repeat every 8.8 units, so offset tracks travel exactly
    const flow = (this.travel / 8.8) % 1;
    this.bankMatL.map.offset.y = flow;
    this.dirtMatL.map.offset.y = flow * 1.0;
    this.shoreMat.map.offset.y = flow;

    while (this._sceneryNextZ < this.travel + CONFIG.SCENERY_DEPTH) {
      this.spawnSceneryRow(this._sceneryNextZ);
      this._sceneryNextZ += this.Q.sceneryStep;
    }

    for (const kind of this._sceneryKinds) {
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
          if (kind === 'windmills' && s.obj.userData.blades) {
            s.obj.userData.blades.rotation.z += dt * 1.8;
          }
          if (kind === 'campfires' && s.obj.userData.flame) {
            const fl = s.obj.userData.flame;
            const flick = 0.75 + Math.sin(performance.now() * 0.011 + s.seed * 9) * 0.18 + Math.random() * 0.06;
            fl.scale.set(0.6 * flick, 0.85 * flick, 1);
          }
        }
      }
    }

    // hot-air balloon drifts across the sky by day (dimmed in rain/snow)
    const b = this.balloon;
    b.position.x += dt * 1.1;
    if (b.position.x > 85) b.position.x = -85;
    b.material.opacity = 0.95 * (1 - this.dayNightMix) * (this.weatherMix > 0.3 ? 0.4 : 1);

    // foam line pulses gently at the waterline
    this.foamMat.opacity = 0.32 + Math.sin(this.travel * 0.15) * 0.12;

    this._updateWeather(dt);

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

    this.camRig.position.x = 0; // camera stays on the middle lane, always
  }

  resize(w, h) {
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }
}
