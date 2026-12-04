/* ============================================================
   AquaRush — central game config & tuning constants
   ============================================================ */

export const CONFIG = {
  // River / lanes
  LANES: 5,
  LANE_WIDTH: 2.4,            // world units between lane centers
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
  COIN_ROW_MAX: 7,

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
  QUALITY: {
    low:  { pixelRatio: 1.0, waterSegs: 24, fogNear: 30, fireflies: 0,  particles: 0.4, shadowMap: false, birds: 2, sceneryStep: 22, antialias: false },
    med:  { pixelRatio: 1.5, waterSegs: 44, fogNear: 45, fireflies: 60, particles: 1.0, shadowMap: false, birds: 4, sceneryStep: 16, antialias: true  },
    high: { pixelRatio: 2.0, waterSegs: 72, fogNear: 60, fireflies: 140, particles: 1.6, shadowMap: true,  birds: 6, sceneryStep: 11, antialias: true  },
  },

  // Swipe detection
  SWIPE_MIN_PX: 24,

  // Scenery
  SCENERY_DEPTH: 260,

  // Persistence
  STORAGE_KEY: 'aquarush_profile_v1',

  // Audio
  MUSIC_GAIN: 0.5,
  SFX_GAIN: 0.9,

  // Haptics (ms)
  HAPTIC_LIGHT: 18,
  HAPTIC_HIT: [70, 40, 90],

  // Gameplay constants
  COIN_MAGNET_RADIUS: 1.6,     // generous cute pickup radius
  COLLISION_RADIUS: 0.85,
  FISH_JUMP_HEIGHT: 2.2,       // max height of leaping fish
  BIRD_HEIGHT: 2.9,            // flying height of bird hazards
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

// Environment index for a given distance: zones grow slightly each lap
// through all 5, then keep cycling in the same order.
export function envIndexAt(dist) {
  const lap = Math.floor(dist / (CONFIG.ENVIRONMENTS.length * CONFIG.ENV_ZONE_LEN));
  const inLap = dist % (CONFIG.ENVIRONMENTS.length * CONFIG.ENV_ZONE_LEN);
  return Math.floor(inLap / (CONFIG.ENV_ZONE_LEN + lap * 80));
}
