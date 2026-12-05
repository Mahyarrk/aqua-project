<!-- SPDX-License-Identifier: MIT -->
# aqua-project

AquaRush — a 5-lane river-boat endless runner, fully offline, built with
Three.js and Capacitor for Android. The single-agent counterpart of the
zen-pond multi-agent test.

## Run

    npm install
    npm run vendor     # fetch three.module.js once (build-time only)
    npm run serve      # http://localhost:8080

## Test

    node tests/logic.test.mjs

CI runs syntax checks and the logic tests on every push.

## Build APK

    npm run add:android
    npm run sync

Then build in Android Studio. Minimum Android 9. Everything in the game —
art, textures, music, SFX — is procedural; the shipped APK touches no network.
