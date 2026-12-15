// Customer sign-up on the website (#signup). Creates the same account the customer app uses (table users), so the customer
// later signs in to the app with this email and goes straight to posting tasks. POST {name, email, phone, c_pics, c_mkt, lang, pics_version, elapsed_ms, website}
// The email must have been confirmed with a code for 'customer' in the last hour (/api/email/check). The mobile number is required but not verified.
import { isConfirmed, forgetConfirmed, normEmail, endpoint } from '../../lib/otp.js';
import { fail, readJson, normPhone, str, nowIso } from '../../lib/app/core.js';
import { randomHex } from '../../lib/crypto.js';
import { json } from '../../lib/http.js';
export const onRequestPost = endpoint(async ({ request, env }) => {
  if (!env.DB) fail('server', 500);
  const b = await readJson(request);
  if (typeof b.website === 'string' && b.website !== '') fail('invalid'); // hidden field only bots fill
  if (!(Number(b.elapsed_ms) >= 3000)) fail('invalid'); // faster than a person can type
  const name = str(b.name, 1, 60) || fail('invalid_name'),
    email = normEmail(b.email) || fail('invalid_email'),
    phone = normPhone(b.phone) || fail('invalid_phone');
  if (b.c_pics !== true) fail('invalid');
  if (!(await isConfirmed(env, email, 'signup'))) fail('email_unconfirmed');
  if (await env.DB.prepare('select 1 from users where email = ?').bind(email).first()) fail('duplicate', 409);
  const id = 'U-' + randomHex(8),
    at = nowIso(),
    ver = String(b.pics_version || '').slice(0, 40) || null,
    lang = ['en', 'zh', 'cn'].includes(b.lang) ? b.lang : null;
  await env.DB.prepare('insert into users (id,email,name,phone) values (?,?,?,?)').bind(id, email, name, phone).run();
  await env.DB.prepare('insert into user_consents (user_id,kind,version,ui_lang,at) values (?,?,?,?,?)')
    .bind(id, 'pics', ver, lang, at)
    .run();
  if (b.c_mkt === true)
    await env.DB.prepare('insert into user_consents (user_id,kind,version,ui_lang,at) values (?,?,?,?,?)')
      .bind(id, 'marketing', ver, lang, at)
      .run();
  await forgetConfirmed(env, email, 'signup');
  return json({ ok: true });
});
export const onRequest = () => new Response('Method not allowed', { status: 405 });
