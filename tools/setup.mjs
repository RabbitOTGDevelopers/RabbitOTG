#!/usr/bin/env node
/* One-command setup and deploy for Cloudflare (free plan): database, secrets, website and backend.
 *   Windows: open the project folder, type  cmd  in the address bar, press Enter, then run:   node tools\setup.mjs
 * Safe to run again: it only redeploys, and never changes secrets that already exist (changing them would lock you out of stored HKIDs). */
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { createInterface } from 'node:readline/promises';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PROJECT = 'rabbitotg',
  DB = 'rabbitotg';
const WRANGLER = (process.env.WRANGLER_CMD || 'npx --yes wrangler@4.156.0').split(' '); // tests point this at a stand-in
const SECRETS_FILE = join(ROOT, 'RabbitOTG-SECRETS-SAVE-THEN-DELETE.txt');
const win = process.platform === 'win32';

const say = m => console.log(m);
// One reader for every question. Lines are queued, so answers typed (or piped) ahead are not lost; if the input ends,
// the remaining questions get an empty answer (= skip).
let reader = null,
  ended = false,
  waiting = null;
const lines = [];
function ask(q) {
  if (!reader) {
    reader = createInterface({ input: process.stdin });
    reader.on('line', l => (waiting ? (waiting(l), (waiting = null)) : lines.push(l)));
    reader.on('close', () => {
      ended = true;
      if (waiting) waiting(''), (waiting = null);
    });
  }
  process.stdout.write(q);
  if (lines.length) return Promise.resolve(lines.shift());
  return ended ? Promise.resolve('') : new Promise(r => (waiting = r));
}
const doneAsking = () => reader && (reader.close(), (reader = null));
const step = (n, m) => say(`\n[${n}/8] ${m}`);
const die = m => {
  say(`\n${m}\n`);
  process.exit(1);
};

function wr(args, { cwd = ROOT, input, inherit = false } = {}) {
  const r = spawnSync(WRANGLER[0], [...WRANGLER.slice(1), ...args], {
    cwd,
    input,
    shell: win,
    encoding: 'utf8',
    stdio: inherit ? 'inherit' : ['pipe', 'pipe', 'pipe'],
    env: { ...process.env, WRANGLER_SEND_METRICS: 'false' }
  });
  const stdout = r.stdout || '',
    stderr = r.stderr || '';
  return { ok: r.status === 0, stdout, out: `${stdout}\n${stderr}`, code: r.status };
}
/* Reads the JSON the tool printed on stdout (warnings go to stderr, but we still skip any text around the JSON). */
function parseJson(text) {
  const t = text.trim();
  try {
    return JSON.parse(t);
  } catch {}
  for (let i = 0; i < t.length; i++) {
    if (t[i] !== '[' && t[i] !== '{') continue;
    const open = t[i],
      close = open === '[' ? ']' : '}';
    let depth = 0,
      str = false,
      esc = false;
    for (let j = i; j < t.length; j++) {
      const c = t[j];
      if (str) {
        if (esc) esc = false;
        else if (c === '\\') esc = true;
        else if (c === '"') str = false;
        continue;
      }
      if (c === '"') str = true;
      else if (c === open) depth++;
      else if (c === close && --depth === 0) {
        try {
          return JSON.parse(t.slice(i, j + 1));
        } catch {
          break;
        }
      }
    }
  }
  return null;
}

if (Number(process.versions.node.split('.')[0]) < 22)
  die(
    `Your Node.js is version ${process.versions.node}. Cloudflare's tool needs version 22 or newer.\nInstall the "LTS" version from https://nodejs.org, then run this again.`
  );
for (const f of ['public/index.html', 'functions/api/register.js', 'db/schema.sql', 'db/app.sql', 'wrangler.toml'])
  if (!existsSync(join(ROOT, f)))
    die(`Missing ${f}. Run this from the project folder (the one that contains wrangler.toml).`);

say('RabbitOTG setup. About 3 minutes. A browser window may open so you can allow access to your Cloudflare account.');

step(1, 'Logging in to Cloudflare');
if (!wr(['whoami', '--json']).ok) {
  say('A browser window opens. Click "Allow", then come back to this window.');
  if (!wr(['login'], { inherit: true }).ok) die('Login did not finish. Run this command again.');
} else say('Already logged in.');

step(2, 'Creating the database (free, stored near Hong Kong)');
const tmp = mkdtempSync(join(tmpdir(), 'rb-')); // run from an empty folder so Wrangler does not edit our config
const created = wr(['d1', 'create', DB, '--location', 'apac'], { cwd: tmp });
if (!created.ok && !/already exists/i.test(created.out)) {
  rmSync(tmp, { recursive: true, force: true });
  die(`Could not create the database:\n${created.out}`);
}
say(created.ok ? 'Database created.' : 'Database already exists. Using it.');
let id = null;
const listed = wr(['d1', 'list', '--json'], { cwd: tmp });
const arr = listed.ok ? parseJson(listed.stdout) : null;
if (Array.isArray(arr)) id = (arr.find(d => d.name === DB) || {}).uuid || null;
if (!id) id = (created.out.match(/database_id"?\s*[:=]\s*"([0-9a-f-]{36})"/i) || [])[1] || null;
rmSync(tmp, { recursive: true, force: true });
if (!id)
  die(
    'Could not read the database id. In the Cloudflare dashboard open Storage & Databases > D1 > rabbitotg, copy its ID,\npaste it into wrangler.toml (database_id = "..."), and run this again.'
  );
const toml = readFileSync(join(ROOT, 'wrangler.toml'), 'utf8');
writeFileSync(join(ROOT, 'wrangler.toml'), toml.replace(/database_id\s*=\s*"[^"]*"/, `database_id = "${id}"`));

step(3, 'Creating the tables');
const schema = wr(['d1', 'execute', DB, '--remote', '--file=db/schema.sql', '--yes']);
if (!schema.ok) die(`Could not create the tables:\n${schema.out}`);
const appSchema = wr(['d1', 'execute', DB, '--remote', '--file=db/app.sql', '--yes']);
if (!appSchema.ok) die(`Could not create the app tables:\n${appSchema.out}`);

step(4, 'Creating the website project');
const proj = wr(['pages', 'project', 'create', PROJECT, '--production-branch', 'main']);
if (!proj.ok && !/already exists|already taken|8000002/i.test(proj.out))
  die(`Could not create the project:\n${proj.out}`);
say(proj.ok ? 'Project created.' : 'Project already exists. Using it.');

step(5, 'Setting the secret keys');
const have = wr(['pages', 'secret', 'list', '--project-name', PROJECT]);
const names = ['HKID_KEY', 'HKID_PEPPER', 'ADMIN_TOKEN'];
let fresh = null;
if (have.ok && names.every(n => have.out.includes(n))) {
  say('The keys are already set. Leaving them exactly as they are.');
} else if (have.ok && names.some(n => have.out.includes(n))) {
  die('Some keys exist but not all. Not touching them, so nothing gets locked. Ask for help before continuing.');
} else {
  fresh = {
    HKID_KEY: randomBytes(32).toString('base64'),
    HKID_PEPPER: randomBytes(32).toString('base64'),
    ADMIN_TOKEN: randomBytes(24).toString('base64url')
  };
  writeFileSync(
    SECRETS_FILE,
    `RabbitOTG secret keys. SAVE THESE IN A PASSWORD MANAGER, THEN DELETE THIS FILE.\n\nADMIN_TOKEN (sign in at /admin.html): ${fresh.ADMIN_TOKEN}\nHKID_KEY (encrypts the HKID numbers; if lost, stored HKIDs cannot be read): ${fresh.HKID_KEY}\nHKID_PEPPER (blocks duplicate HKIDs): ${fresh.HKID_PEPPER}\n`
  );
  for (const n of names)
    if (!wr(['pages', 'secret', 'put', n, '--project-name', PROJECT], { input: fresh[n] + '\n' }).ok)
      die(`Could not save the key ${n}. Run this again.`);
  say('Keys created and stored in Cloudflare.');
}
// Resend emails the 6-digit codes (registration form and app sign-in). Asked for once; an existing key is left alone.
if (have.ok && have.out.includes('RESEND_API_KEY')) say('The Resend email key is already set.');
else {
  say(
    '\nThe site emails a 6-digit code to confirm each email address. That needs a free Resend account (resend.com):\n' +
      '  1. Sign up, add your domain rabbitotg.com, and add the DNS records Resend shows you in Cloudflare (DNS > Records).\n' +
      '  2. Create an API key with "Sending access" and paste it below. It starts with re_'
  );
  const key = (await ask('Resend API key (or press Enter to skip for now): ')).trim();
  if (/^re_\w{8,}$/.test(key)) {
    if (!wr(['pages', 'secret', 'put', 'RESEND_API_KEY', '--project-name', PROJECT], { input: key + '\n' }).ok)
      die('Could not save the Resend key. Run this again.');
    say('Resend key saved.');
  } else
    say(
      'No Resend key saved. Until you add one, nobody can confirm an email: registrations and app sign-ins will not work. Run this again to add it.'
    );
}

// Firebase (push notifications to the Android apps): the service account key file from the Firebase console.
// Asked for once; optional. Without it the apps work, just without notifications.
if (have.ok && have.out.includes('FCM_SERVICE_ACCOUNT')) say('The Firebase notifications key is already set.');
else {
  say(
    '\nNotifications on Android phones need a free Firebase project (see apps/README.md, "Notifications").\n' +
      'In the Firebase console: Project settings > Service accounts > Generate new private key. It downloads a .json file.'
  );
  const path = (await ask('Path of that .json file (you can drag the file into this window), or press Enter to skip: '))
    .trim()
    .replace(/^["']|["']$/g, '');
  let sa = null;
  if (path) {
    try {
      sa = JSON.parse(readFileSync(path, 'utf8'));
    } catch (e) {
      say('Could not read that file as JSON: ' + e.message);
    }
  }
  if (sa && sa.type === 'service_account' && sa.project_id && sa.client_email && sa.private_key) {
    if (
      !wr(['pages', 'secret', 'put', 'FCM_SERVICE_ACCOUNT', '--project-name', PROJECT], {
        input: JSON.stringify(sa) + '\n'
      }).ok
    )
      die('Could not save the Firebase key. Run this again.');
    say(
      `Firebase key saved (project ${sa.project_id}). Delete the downloaded .json file once you have stored it safely.`
    );
  } else if (path)
    say('That is not a Firebase service account key. No notifications for now. Run this again to add it.');
  else say('No Firebase key saved. The apps work without notifications. Run this again to add it.');
}
// Cloudflare Turnstile, the CAPTCHA in front of every code email (lib/captcha.js). Asked for once; optional.
if (have.ok && have.out.includes('TURNSTILE_SECRET') && have.out.includes('TURNSTILE_SITE_KEY'))
  say('The CAPTCHA (Turnstile) keys are already set.');
else {
  say(
    '\nThe CAPTCHA stops robots from asking for codes (free, part of Cloudflare). In the Cloudflare dashboard:\n' +
      '  Turnstile > Add widget. Name: RabbitOTG. Hostnames: rabbitotg.com and rabbitotg.pages.dev. Mode: Managed.\n' +
      '  Then copy the two keys it shows.'
  );
  const site = (await ask('Site Key (starts with 0x4), or press Enter to skip: ')).trim();
  const secret = site ? (await ask('Secret Key (also starts with 0x4): ')).trim() : '';
  if (/^0x4[\w-]{10,}$/.test(site) && /^0x4[\w-]{20,}$/.test(secret) && site !== secret) {
    for (const [n, v] of [
      ['TURNSTILE_SITE_KEY', site],
      ['TURNSTILE_SECRET', secret]
    ])
      if (!wr(['pages', 'secret', 'put', n, '--project-name', PROJECT], { input: v + '\n' }).ok)
        die('Could not save the CAPTCHA keys. Run this again.');
    say('CAPTCHA keys saved. Code requests now need the check.');
  } else if (site)
    say(
      'Those do not look like Turnstile keys (both start with 0x4 and are different). No CAPTCHA for now. Run this again.'
    );
  else say('No CAPTCHA for now. Run this again to add it.');
}
doneAsking();
// The timer's secret: the website only runs its every-minute work for a caller that knows it.
let cronSecret = null;
const timerSecrets = wr(['secret', 'list', '--config', 'cron/wrangler.toml']);
if (!(have.ok && have.out.includes('CRON_SECRET') && timerSecrets.ok && timerSecrets.out.includes('CRON_SECRET'))) {
  cronSecret = randomBytes(24).toString('base64url');
  if (!wr(['pages', 'secret', 'put', 'CRON_SECRET', '--project-name', PROJECT], { input: cronSecret + '\n' }).ok)
    die('Could not save the timer key. Run this again.');
}

step(6, 'Publishing the website and the registration service');
const dep = wr(['pages', 'deploy', 'public', '--project-name', PROJECT, '--branch', 'main']);
if (!dep.ok) die(`Publishing failed:\n${dep.out}`);
const found = (dep.out.match(/https:\/\/[a-z0-9.-]+\.pages\.dev/gi) || []).pop();
// Wrangler prints this deployment's own address (hash.project.pages.dev). The project's main address drops the hash.
const host = found ? found.replace('https://', '') : `${PROJECT}.pages.dev`;
const url = 'https://' + (host.split('.').length === 4 ? host.split('.').slice(1).join('.') : host);

step(7, 'Starting the every-minute timer (task times, reminders, notifications)');
const timer = wr(['deploy', '--config', 'cron/wrangler.toml', '--var', `SITE_URL:${url}`]);
if (!timer.ok)
  say(
    `Could not start the timer. The site works, but notifications and time rules wait until someone opens an app.\n${timer.out}`
  );
else if (
  cronSecret &&
  !wr(['secret', 'put', 'CRON_SECRET', '--config', 'cron/wrangler.toml'], { input: cronSecret + '\n' }).ok
)
  say('Could not give the timer its key. Run this again.');
else say('Timer running.');

step(8, 'Done');
say(`\nYour site is online: ${url}\nRegistration form:   ${url}/#join\nAdmin page:         ${url}/admin.html`);
if (fresh)
  say(
    `\n==================  SAVE THIS NOW  ==================\nAdmin token:  ${fresh.ADMIN_TOKEN}\n\nThe token and the two encryption keys are also in the file:\n${SECRETS_FILE}\nCopy all three into a password manager, then delete that file.\nIf the encryption key HKID_KEY is lost, stored HKID numbers cannot be read.\n=====================================================`
  );
say(
  `\nNext: in the Cloudflare dashboard open Workers & Pages > ${PROJECT} > Custom domains and add your domain.\nThen open ${url}/#join, register once with your own details, and check it in ${url}/admin.html.`
);
