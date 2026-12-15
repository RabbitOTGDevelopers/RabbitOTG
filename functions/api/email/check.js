// Website forms, step 1: checks the emailed code. POST {email, code, for}. The address then stays confirmed for an hour, long enough to finish the form.
// Says "duplicate" only after the code is right, so nobody can test whose email is registered:
// for 'worker' when a worker registration has this email, for 'customer' when an account (users) has it.
import { checkCode, normEmail, endpoint, purposeFor } from '../../../lib/otp.js';
import { fail, readJson } from '../../../lib/app/core.js';
import { json } from '../../../lib/http.js';
export const onRequestPost = endpoint(async ({ request, env }) => {
  if (!env.DB) fail('server', 500);
  const b = await readJson(request),
    email = normEmail(b.email);
  if (!email) fail('invalid_email');
  await checkCode(env, email, purposeFor(b.for), b.code);
  const table = b.for === 'customer' ? 'users' : 'workers';
  if (await env.DB.prepare(`select 1 from ${table} where email = ?`).bind(email).first()) fail('duplicate', 409);
  return json({ ok: true });
});
export const onRequest = () => new Response('Method not allowed', { status: 405 });
