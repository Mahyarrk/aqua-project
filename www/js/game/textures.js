/* ============================================================
   AquaRush — Procedural Texture Factory
   Every texture in the game is drawn on a canvas at runtime.
   Zero image files → tiny APK, fully offline, no licensing.
   ============================================================ */

import * as THREE from '../vendor/three.module.js';

const cache = new Map();

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

function finish(c, repeat) {
  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  if (repeat) {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat[0], repeat[1]);
  }
  return tex;
}

// Deterministic pseudo-random for stable noise
function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/* ---------- Water normal map: tileable soft ripples ---------- */
export function waterNormal() {
  if (cache.has('waterNormal')) return cache.get('waterNormal');
  const S = 256;
  const c = makeCanvas(S, S);
  const x = c.getContext('2d');
  const img = x.createImageData(S, S);
  const d = img.data;
  const rng = makeRng(7331);

  // height field from a few sine waves (tileable by whole periods)
  const height = (u, v) =>
    Math.sin(u * Math.PI * 2 * 3 + Math.sin(v * Math.PI * 2 * 2) * 1.5) * 0.45 +
    Math.sin(v * Math.PI * 2 * 4 + Math.sin(u * Math.PI * 2 * 3) * 1.2) * 0.35 +
    Math.sin((u + v) * Math.PI * 2 * 5) * 0.20;

  const H = new Float32Array(S * S);
  let min = 1e9, max = -1e9;
  for (let j = 0; j < S; j++) {
    for (let i = 0; i < S; i++) {
      const h = height(i / S, j / S) + (rng() - 0.5) * 0.08;
      H[j * S + i] = h;
      if (h < min) min = h;
      if (h > max) max = h;
    }
  }
  for (let j = 0; j < S; j++) {
    for (let i = 0; i < S; i++) {
      const idx = j * S + i;
      const hl = H[j * S + ((i - 1 + S) % S)];
      const hr = H[j * S + ((i + 1) % S)];
      const hd = H[((j - 1 + S) % S) * S + i];
      const hu = H[((j + 1) % S) * S + i];
      const nx = (hl - hr) * 1.6;
      const ny = (hd - hu) * 1.6;
      const nz = 1.0;
      const len = Math.hypot(nx, ny, nz);
      const p = idx * 4;
      d[p]     = ((nx / len) * 0.5 + 0.5) * 255;
      d[p + 1] = ((ny / len) * 0.5 + 0.5) * 255;
      d[p + 2] = ((nz / len) * 0.5 + 0.5) * 255;
      d[p + 3] = 255;
    }
  }
  x.putImageData(img, 0, 0);
  const tex = finish(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  cache.set('waterNormal', tex);
  return tex;
}

/* ---------- Sky gradient (scene background) ---------- */
export function skyGradient(top, mid, bottom) {
  const key = 'sky_' + top + '_' + mid + '_' + bottom;
  if (cache.has(key)) return cache.get(key);
  const c = makeCanvas(16, 512);
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0, '#' + top.toString(16).padStart(6, '0'));
  g.addColorStop(0.55, '#' + mid.toString(16).padStart(6, '0'));
  g.addColorStop(1, '#' + bottom.toString(16).padStart(6, '0'));
  x.fillStyle = g;
  x.fillRect(0, 0, 16, 512);
  const tex = finish(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  cache.set(key, tex);
  return tex;
}

/* ---------- Coin face: gold disc with cute star ---------- */
export function coinFace() {
  if (cache.has('coin')) return cache.get('coin');
  const S = 128;
  const c = makeCanvas(S, S);
  const x = c.getContext('2d');
  const cx = S / 2, cy = S / 2;

  const g = x.createRadialGradient(cx - 18, cy - 18, 8, cx, cy, S / 2);
  g.addColorStop(0, '#ffe9a3');
  g.addColorStop(0.6, '#ffd166');
  g.addColorStop(1, '#e8a53a');
  x.fillStyle = g;
  x.beginPath(); x.arc(cx, cy, S / 2 - 4, 0, Math.PI * 2); x.fill();

  x.strokeStyle = '#c77f22';
  x.lineWidth = 6;
  x.beginPath(); x.arc(cx, cy, S / 2 - 7, 0, Math.PI * 2); x.stroke();

  x.fillStyle = '#fff7d6';
  x.strokeStyle = '#e8a53a'; x.lineWidth = 4;
  x.translate(cx, cy);
  x.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? 34 : 15;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    x[i === 0 ? 'moveTo' : 'lineTo'](Math.cos(a) * r, Math.sin(a) * r);
  }
  x.closePath(); x.fill(); x.stroke();

  const tex = finish(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  cache.set('coin', tex);
  return tex;
}

/* ---------- Soft round sprite (particles, sparkles, bubbles, fireflies) ---------- */
export function softDot(color = '#ffffff', glow = true) {
  const key = 'dot_' + color + '_' + glow;
  if (cache.has(key)) return cache.get(key);
  const S = 64;
  const c = makeCanvas(S, S);
  const x = c.getContext('2d');
  const g = x.createRadialGradient(S/2, S/2, 0, S/2, S/2, S/2);
  g.addColorStop(0, color);
  g.addColorStop(glow ? 0.35 : 0.5, color + 'cc');
  g.addColorStop(1, color + '00');
  x.fillStyle = g;
  x.fillRect(0, 0, S, S);
  const tex = finish(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  cache.set(key, tex);
  return tex;
}

/* ---------- Fluffy cloud sprite ---------- */
export function cloud() {
  if (cache.has('cloud')) return cache.get('cloud');
  const W = 256, H = 128;
  const c = makeCanvas(W, H);
  const x = c.getContext('2d');
  x.fillStyle = 'rgba(255,255,255,0.95)';
  const rng = makeRng(4242);
  const blobs = 7;
  for (let i = 0; i < blobs; i++) {
    const bx = 30 + (i / (blobs - 1)) * (W - 60) + (rng() - 0.5) * 20;
    const by = H * 0.62 - Math.sin((i / (blobs - 1)) * Math.PI) * H * 0.28 + (rng() - 0.5) * 10;
    const br = 22 + rng() * 26;
    x.beginPath(); x.arc(bx, by, br, 0, Math.PI * 2); x.fill();
  }
  x.globalCompositeOperation = 'destination-out';
  x.fillRect(0, H * 0.82, W, H * 0.18);
  const tex = finish(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  cache.set('cloud', tex);
  return tex;
}

/* ---------- Duck sprite for scenery ---------- */
export function duck() {
  if (cache.has('duck')) return cache.get('duck');
  const S = 128;
  const c = makeCanvas(S, S);
  const x = c.getContext('2d');
  // body
  x.fillStyle = '#f7f2e7';
  x.beginPath(); x.ellipse(64, 78, 38, 26, -0.15, 0, Math.PI * 2); x.fill();
  // tail
  x.beginPath(); x.ellipse(30, 70, 14, 10, -0.5, 0, Math.PI * 2); x.fill();
  // head
  x.beginPath(); x.arc(92, 46, 20, 0, Math.PI * 2); x.fill();
  // eye
  x.fillStyle = '#2b2b2b';
  x.beginPath(); x.arc(99, 43, 3.2, 0, Math.PI * 2); x.fill();
  // beak
  x.fillStyle = '#ff9f43';
  x.beginPath(); x.moveTo(110, 46); x.lineTo(124, 50); x.lineTo(110, 54); x.closePath(); x.fill();
  // wing
  x.fillStyle = '#e8e0cc';
  x.beginPath(); x.ellipse(60, 76, 20, 12, -0.2, 0, Math.PI * 2); x.fill();
  const tex = finish(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  cache.set('duck', tex);
  return tex;
}

/* ---------- Hot-air balloon sprite (drifting landmark) ---------- */
export function balloon() {
  if (cache.has('balloon')) return cache.get('balloon');
  const W = 128, H = 192;
  const c = makeCanvas(W, H);
  const x = c.getContext('2d');
  // envelope: vertical stripes in a rounded teardrop
  const stripes = ['#ff8fa8', '#ffd166', '#7cd4ff', '#ff8fa8', '#ffd166', '#7cd4ff'];
  const sw = W / stripes.length;
  x.beginPath();
  x.moveTo(W / 2, 4);
  x.bezierCurveTo(W + 6, 10, W + 6, 96, W / 2, 118);
  x.bezierCurveTo(-6, 96, -6, 10, W / 2, 4);
  x.save();
  x.clip();
  for (let i = 0; i < stripes.length; i++) { x.fillStyle = stripes[i]; x.fillRect(i * sw, 0, sw + 1, 130); }
  x.restore();
  // ropes + basket
  x.strokeStyle = '#8a5a3b'; x.lineWidth = 3;
  x.beginPath();
  x.moveTo(W/2 - 18, 112); x.lineTo(W/2 - 12, 138);
  x.moveTo(W/2 + 18, 112); x.lineTo(W/2 + 12, 138);
  x.stroke();
  x.fillStyle = '#9a6238';
  x.fillRect(W/2 - 16, 138, 32, 24);
  const tex = finish(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  cache.set('balloon', tex);
  return tex;
}

/* ---------- Rain streak sprite (weather) ---------- */
export function rainStreak() {
  if (cache.has('rain')) return cache.get('rain');
  const W = 8, H = 40;
  const c = makeCanvas(W, H);
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, 'rgba(190,220,255,0)');
  g.addColorStop(0.4, 'rgba(190,220,255,0.9)');
  g.addColorStop(1, 'rgba(190,220,255,0)');
  x.fillStyle = g;
  x.fillRect(3, 0, 2.5, H);
  const tex = finish(c);
  cache.set('rain', tex);
  return tex;
}

/* ---------- Boost pad chevron (river surface) ---------- */
export function boostChevron() {
  if (cache.has('boost')) return cache.get('boost');
  const S = 128;
  const c = makeCanvas(S, S);
  const x = c.getContext('2d');
  for (let i = 0; i < 2; i++) {
    const y0 = 30 + i * 44;
    x.beginPath();
    x.moveTo(14, y0 + 34);
    x.lineTo(S / 2, y0);
    x.lineTo(S - 14, y0 + 34);
    x.lineTo(S - 14, y0 + 52);
    x.lineTo(S / 2, y0 + 18);
    x.lineTo(14, y0 + 52);
    x.closePath();
    x.fillStyle = i === 0 ? 'rgba(124,255,158,0.95)' : 'rgba(124,255,158,0.6)';
    x.fill();
  }
  const tex = finish(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  cache.set('boost', tex);
  return tex;
}

/* ---------- Distance marker text (checkpoint stones) ---------- */
export function distanceMarker(meters) {
  const key = 'dist_' + meters;
  if (cache.has(key)) return cache.get(key);
  const W = 256, H = 128;
  const c = makeCanvas(W, H);
  const x = c.getContext('2d');
  // rounded stone plaque
  x.fillStyle = 'rgba(60,72,86,0.92)';
  x.beginPath();
  x.roundRect(8, 14, W - 16, H - 28, 26);
  x.fill();
  x.strokeStyle = '#c9d6e2';
  x.lineWidth = 6;
  x.stroke();
  x.fillStyle = '#ffffff';
  x.font = '900 58px system-ui, sans-serif';
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.fillText(meters + ' m', W / 2, H / 2 + 2);
  const tex = finish(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  cache.set(key, tex);
  return tex;
}

/* ---------- toon shading gradient (4-tone, shared) ---------- */
export function toonGradient() {
  if (cache.has('gradient')) return cache.get('gradient');
  const data = new Uint8Array([
    90, 90, 90, 255,      // shadow
    150, 150, 150, 255,
    205, 205, 205, 255,   // mid
    255, 255, 255, 255,   // lit
  ]);
  const tex = new THREE.DataTexture(data, 4, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  cache.set('gradient', tex);
  return tex;
}

/* ---------- tiled ground textures (banks, dirt, sand, rock) ---------- */
function speckleTex(key, base, fills, blades) {
  if (cache.has(key)) return cache.get(key);
  const S = 256;
  const c = makeCanvas(S, S);
  const x = c.getContext('2d');
  x.fillStyle = base;
  x.fillRect(0, 0, S, S);
  const rng = makeRng(key.length * 7331 + fills.length);
  for (const [col, n, r] of fills) {
    x.fillStyle = col;
    for (let i = 0; i < n; i++) {
      x.beginPath();
      x.arc(rng() * S, rng() * S, r * (0.5 + rng()), 0, Math.PI * 2);
      x.fill();
    }
  }
  if (blades) {
    // grass blades: short angled strokes
    x.strokeStyle = blades; x.lineWidth = 1.4;
    for (let i = 0; i < 260; i++) {
      const bx = rng() * S, by = rng() * S;
      x.beginPath();
      x.moveTo(bx, by);
      x.lineTo(bx + (rng() - 0.5) * 5, by - 4 - rng() * 5);
      x.stroke();
    }
  }
  const tex = finish(c, [12, 50]);
  tex.colorSpace = THREE.SRGBColorSpace;
  cache.set(key, tex);
  return tex;
}

// NEUTRAL GREYSCALE maps: the environment color tints them per biome
export function grassTexture() {
  return speckleTex('grass', '#f2f2f2', [
    ['#c9c9c9', 110, 8], ['#ffffff', 70, 5], ['#b0b0b0', 60, 10],
  ], 'rgba(120,120,120,0.85)');
}

export function dirtTexture() {
  return speckleTex('dirt', '#e8dcd0', [
    ['#c2ac93', 90, 10], ['#f5ece1', 50, 6], ['#a8927a', 50, 12], ['#efe3d2', 30, 4],
  ]);
}

export function sandTexture() {
  return speckleTex('sand', '#f4f0e6', [
    ['#d8d2c0', 130, 3], ['#fdfaf1', 80, 3], ['#c8c1a8', 50, 4],
  ]);
}

export function rockTexture() {
  return speckleTex('rock', '#eceff2', [
    ['#c5cfd7', 80, 10], ['#f8fafb', 60, 6], ['#aebbc5', 55, 13], ['#ffffff', 25, 3],
  ]);
}

/* ---------- end textures ---------- */