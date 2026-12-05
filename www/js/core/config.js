/* ============================================================
   AquaRush — central game config & tuning constants
   ============================================================ */

export const CONFIG = {
  // River / lanes
  LANES: 5,
  LANE_WIDTH: 1.6,            // world units between lane centers (fits fixed cam)
  RIVER_HALF: 6.4,             // half-width of visible water

  // Boat movement
  LANE_LERP: 9.0,              // how fast boat slides to a new lane
  JUMP_HEIGHT: 2.6,
  JUMP_TIME: 0.62,             // seconds up+down
  DIVE_TIME: 1.05,             // seconds underwater (bubble)

  // Difficulty ramp
  SPEED_START: 11.0,           // units / sec
  SPEED_MAX: 30.0,
  SPEED_RAMP_DIST: 2600.0,     // distance over which speed maxes
  DENSITY_START: 0.85,         // obstacle spawns per 10 lanes at start
  DENSITY_MAX: 2.1,

  // Spawning
  SPAWN_AHEAD: 90.0,           // how far ahead of the boat things spawn
  DESPAWN_BEHIND: 14.0,
  COIN_ROW_MIN: 3,
  COIN_ROW_MAX: 5,
  COIN_ROW_CHANCE: 0.5,        // probability a row carries coins (economy valve)

  // Health / revive
  MAX_HEARTS: 2,
  RECOVERY_TIME: 4.0,          // seconds of safe time after 1 hit
  REVIVE_COST: 500,
  REVIVE_GRACE: 2.5,            // invincibility seconds after revive

  // Environments: swapped the longer the run lasts
  ENVIRONMENTS: [
    { key: 'meadow',  name: 'Sunny Meadow',   water: 0x1ec8f7, water2: 0x8ff4ff, fog: 0x9fe8ff, sky: 0x38b6ff, grass: 0x4ee34a, tree: 0x22c23c, trunk: 0x9a6238, flower: true  },
    { key: 'jungle',  name: 'Lush Jungle',    water: 0x0fc9a4, water2: 0x6cffd2, fog: 0x7df0c0, sky: 0x3fe88e, grass: 0x23c93c, tree: 0x0c9c30, trunk: 0x7a4a28, flower: true  },
    { key: 'sunset',  name: 'Sunset Cliffs',  water: 0xff7f4f, water2: 0xffd08a, fog: 0xffc890, sky: 0xff8f4f, grass: 0xf0b840, tree: 0xd07f30, trunk: 0x8f4a20, flower: true  },
    { key: 'twilight',name: 'Twilight Marsh', water: 0x4f5ff0, water2: 0x9fa8ff, fog: 0x7f8ae8, sky: 0x4f5fe8, grass: 0x2fa88f, tree: 0x0f7a63, trunk: 0x5a3a5a, flower: true  },
    { key: 'frost',   name: 'Frost Peaks',    water: 0x2fc8f0, water2: 0xb0f4ff, fog: 0xc0ecff, sky: 0x54c8f5, grass: 0xb0ecff, tree: 0x3fb0d8, trunk: 0x8fb0c8, flower: false },
  ],
  ENV_ZONE_LEN: 600.0,         // meters per environment zone (grows a bit each lap)

  // Quality presets (Low targets Android 9 midrangers at 60fps)
  // waterSegs: water plane subdivision — >24 enables live wave displacement
  QUALITY: {
    low:  { pixelRatio: 1.0, waterSegs: 24, fogNear: 30, fireflies: 0,  particles: 0.4, shadowMap: false, birds: 2, sceneryStep: 14, antialias: false },
    med:  { pixelRatio: 1.5, waterSegs: 52, fogNear: 38, fireflies: 60, particles: 1.0, shadowMap: false, birds: 4, sceneryStep: 9,  antialias: true  },
    high: { pixelRatio: 2.0, waterSegs: 72, fogNear: 60, fireflies: 140, particles: 1.6, shadowMap: true,  birds: 6, sceneryStep: 7,  antialias: true  },
  },

  // Swipe detection
  SWIPE_MIN_PX: 24,

  // Scenery
  SCENERY_DEPTH: 260,

  // Audio
  MUSIC_GAIN: 0.5,
  SFX_GAIN: 0.9,

  // Gameplay constants
  FISH_JUMP_HEIGHT: 2.2,       // max height of leaping fish
  BIRD_HEIGHT: 2.9,            // flying height of bird hazards

  // Power-ups & extras
  MAGNET_TIME: 8.0,            // base seconds of coin attraction (shop adds +2/level)
  MAGNET_RANGE: 12.0,          // z-range of the magnet pull
  BOOST_TIME: 2.0,             // seconds of speed surge
  BOOST_MULT: 1.5,
  NEAR_MISS_POINTS: 5,
  NEAR_MISS_SLOWMO: 0.35,      // seconds of slow-motion blip
  GOLDEN_DUCK_COINS: 50,
  CHECKPOINT_EVERY: 500,       // meters between checkpoint stones
  MISSION_REWARD: 100,

  // Shop (costs per level; levels capped by array length)
  SHOP: [
    { id: 'magnet', name: 'Magnet Time', desc: '+2 s coin magnet per level', costs: [300, 600, 1000] },
    { id: 'hearts', name: 'Third Heart', desc: 'Sail with 3 hearts', costs: [1500] },
    { id: 'trail',  name: 'Wake Color', desc: 'Gold, cyan, pink wake', costs: [200, 400, 800] },
  ],
  TRAIL_COLORS: [0xeaf8ff, 0xffd166, 0x7cd4ff, 0xff6f91],

  // River drift: gentle pseudo-curvature so the run never feels dead straight
  DRIFT_AMPLITUDE: 1.0,        // camera lateral sway (world units)
  DRIFT_ROLL: 0.025,           // camera roll (radians)
  MISSIONS: [
    { id: 'coins40', text: 'Collect 40 coins in one run', goal: 40 },
    { id: 'dist1000', text: 'Sail 1000 m in one run', goal: 1000 },
    { id: 'buoys10', text: 'Pass 10 buoys in one run', goal: 10 },
    { id: 'nearmiss3', text: '3 near-misses in one run', goal: 3 },
    { id: 'dist2000', text: 'Sail 2000 m in one run', goal: 2000 },
  ],
  ACHIEVEMENTS: [
    { id: 'first_revive', text: 'Back from the Deep — first revive' },
    { id: 'dist1000', text: 'Sailor — 1000 m in one run' },
    { id: 'dist2500', text: 'Captain — 2500 m in one run' },
    { id: 'bank2000', text: 'Treasury — 2000 coins banked' },
    { id: 'night', text: 'Night Owl — a run under the stars' },
    { id: 'frost', text: 'Meet the Snowman — reach Frost Peaks' },
  ],
};

// Distance-based helpers ----------------------------------------
export function speedAt(dist) {
  const t = Math.min(dist / CONFIG.SPEED_RAMP_DIST, 1);
  return CONFIG.SPEED_START + (CONFIG.SPEED_MAX - CONFIG.SPEED_START) * t;
}

export function densityAt(dist) {
  const t = Math.min(dist / CONFIG.SPEED_RAMP_DIST, 1);
  return CONFIG.DENSITY_START + (CONFIG.DENSITY_MAX - CONFIG.DENSITY_START) * t;
}

// Environment index for a given distance: fixed 600 m zones cycling all 5.
export function envIndexAt(dist) {
  return Math.floor(dist / CONFIG.ENV_ZONE_LEN) % CONFIG.ENVIRONMENTS.length;
}
