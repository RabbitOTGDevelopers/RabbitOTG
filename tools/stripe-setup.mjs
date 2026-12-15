#!/usr/bin/env node
/* Connects Stripe (TEST mode / sandbox only) to the RabbitOTG backend on Cloudflare, then redeploys.
 *   Windows: double-click stripe-setup.cmd, or in the project folder run:   node tools\stripe-setup.mjs
 * You paste one key (sk_test_...). The script checks it with Stripe, creates the webhook endpoint in your Stripe sandbox
 * (replacing an older RabbitOTG one at the same address), and stores STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET and the
 * optional PLATFORM_FEE_PCT and SITE_URL as Cloudflare secrets. Safe to run again, for example with a new key.
 * Run tools/setup.mjs first: this script expects the Cloudflare project to exist. */
import { spawnSync } from 'node:child_process';
import { createInterface } from 'node:readline';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PROJECT = 'rabbitotg';
const WRANGLER = (process.env.WRANGLER_CMD || 'npx --yes wrangler@4.156.0').split(' '); // tests point this at a stand-in
const STRIPE = process.env.STRIPE_API_BASE || 'https://api.stripe.com'; // and this
const EVENTS = ['checkout.session.completed', 'payment_intent.amount_capturable_updated']; // what lib/app/api.js listens for
const DEFAULT_SITE = 'https://rabbitotg.com';
const win = process.platform === 'win32';

const say = m => console.log(m);
const step = (n, m) => say(`\n[${n}/5] ${m}`);
const die = m => {
  say(`\n${m}\n`);
  process.exit(1);
};
// Answers are queued line by line, so typing ahead (or piping answers in) never loses one.
const rl = createInterface({ input: process.stdin }),
  lines = [],
  waiting = [];
rl.on('line', l => (waiting.length ? waiting.shift()(l) : lines.push(l)));
rl.on('close', () => {
  while (waiting.length) waiting.shift()('');
  lines.closed = true;
});
const ask = q => {
  process.stdout.write(q);
  return new Promise(r => (lines.length ? r(lines.shift()) : lines.closed ? r('') : waiting.push(r))).then(l =>
    l.trim()
  );
};

function wr(args, { input, inherit = false } = {}) {
  const r = spawnSync(WRANGLER[0], [...WRANGLER.slice(1), ...args], {
    cwd: ROOT,
    input,
    shell: win,
    encoding: 'utf8',
    stdio: inherit ? 'inherit' : ['pipe', 'pipe', 'pipe'],
    env: { ...process.env, WRANGLER_SEND_METRICS: 'false' }
  });
  return { ok: r.status === 0, out: `${r.stdout || ''}\n${r.stderr || ''}` };
}
async function stripe(key, method, path, params) {
  let res;
  try {
    res = await fetch(STRIPE + path, {
      method,
      headers: {
        authorization: 'Bearer ' + key,
        ...(params ? { 'content-type': 'application/x-www-form-urlencoded' } : {})
      },
      body: params ? params.toString() : undefined
    });
  } catch (e) {
    die(`Could not reach Stripe (${e.message}). Check your internet connection and run this again.`);
  }
  const j = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, j };
}
const putSecret = (name, value) => {
  if (!wr(['pages', 'secret', 'put', name, '--project-name', PROJECT], { input: value + '\n' }).ok)
    die(`Could not save ${name} in Cloudflare. Run this again.`);
};

if (Number(process.versions.node.split('.')[0]) < 22)
  die(
    `Your Node.js is version ${process.versions.node}. Install the "LTS" version from https://nodejs.org, then run this again.`
  );
say('RabbitOTG: connect Stripe in TEST mode (sandbox). No real money moves. About 2 minutes.');

step(1, 'Checking your Cloudflare login and project');
if (!wr(['whoami']).ok) {
  say('A browser window opens. Click "Allow", then come back to this window.');
  if (!wr(['login'], { inherit: true }).ok) die('Login did not finish. Run this command again.');
}
const list = wr(['pages', 'secret', 'list', '--project-name', PROJECT]);
if (!list.ok)
  die(
    `Could not find the Cloudflare project "${PROJECT}". Run  node tools\\setup.mjs  first, then run this again.\n\n${list.out.trim()}`
  );
say('Found the project.');

step(2, 'Your Stripe test key');
say(
  'In the Stripe dashboard, open your sandbox (test mode), then Developers > API keys, and copy the "Secret key".\nIt starts with sk_test_. Paste it here and press Enter.'
);
const key = await ask('Stripe secret key: ');
if (/^(sk|rk)_live_/.test(key))
  die(
    'That is a LIVE key: real cards would be charged. For now use the test key (sk_test_...).\nSwitching to live needs Stripe and legal checks first (see apps/README.md, "Money flow").'
  );
if (!/^sk_test_\w{10,}$/.test(key))
  die(
    'That does not look like a Stripe test secret key. It should start with sk_test_. Copy it again and run this again.'
  );
const acct = await stripe(key, 'GET', '/v1/account');
if (!acct.ok)
  die(
    `Stripe did not accept that key (${acct.j?.error?.message || 'error ' + acct.status}). Copy it again and run this again.`
  );
say(
  `Stripe accepted the key. Account: ${acct.j.settings?.dashboard?.display_name || acct.j.email || acct.j.id}${acct.j.country ? ' (' + acct.j.country + ')' : ''}.`
);

step(3, 'Website address and platform share');
let site = await ask(`Address of your live site [press Enter for ${DEFAULT_SITE}]: `);
site = (site || DEFAULT_SITE).replace(/\/+$/, '');
if (!/^https?:\/\//.test(site)) site = 'https://' + site;
if (!/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}$/i.test(site))
  die(`"${site}" does not look like a website address, for example https://rabbitotg.com. Run this again.`);
const hook = site + '/api/v1/stripe/webhook';
const fee = await ask(
  'Platform share in percent, 0 to 50 (what RabbitOTG keeps from each task) [press Enter to keep it as it is]: '
);
if (fee !== '' && !(/^\d{1,2}(\.\d+)?$/.test(fee) && Number(fee) <= 50))
  die('The share must be a number from 0 to 50. Run this again.');
rl.close();

step(4, 'Creating the Stripe webhook (Stripe tells the site when a card is authorised)');
const existing = await stripe(key, 'GET', '/v1/webhook_endpoints?limit=100');
if (!existing.ok) die(`Could not list webhooks: ${existing.j?.error?.message || existing.status}`);
const MINE = 'RabbitOTG apps (created by tools/stripe-setup.mjs)';
for (const e of existing.j.data || []) {
  if (e.url !== hook && e.description !== MINE) continue;
  // Stripe shows a webhook's signing secret only once, at creation, so an older endpoint is replaced rather than reused.
  // Endpoints this script made for another address go too: their secret is no longer stored, so their deliveries would fail.
  const d = await stripe(key, 'DELETE', '/v1/webhook_endpoints/' + e.id);
  if (!d.ok) die(`Could not replace the old webhook ${e.id}: ${d.j?.error?.message || d.status}`);
  say(`Removed the older RabbitOTG webhook ${e.url} (${e.id}).`);
}
const p = new URLSearchParams({ url: hook, description: MINE });
EVENTS.forEach(ev => p.append('enabled_events[]', ev));
const made = await stripe(key, 'POST', '/v1/webhook_endpoints', p);
if (!made.ok || !/^whsec_/.test(made.j.secret || ''))
  die(`Could not create the webhook: ${made.j?.error?.message || made.status}`);
say(`Webhook created: ${hook}`);

step(5, 'Saving the keys in Cloudflare and redeploying');
putSecret('STRIPE_SECRET_KEY', key);
putSecret('STRIPE_WEBHOOK_SECRET', made.j.secret);
if (fee !== '') putSecret('PLATFORM_FEE_PCT', fee);
putSecret('SITE_URL', site); // where Stripe sends people back after paying (pay-done.html)
say('Keys saved.');
const dep = wr(['pages', 'deploy', 'public', '--project-name', PROJECT, '--branch', 'main']);
if (!dep.ok)
  die(`The keys are saved, but redeploying failed. Run  node tools\\setup.mjs  to redeploy.\n\n${dep.out.trim()}`);

say(`\nDone. Stripe is connected in TEST mode.
Test it from the customer app: post a task and pay with card 4242 4242 4242 4242, any future date, any 3-digit code.
Payments appear in the Stripe dashboard under your sandbox. Nothing is charged for real.
${fee === '' && !list.out.includes('PLATFORM_FEE_PCT') ? 'No platform share is set, so workers get the full price. Run this again to set one.\n' : ''}To use a different test key later, run this again. Do not paste a live key until Stripe and a lawyer have approved the set-up.`);
