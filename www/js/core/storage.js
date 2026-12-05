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

export { platform as storagePlatform }; // dev/diagnostic visibility

export const DEFAULT_PROFILE = {
  name: '',
  bestScore: 0,
  bank: 0,            // coins stored across runs (shop + revive)
  runs: 0,
  totalCoins: 0,
  streak: 0,          // consecutive days played
  lastDay: '',        // date string of the last played day
  missions: [],       // 3 active mission ids
  achievements: [],   // unlocked achievement ids
  upgrades: { magnet: 0, hearts: 0, trail: 0 },  // shop levels
  totalDistance: 0,   // lifetime meters
  bestStreakRun: 0,   // best daily-streak value reached
  ghostRun: null,     // lane log of the best run: [{t, lane}...]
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
    return parseSafe(res.value);
  }
  return parseSafe(localStorage.getItem(KEY));
}

// corrupt/truncated stored data must not brick boot — fall back to defaults
function parseSafe(raw) {
  if (!raw) return null;
  try { return JSON.parse(raw); } catch (e) { return null; }
}

let writeQueue = Promise.resolve();
async function writeRaw(data) {
  // serialize writes so a slow earlier write can't land after a newer one
  const json = JSON.stringify(data);
  writeQueue = writeQueue.then(() => doWrite(json), () => doWrite(json));
  return writeQueue;
}

async function doWrite(json) {
  if (platform === 'native') {
    const { Preferences } = Cap.Plugins;
    await Preferences.set({ key: KEY, value: json });
  } else {
    localStorage.setItem(KEY, json);
  }
}

// clamp/coerce a settings value to its expected type, else fall back to default
function norm(defaults, saved) {
  const out = { ...defaults };
  for (const k of Object.keys(defaults)) {
    const v = saved?.[k];
    const d = defaults[k];
    if (typeof d === 'number' && Number.isFinite(v)) out[k] = Math.min(Math.max(v, 0), k === 'sensitivity' ? 10 : 100);
    else if (typeof d === 'boolean') out[k] = typeof v === 'boolean' ? v : d;
    else if (typeof d === 'string' && typeof v === 'string') out[k] = v;
  }
  return out;
}

export async function loadProfile() {
  const data = await readRaw();
  if (!data || typeof data !== 'object') return null;
  // merge with defaults so new setting keys survive app updates, then normalize types
  return {
    ...DEFAULT_PROFILE,
    ...data,
    settings: norm(DEFAULT_PROFILE.settings, data.settings || {}),
    bank: Number.isFinite(data.bank) ? data.bank : 0,
    bestScore: Number.isFinite(data.bestScore) ? data.bestScore : 0,
    runs: Number.isFinite(data.runs) ? data.runs : 0,
    totalCoins: Number.isFinite(data.totalCoins) ? data.totalCoins : 0,
    name: typeof data.name === 'string' ? data.name : '',
    streak: Number.isFinite(data.streak) ? data.streak : 0,
    lastDay: typeof data.lastDay === 'string' ? data.lastDay : '',
    missions: Array.isArray(data.missions) ? data.missions : [],
    achievements: Array.isArray(data.achievements) ? data.achievements : [],
    upgrades: {
      magnet: Number.isFinite(data.upgrades?.magnet) ? data.upgrades.magnet : 0,
      hearts: Number.isFinite(data.upgrades?.hearts) ? data.upgrades.hearts : 0,
      trail: Number.isFinite(data.upgrades?.trail) ? data.upgrades.trail : 0,
    },
    totalDistance: Number.isFinite(data.totalDistance) ? data.totalDistance : 0,
    bestStreakRun: Number.isFinite(data.bestStreakRun) ? data.bestStreakRun : 0,
    ghostRun: Array.isArray(data.ghostRun) ? data.ghostRun : null,
  };
}

export async function saveProfile(profile) {
  await writeRaw(profile);
}

export function wipeProfile() {
  const fresh = JSON.parse(JSON.stringify(DEFAULT_PROFILE));
  clearTimeout(flushTimer);
  cache = fresh;
  flushTimer = setTimeout(() => saveProfile(cache), 400);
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
  flushTimer = setTimeout(() => { if (cache) saveProfile(cache); }, 400);
}

// immediate save for app-background: cancels any pending debounced flush so
// the two writes can't interleave out of order
export function saveNow() {
  clearTimeout(flushTimer);
  if (cache) return saveProfile(cache);
}

// Name validation: trim, collapse spaces, clamp length, strip control chars
export function sanitizeName(raw) {
  return String(raw || '')
    .replace(/[\u0000-\u001f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 16);
}
