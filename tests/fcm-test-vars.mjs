// Test settings for notifications: makes a throwaway RSA key pair, prints .dev.vars lines (a fake Firebase service
// account pointing at the stand-in in tests/app.test.mjs, port 8797, plus CRON_SECRET), and saves the public key to
// the file given as the argument, so the stand-in can check the server really signs its sign-in request.
// Used by tests/run-local.sh. Never use these values for real.
import { generateKeyPairSync } from 'node:crypto';
import { writeFileSync } from 'node:fs';
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
writeFileSync(process.argv[2], publicKey.export({ type: 'spki', format: 'pem' }));
const sa = {
  type: 'service_account',
  project_id: 'rabbitotg-test',
  client_email: 'push@rabbitotg-test.iam.gserviceaccount.com',
  private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }),
  token_uri: 'http://127.0.0.1:8797/token'
};
console.log(
  `\nFCM_SERVICE_ACCOUNT='${JSON.stringify(sa)}'\nFCM_API_BASE=http://127.0.0.1:8797\nCRON_SECRET=test-cron-secret`
);
