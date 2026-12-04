/* Downloads three.module.js (r160) into www/js/vendor/ once, at BUILD time.
   The shipped APK never touches the network — runtime imports are fully local.
   Usage: npm run vendor
   (If three exists in node_modules, it copies from there instead of downloading.)
============================================================ */
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const dir = path.join(__dirname, '..', 'www', 'js', 'vendor');
const dest = path.join(dir, 'three.module.js');
const local = path.join(__dirname, '..', 'node_modules', 'three', 'build', 'three.module.js');
const url = 'https://unpkg.com/three@0.160.0/build/three.module.js';

if (fs.existsSync(dest)) {
  console.log('vendor: three.module.js already present OK');
  process.exit(0);
}

fs.mkdirSync(dir, { recursive: true });

if (fs.existsSync(local)) {
  fs.copyFileSync(local, dest);
  console.log('vendor: copied from node_modules OK');
} else {
  try {
    execSync(`curl -fsSL "${url}" -o "${dest}"`, { stdio: 'inherit' });
    console.log('vendor: downloaded three r160 OK');
  } catch (e) {
    console.error('vendor: FAILED. Run `npm install three` first, or check connection (build-time only).');
    process.exit(1);
  }
}
