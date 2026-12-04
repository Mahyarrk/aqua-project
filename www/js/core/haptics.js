/* ============================================================
   AquaRush — Haptics
   Capacitor Haptics on device; navigator.vibrate fallback for
   browser testing. Respects the settings toggle.
   ============================================================ */

let enabled = true;
let Cap = null;
let native = false;

export function initHaptics() {
  try {
    Cap = window.Capacitor;
    if (Cap && Cap.isNativePlatform && Cap.isNativePlatform()) native = true;
  } catch (e) { /* web */ }
}

export function setHapticsEnabled(v) { enabled = !!v; }

function vib(pattern) {
  if (!enabled) return;
  if (native && Cap && Cap.Plugins && Cap.Plugins.Haptics) {
    try {
      // duration = total ms for compound patterns, else the single ms value
      const total = Array.isArray(pattern) ? pattern.reduce((a, b) => a + b, 0) : pattern;
      Cap.Plugins.Haptics.vibrate({ duration: total });
    } catch (e) { /* ignore */ }
    return;
  }
  if (navigator.vibrate) {
    try { navigator.vibrate(pattern); } catch (e) { /* ignore */ }
  }
}

// Light tick: lane change, UI taps
export function hapticLight() { vib(18); }

// Medium: special pickups (call sparingly)
export function hapticMedium() { vib(30); } // kept for future pickups

// Strong: taking a hit
export function hapticHit() { vib([70, 40, 90]); }

// Success: revive, new best
export function hapticSuccess() { vib([30, 50, 30]); }
