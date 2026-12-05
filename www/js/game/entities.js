/* ============================================================
   AquaRush — Procedural Entity Factory
   All meshes built from primitives at runtime — cute, rounded,
   medium-detail (not low-poly). Toon materials for the look.
   ============================================================ */

import * as THREE from '../vendor/three.module.js';
import { coinFace, softDot, boostChevron, distanceMarker, duck, toonGradient } from './textures.js';

/* ---------- shared materials ---------- */
const _mats = new Map();
const _GRAD = () => toonGradient();
function toonMat(color, opts = {}) {
  // key must cover every state that changes render behaviour
  const key = [color, opts.opacity ?? 1, opts.emissive ?? 0, opts.emissiveIntensity ?? 1,
               opts.transparent ? 1 : 0, opts.side ?? THREE.FrontSide].join('_');
  if (_mats.has(key)) return _mats.get(key);
  const m = new THREE.MeshToonMaterial({
    color,
    transparent: !!opts.transparent,
    opacity: opts.opacity ?? 1,
    emissive: opts.emissive ?? 0x000000,
    emissiveIntensity: opts.emissiveIntensity ?? 1,
    side: opts.side ?? THREE.FrontSide,
    gradientMap: _GRAD(),
  });
  _mats.set(key, m);
  return m;
}

function eyes(x = 0.1, y = 0.1, z = 0, r = 0.06) {
  // pair of cute googly eyes; parent faces -z
  const g = new THREE.Group();
  for (const side of [-1, 1]) {
    const white = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 12), toonMat(0xffffff));
    white.position.set(side * x, y, z);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(r * 0.45, 10, 10), toonMat(0x1b2a38));
    pupil.position.set(side * x, y - r * 0.08, z - r * 0.8);
    g.add(white, pupil);
  }
  return g;
}

/* ============================================================
   BOAT — the hero. Rounded hull, cabin, chimney, flag, captain.
   ============================================================ */
export function createBoat() {
  const boat = new THREE.Group();

  // hull: long ocean-liner hull (Titanic style) - slim, deep, dark navy
  const hullGeo = new THREE.SphereGeometry(1, 44, 30);
  hullGeo.scale(0.74, 0.72, 1.55);
  const pos = hullGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    if (y < 0) pos.setY(i, y * 1.35); // deeper belly
  }
  hullGeo.computeVertexNormals();
  const hull = new THREE.Mesh(hullGeo, toonMat(0x26314a));
  boat.add(hull);

  // gold waterline stripe
  const stripe = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.05, 10, 40), toonMat(0xffd166));
  stripe.rotation.x = Math.PI / 2;
  stripe.scale.set(0.98, 2.06, 1);
  stripe.position.y = -0.05;
  boat.add(stripe);

  // white superstructure: raised forecastle, long main deck, stepped upper deck, bridge
  const deckMat = toonMat(0xf7f5ef);
  const foreDeck = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.5, 0.75), deckMat);
  foreDeck.position.set(0, 0.56, -1.05);
  boat.add(foreDeck);
  const deck1 = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.3, 2.0), deckMat);
  deck1.position.set(0, 0.5, 0.35);
  boat.add(deck1);
  const deck2 = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.26, 1.5), deckMat);
  deck2.position.set(0, 0.72, 0.2);
  boat.add(deck2);
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.22, 0.5), deckMat);
  bridge.position.set(0, 0.92, -0.85);
  boat.add(bridge);

  // white railings along the main deck edges
  for (const side of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.14, 1.9), deckMat);
    rail.position.set(side * 0.545, 0.72, 0.35);
    boat.add(rail);
  }

  // bridge side windows (glow at night)
  const bwMat = toonMat(0x9fdcff, { emissive: 0xffc966, emissiveIntensity: 0 });
  NightGlow.registerMat(bwMat, 0, 1.2);
  for (const side of [-1, 1]) {
    const bw = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.1, 0.3), bwMat);
    bw.position.set(side * 0.48, 0.92, -0.85);
    boat.add(bw);
  }

  // rows of portholes down the hull sides (Titanic signature) - glow warm at night
  const portMat = toonMat(0x57e0ff, { emissive: 0xffc966, emissiveIntensity: 0 });
  NightGlow.registerMat(portMat, 0, 1.6);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      const pz = -0.85 + i * 0.42;
      const pzr = pz / 1.55;
      const px = 0.72 * Math.sqrt(Math.max(0.06, 1 - 0.07 - pzr * pzr)) + 0.02;
      const ph = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.02, 6, 12), portMat);
      ph.position.set(side * px, 0.18, pz);
      ph.rotation.y = Math.PI / 2;
      boat.add(ph);
    }
  }

  // fore mast (Titanic style)
  const foreMast = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.03, 1.2, 8), toonMat(0x8a5a3b));
  foreMast.position.set(0, 0.95, -1.28);
  foreMast.rotation.x = -0.1;
  boat.add(foreMast);

  // bow lamp + lantern glow halo (glow at night)
  const lampBulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.07, 8, 6),
    toonMat(0xfff3c9, { emissive: 0xffc966, emissiveIntensity: 0 })
  );
  lampBulb.position.set(0, 0.25, -1.45);
  boat.add(lampBulb);
  NightGlow.registerMat(lampBulb.material, 0, 1.8);
  const lantern = new THREE.Sprite(new THREE.SpriteMaterial({
    map: softDot('#ffdf9e'), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  lantern.scale.set(1.4, 1.4, 1);
  lantern.position.set(0, 0.42, -1.45);
  boat.add(lantern);
  NightGlow.registerSprite(lantern, 0.6);

  // four iconic funnels: ochre bodies with black rims
  const funnelMat = toonMat(0xd9a441);
  const rimMat = toonMat(0x22262e);
  for (let i = 0; i < 4; i++) {
    const fz = -0.45 + i * 0.42;
    const fn = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.7, 14), funnelMat);
    fn.position.set(0, 1.2, fz);
    boat.add(fn);
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.125, 0.13, 14), rimMat);
    rim.position.set(0, 1.59, fz);
    boat.add(rim);
  }

  // smoke puffs (animated in game loop)
  const smoke = [];
  const smokeTex = softDot('#f2f6f9');
  for (let i = 0; i < 5; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({
      map: smokeTex, transparent: true, opacity: 0.55, depthWrite: false,
    }));
    s.userData.seed = i / 5;
    boat.add(s);
    smoke.push(s);
  }
  boat.userData.smoke = smoke;

  // flag
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.0, 8), toonMat(0x8a5a3b));
  pole.position.set(0, 1.03, 1.0);
  boat.add(pole);
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.45, 0.28, 8, 1), toonMat(0xff6f91, { side: THREE.DoubleSide }));
  flag.position.set(0.24, 1.28, 1.0);
  boat.add(flag);
  boat.userData.flag = flag;

  // captain in the bow
  const captain = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.14, 0.18, 6, 12), toonMat(0xffffff));
  body.position.y = 0.14;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 14, 12), toonMat(0xf5cfa0));
  head.position.y = 0.5;
  const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.12, 12), toonMat(0xffffff));
  hat.position.y = 0.68;
  const hatBrim = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.03, 12), toonMat(0xffffff));
  hatBrim.position.y = 0.61;
  captain.add(body, head, hat, hatBrim);
  captain.add(eyes(0.06, 0.5, 0.14, 0.045));
  captain.position.set(0, 1.03, -0.95);
  boat.add(captain);
  boat.userData.captain = captain;

  // snow dusting on decks (frost biome only — toggled by the game)
  const snowDust = new THREE.Group();
  const dustMat = toonMat(0xf7fbff);
  const dustSpots = [[0, 0.88, 0.35, 0.34], [0, 0.66, -0.5, 0.3], [0.3, 1.04, -0.85, 0.2], [-0.3, 1.04, -0.85, 0.2]];
  for (const [dx, dy, dz, r] of dustSpots) {
    const d = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), dustMat);
    d.scale.y = 0.35;
    d.position.set(dx, dy, dz);
    snowDust.add(d);
  }
  snowDust.visible = false;
  boat.add(snowDust);
  boat.userData.snowDust = snowDust;

  boat.userData.wobble = 0;
  return boat;
}

/* ============================================================
   COIN — golden star coin, spins & bobs
   ============================================================ */
export function createCoin() {
  const tex = coinFace();
  const face = new THREE.MeshToonMaterial({ map: tex, emissive: 0x664400, emissiveIntensity: 0.4 });
  const side_ = toonMat(0xc77f22);
  const coin = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.1, 36), [side_, side_, face, face, side_, side_]);
  const g = new THREE.Group();
  coin.rotation.x = Math.PI / 2;
  g.add(coin);
  g.userData.type = 'coin';
  g.userData.spin = 1.6 + Math.random() * 1.4;
  g.userData.bob = Math.random() * Math.PI * 2;
  g.userData.coin = coin;
  return g;
}

/* ============================================================
   OBSTACLES
   rock : jump over or dodge
   log  : floating, jump it
   buoy : tall, must switch lanes
   ============================================================ */
export function createRock() {
  const geo = new THREE.IcosahedronGeometry(0.72, 2);
  const pos = geo.attributes.position;
  const rng = () => Math.random();
  const squash = 0.5 + rng() * 0.25;
  for (let i = 0; i < pos.count; i++) {
    const v = new THREE.Vector3().fromBufferAttribute(pos, i);
    v.multiplyScalar(0.85 + rng() * 0.3);
    v.y *= squash;
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  const rock = new THREE.Mesh(geo, toonMat(0x8d99a6));
  rock.position.y = -0.25;
  // mossy cap
  const moss = new THREE.Mesh(
    new THREE.SphereGeometry(0.55, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2.6),
    toonMat(0x6abe4f)
  );
  moss.scale.y = 0.45;
  moss.position.y = 0.72 * squash * 0.8;
  const g = new THREE.Group();
  g.add(rock, moss);
  g.userData.type = 'obstacle';
  g.userData.kind = 'rock';
  return g;
}

export function createLog() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.38, 1.9, 14), toonMat(0x8a5a3b));
  body.rotation.z = Math.PI / 2;
  body.position.y = 0.12;
  g.add(body);
  for (const z of [-0.62, 0.62]) {
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.1, 14), toonMat(0xc99a6b));
    cap.rotation.z = Math.PI / 2;
    cap.position.set(z, 0.12, 0.1);
    g.add(cap);
  }
  // little leaf sprig
  const sprig = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), toonMat(0x7ed957));
  sprig.scale.set(1, 0.6, 1.4);
  sprig.position.set(-0.95, 0.35, 0);
  g.add(sprig);
  g.userData.type = 'obstacle';
  g.userData.kind = 'log';
  return g;
}

export function createBuoy() {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.SphereGeometry(0.55, 24, 18), toonMat(0xff7d5c));
  base.scale.y = 0.75;
  g.add(base);
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.08, 8, 20), toonMat(0xffffff));
  band.rotation.x = Math.PI / 2;
  band.position.y = 0.1;
  g.add(band);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.5, 8), toonMat(0x5a6b7a));
  pole.position.y = 1.0;
  g.add(pole);
  const light = new THREE.Mesh(
    new THREE.SphereGeometry(0.18, 12, 10),
    toonMat(0xffd166, { emissive: 0xff9900, emissiveIntensity: 0.8 })
  );
  NightGlow.registerMat(light.material, 0.8, 2.6);
  light.position.y = 1.8;
  g.add(light);
  const lampGlow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: softDot('#ffd08a'), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  lampGlow.scale.set(2.2, 2.2, 1);
  lampGlow.position.y = 1.8;
  g.add(lampGlow);
  NightGlow.registerSprite(lampGlow, 0.7);
  const crown = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.28, 10), toonMat(0xff7d5c));
  crown.position.y = 2.05;
  g.add(crown);
  g.userData.type = 'obstacle';
  g.userData.kind = 'buoy';
  return g;
}

/* ============================================================
   HAZARDS
   fish : leaps out of water in an arc (dodge lanes or bubble-dive)
   bird : swoops at flight height (dodge lanes or bubble-dive)
   ============================================================ */
export function createFish() {
  const g = new THREE.Group();
  const tint = [0xff8fa8, 0x7cd4ff, 0xffd166][Math.floor(Math.random() * 3)];
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.5, 24, 18), toonMat(tint));
  body.scale.set(0.65, 0.8, 1.15);
  g.add(body);
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.5, 4), toonMat(tint));
  tail.scale.set(0.4, 1, 1);
  tail.rotation.x = Math.PI / 2;
  tail.rotation.z = Math.PI / 4;
  tail.position.z = 0.75;
  g.add(tail);
  const fin = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.4, 4), toonMat(tint));
  fin.scale.set(0.35, 1, 1);
  fin.position.y = 0.5;
  fin.rotation.z = Math.PI / 8;
  g.add(fin);
  g.add(eyes(0.2, 0.1, -0.4, 0.09));
  g.userData.type = 'hazard';
  g.userData.kind = 'fish';
  return g;
}

export function createBird() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.42, 24, 18), toonMat(0xf7f2e7));
  body.scale.set(1, 0.85, 1.25);
  g.add(body);
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.35, 8), toonMat(0xff9f43));
  beak.rotation.x = -Math.PI / 2;
  beak.position.z = -0.6;
  g.add(beak);
  const wings = [];
  for (const side of [-1, 1]) {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.07, 0.45), toonMat(0xe8e0cc));
    wing.geometry.translate(side * 0.35, 0, 0); // pivot at inner edge
    wing.position.x = side * 0.5;
    g.add(wing);
    wings.push(wing);
  }
  const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.22, 6), toonMat(0xff9f43));
  tuft.position.y = 0.42;
  g.add(tuft);
  g.add(eyes(0.15, 0.08, -0.34, 0.08));
  g.userData.type = 'hazard';
  g.userData.kind = 'bird';
  g.userData.wings = wings;
  return g;
}

/* ============================================================
   BUBBLE — wraps the boat during a bubble-dive
   ============================================================ */
export function createBubble() {
  const g = new THREE.Group();
  const mat = new THREE.MeshPhysicalMaterial({
    color: 0xbfefff,
    transparent: true,
    opacity: 0.28,
    roughness: 0.05,
    metalness: 0,
    transmission: 0.6,
    thickness: 0.5,
    side: THREE.DoubleSide,
  });
  const b = new THREE.Mesh(new THREE.SphereGeometry(2.05, 24, 18), mat);
  g.add(b);
  const shine = new THREE.Mesh(
    new THREE.SphereGeometry(2.07, 24, 18),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.07, side: THREE.DoubleSide })
  );
  g.add(shine);
  g.userData.type = 'bubble';
  return g;
}

/* ============================================================
   FX: splash burst sprite pool (pool-managed by game.js)
   ============================================================ */
export function createSplashPool(count = 14) {
  const tex = softDot('#dff4ff');
  const pool = [];
  for (let i = 0; i < count; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({
      map: tex, transparent: true, opacity: 0, depthWrite: false,
    }));
    s.scale.set(0.5, 0.5, 0.5);
    s.visible = false;
    pool.push({ sprite: s, life: 0, vel: new THREE.Vector3() });
  }
  return pool;
}

/* ============================================================
   POWER-UPS & EXTRAS
   magnet : horseshoe token, 8 s coin attraction
   shield : cyan ring token, one-hit protection
   boost  : river chevron pad, speed surge
   gduck  : golden duck, big coin bonus on near pass
   marker : checkpoint stone with distance plaque
   ============================================================ */
function tokenBase(spinMat, glowColor) {
  const g = new THREE.Group();
  g.userData.type = 'powerup';
  g.userData.spin = 2.0 + Math.random();
  return g;
}

export function createMagnet() {
  const g = tokenBase();
  const horseshoe = new THREE.Mesh(
    new THREE.TorusGeometry(0.32, 0.11, 10, 20, Math.PI),
    toonMat(0xe05555)
  );
  horseshoe.rotation.z = Math.PI; // opening faces down
  g.add(horseshoe);
  for (const sx of [-0.32, 0.32]) {
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, 0.22), toonMat(0xf7f5ef));
    tip.position.set(sx, -0.16, 0);
    g.add(tip);
  }
  g.userData.kind = 'magnet';
  return g;
}

export function createShieldToken() {
  const g = tokenBase();
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.09, 10, 24), toonMat(0x7cd4ff));
  g.add(ring);
  const core = new THREE.Mesh(
    new THREE.SphereGeometry(0.16, 12, 10),
    toonMat(0xbfefff, { emissive: 0x7cd4ff, emissiveIntensity: 0.6 })
  );
  g.add(core);
  g.userData.kind = 'shield';
  return g;
}

export function createBoostPad() {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({
    map: boostChevron(), transparent: true, opacity: 0.95, depthWrite: false,
  });
  const pad = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 2.6), mat);
  pad.rotation.x = -Math.PI / 2;
  pad.position.y = 0.06;
  g.add(pad);
  g.userData.type = 'powerup';
  g.userData.kind = 'boost';
  return g;
}

export function createGoldenDuck() {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({
    map: duck(), color: 0xffd166, transparent: true, depthWrite: false,
  }));
  s.scale.set(1.2, 1.2, 1);
  const g = new THREE.Group();
  s.position.y = 0.35;
  g.add(s);
  g.userData.type = 'powerup';
  g.userData.kind = 'gduck';
  return g;
}

export function createMarker(meters) {
  const g = new THREE.Group();
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 1.3, 8), toonMat(0x6b7684));
  post.position.y = 0.65;
  g.add(post);
  const plaque = new THREE.Sprite(new THREE.SpriteMaterial({
    map: distanceMarker(meters), transparent: true, depthWrite: false,
  }));
  plaque.scale.set(1.7, 0.85, 1);
  plaque.position.y = 1.6;
  g.add(plaque);
  g.userData.type = 'marker';
  g.userData.kind = 'marker';
  return g;
}

/* ============================================================
   NightGlow — registry of emissive materials & glow sprites.
   world.onNightGlow(n) drives setNight(n) each frame:
   emissiveIntensity lerps day->night, glow sprites fade in.
   ============================================================ */
export const NightGlow = {
  _mats: [],
  _sprites: [],
  registerMat(mat, dayVal, nightVal) { this._mats.push({ mat, dayVal, nightVal }); },
  registerSprite(sprite, maxOpacity) { this._sprites.push({ sprite, maxOpacity }); },
  setNight(n) {
    for (const m of this._mats) m.mat.emissiveIntensity = m.dayVal + (m.nightVal - m.dayVal) * n;
    for (const s of this._sprites) s.sprite.material.opacity = s.maxOpacity * n;
  },
};
