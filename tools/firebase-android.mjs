#!/usr/bin/env node
/* Connects the two Android apps to your Firebase project, for notifications.
 *   node tools\firebase-android.mjs path\to\google-services.json
 * In the Firebase console, add two Android apps with the package names com.rabbitotg.customer and com.rabbitotg.worker,
 * then download google-services.json (after adding both, one file holds both apps).
 *
 * What it does: writes apps/<app>/android/app/src/main/res/values/firebase.xml with the values Firebase reads when the
 * app starts. That is all Google's "google-services" build plugin would do; doing it here means the Android build
 * files stay as they are. These values are not secret (they are inside every copy of the app), but they identify your
 * project. Run it again if you download a new google-services.json. Then rebuild the apps. */
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const APPS = { customer: 'com.rabbitotg.customer', worker: 'com.rabbitotg.worker' };
const file = (process.argv[2] || '').replace(/^["']|["']$/g, '');
if (!file) {
  console.log('Usage: node tools\\firebase-android.mjs path\\to\\google-services.json');
  process.exit(1);
}
let g;
try {
  g = JSON.parse(readFileSync(file, 'utf8'));
} catch (e) {
  console.log('Could not read that file as JSON: ' + e.message);
  process.exit(1);
}
const p = g.project_info || {};
if (!p.project_number || !p.project_id || !Array.isArray(g.client)) {
  console.log('That does not look like a google-services.json from Firebase.');
  process.exit(1);
}
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
let done = 0;
for (const [app, pkg] of Object.entries(APPS)) {
  const c = g.client.find(x => x.client_info?.android_client_info?.package_name === pkg);
  if (!c) {
    console.log(
      `Not in this file: ${pkg}. Add it as an Android app in Firebase, download the file again, run this again.`
    );
    continue;
  }
  const key = (c.api_key || [])[0]?.current_key;
  const values = {
    google_app_id: c.client_info.mobilesdk_app_id,
    gcm_defaultSenderId: p.project_number,
    project_id: p.project_id,
    google_api_key: key,
    google_crash_reporting_api_key: key,
    google_storage_bucket: p.storage_bucket
  };
  const lines = Object.entries(values)
    .filter(([, v]) => v)
    .map(([k, v]) => `    <string name="${k}" translatable="false">${esc(v)}</string>`);
  const out = join(ROOT, 'apps', app, 'android', 'app', 'src', 'main', 'res', 'values', 'firebase.xml');
  writeFileSync(
    out,
    `<?xml version="1.0" encoding="utf-8"?>\n<!-- Firebase project ${esc(p.project_id)}: written by tools/firebase-android.mjs from google-services.json. -->\n<resources>\n${lines.join('\n')}\n</resources>\n`
  );
  console.log(`${app} app connected (${pkg}).`);
  done++;
}
if (done)
  console.log(
    '\nNow rebuild the apps (see apps/README.md). Notifications also need the server key: run node tools\\setup.mjs.'
  );
process.exit(done === 2 ? 0 : 1);
