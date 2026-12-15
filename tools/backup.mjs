// Saves a full copy of the worker database to a .sql file in the "backups" folder. Run: node tools\backup.mjs
// The copy contains personal data (HKIDs stay encrypted, but names and phone numbers do not). Keep it somewhere private.
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
mkdirSync('backups', { recursive: true });
const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 16);
const out = `backups/rabbitotg-${stamp}.sql`;
const r = spawnSync(
  'npx',
  ['--yes', 'wrangler@4', 'd1', 'export', 'rabbitotg', '--remote', '--output=' + out, '--skip-confirmation'],
  { stdio: 'inherit', shell: true }
);
if (r.status !== 0) {
  console.error(
    '\nBackup failed. Run "node tools\\setup.mjs" first if you have not set up yet, or check you are logged in ("npx wrangler login").'
  );
  process.exit(1);
}
console.log(
  '\nSaved ' +
    out +
    '\nKeep this file private. Also keep your HKID_KEY safe: without it the encrypted HKIDs cannot be read.'
);
