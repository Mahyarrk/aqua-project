/* ============================================================
   AquaRush — offline persistence
   Uses Capacitor Preferences when running in the APK,
   falls back to localStorage for browser testing.
   Single profile, created at first launch.
   ============================================================ */

const KEY = 'aquarush_profile_v1';

let platform = 'web';
let Cap = null;

export async function initStorage() {
  try {
    Cap = window.Capacitor;
    if (Cap && Cap.isNativePlatform && Cap.isNativePlatform()) platform = 'native';
  } catch (e) { /* stay web */ }
}

export function isNative() { return platform === 'native'; }

const DEFAULT_PROFILE = {
  name: '',
  bestScore: 0,
  bestCoins: 0,
  bank: 0,            // coins stored across runs (for future shop + revive)
  runs: 0,
  totalCoins: 0,
  settings: {
    music: 70,
    sfx: 90,
    haptics: true,
    quality: 'med',
    daynight: 'auto',   // auto | day | night
    sensitivity: 5,      // 1..10
    showFps: false,
  },
};

async function readRaw() {
  if (platform === 'native') {
    const { Preferences } = Cap.Plugins;
    const res = await Preferences.get({ key: KEY });
    return res.value ? JSON.parse(res.value) : null;
  }
  const raw = localStorage.getItem(KEY);
  return raw ? JSON.parse(raw) : null;
}

async function writeRaw(data) {
  const json = JSON.stringify(data);
  if (platform === 'native') {
    const { Preferences } = Cap.Plugins;
    await Preferences.set({ key: KEY, value: json });
  } else {
    localStorage.setItem(KEY, json);
  }
}

export async function loadProfile() {
  const data = await readRaw();
  if (!data) return null;
  // merge with defaults so new setting keys survive app updates
  return {
    ...DEFAULT_PROFILE,
    ...data,
    settings: { ...DEFAULT_PROFILE.settings, ...(data.settings || {}) },
  };
}

export async function saveProfile(profile) {
  await writeRaw(profile);
}

export async function wipeProfile() {
  const fresh = JSON.parse(JSON.stringify(DEFAULT_PROFILE));
  await writeRaw(fresh);
  return fresh;
}

// In-memory profile cache so gameplay code can read/write synchronously,
// with a debounced flush to disk.
let cache = null;
let flushTimer = null;

export function setCache(p) { cache = p; }
export function getCache() { return cache; }

export function flushSoon() {
  clearTimeout(flushTimer);
  flushTimer = setTimeout(() => saveProfile(cache), 400);
}

// Name validation: trim, collapse spaces, clamp length, strip control chars
export function sanitizeName(raw) {
  return String(raw || '')
    .replace(/[\u0000-\u001f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 16);
}
