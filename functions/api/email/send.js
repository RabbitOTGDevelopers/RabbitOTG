// Website forms, step 1: emails a 6-digit code to confirm the address. POST {email, lang, for, captcha}
// for: 'worker' (registration, the default) or 'customer' (sign-up). Each has its own codes, so one cannot confirm the other.
import { sendCode, normEmail, endpoint, purposeFor } from '../../../lib/otp.js';
import { fail, readJson } from '../../../lib/app/core.js';
import { json, clientIp } from '../../../lib/http.js';
export const onRequestPost = endpoint(async ({ request, env }) => {
  if (!env.DB) fail('server', 500);
  const b = await readJson(request),
    email = normEmail(b.email);
  if (!email) fail('invalid_email');
  await sendCode(env, email, purposeFor(b.for), clientIp(request), b.lang, b.captcha);
  return json({ ok: true });
});
export const onRequest = () => new Response('Method not allowed', { status: 405 });
