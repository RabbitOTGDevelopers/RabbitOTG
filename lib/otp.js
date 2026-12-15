// Six-digit codes sent by email through Resend: app sign-in ('app') and the website registration form ('join').
// Temporary, to avoid SMS costs: phone (SMS) verification is planned to replace this later.
// We make each code ourselves and keep only its hash. OTP_DEV=1 sends nothing and the code is always 123456: local testing only.
import { ApiError, fail, sha256 } from './app/core.js';
import { json } from './http.js';
import { checkCaptcha } from './captcha.js';

// Limits and timings (milliseconds).
const HOUR = 3600e3,
  TTL = 10 * 60e3,
  TRIES = 5,
  VERIFIED_FOR = HOUR; // a code works for 10 minutes and 5 tries; a confirmed form email stays confirmed for 1 hour
// Wait between two codes of the same kind to the same address (seconds). OTP_COOLDOWN_S changes it (the tests use 1).
// Per kind, so a worker can confirm their email on the website and sign in to the app straight after.
const cooldownMs = env =>
  (Number(env.OTP_COOLDOWN_S) >= 0 && env.OTP_COOLDOWN_S !== undefined ? Number(env.OTP_COOLDOWN_S) : 90) * 1000;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
/* Which code a website form uses: worker registration ('join', the default) or customer sign-up ('signup'). */
export const purposeFor = f => (f === 'customer' ? 'signup' : 'join');
// A lower-cased, trimmed email address (at most 120 characters), or null.
export const normEmail = raw => {
  const e = String(raw || '')
    .trim()
    .toLowerCase();
  return e.length <= 120 && EMAIL.test(e) ? e : null;
};

// The code email in the three site languages.
const MAIL = {
  en: {
    subject: 'Your RabbitOTG code: {code}',
    body: 'Your RabbitOTG code is {code}. It works for 10 minutes.',
    ignore: 'If you did not ask for this code, you can ignore this email.'
  },
  zh: {
    subject: '你的 RabbitOTG 驗證碼：{code}',
    body: '你的 RabbitOTG 驗證碼是 {code}，10 分鐘內有效。',
    ignore: '如果你沒有要求這個驗證碼，可以忽略這封電郵。'
  },
  cn: {
    subject: '你的 RabbitOTG 验证码：{code}',
    body: '你的 RabbitOTG 验证码是 {code}，10 分钟内有效。',
    ignore: '如果你没有请求这个验证码，可以忽略这封邮件。'
  }
};
const live = env => !!env.RESEND_API_KEY;
const hashOf = (purpose, email, code) => sha256(`${purpose}|${email}|${code}`);
// A uniformly random 6-digit code (rejects the few values that would bias the remainder).
function sixDigits() {
  const a = new Uint32Array(1);
  do crypto.getRandomValues(a);
  while (a[0] >= 4294000000);
  return String(a[0] % 1e6).padStart(6, '0');
}

// Sends the code through Resend's API (secret RESEND_API_KEY; sender EMAIL_FROM).
async function mail(env, to, code, lang) {
  const m = MAIL[lang] || MAIL.en,
    fill = s => s.replace('{code}', code);
  let res;
  try {
    res = await fetch((env.RESEND_API_BASE || 'https://api.resend.com') + '/emails', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + env.RESEND_API_KEY, 'content-type': 'application/json' },
      body: JSON.stringify({
        from: env.EMAIL_FROM || 'RabbitOTG <no-reply@rabbitotg.com>',
        to: [to],
        subject: fill(m.subject),
        text: `${fill(m.body)}\n\n${m.ignore}`,
        html: `<div style="font-family:Arial,sans-serif;font-size:16px;color:#0f2233"><p>${fill(m.body).replace(code, `<b style="font-size:28px;letter-spacing:4px">${code}</b>`)}</p><p style="color:#56697c;font-size:14px">${m.ignore}</p></div>`
      })
    });
  } catch (e) {
    console.error('resend', e && e.message);
    fail('email_failed', 502);
  }
  if (!res.ok) {
    let j = {};
    try {
      j = await res.json();
    } catch (e) {}
    console.error('resend', res.status, j && j.message);
    fail('email_failed', 502);
  }
}

// Makes a new code for (email, purpose), stores only its hash, and emails it. A new code replaces the old one.
// purpose: 'app' (app sign-in), 'join' (worker form), 'signup' (customer form). captcha: the Turnstile token.
// Spam protection, cheapest first: 90 s between codes of one kind to one address (too_soon), 5 per address and 20 per IP per hour
// (rate), then the CAPTCHA (lib/captcha.js), and only then an email is sent.
export async function sendCode(env, email, purpose, ip, lang, captcha) {
  if (!live(env) && env.OTP_DEV !== '1') fail('email_unavailable', 503);
  const now = Date.now();
  // the code still waiting for this address and kind was sent at expires_at - TTL (a used or confirmed one does not count)
  const prev = await env.DB.prepare('select expires_at, code_hash from email_codes where email = ? and purpose = ?')
    .bind(email, purpose)
    .first();
  if (prev && prev.code_hash && now - (prev.expires_at - TTL) < cooldownMs(env)) fail('too_soon', 429);
  const p = await env.DB.prepare('select count(*) n from email_log where email = ? and at > ?')
    .bind(email, now - HOUR)
    .first();
  const q = ip
    ? await env.DB.prepare('select count(*) n from email_log where ip = ? and at > ?')
        .bind(ip, now - HOUR)
        .first()
    : { n: 0 };
  if (p.n >= 5 || q.n >= 20) fail('rate', 429);
  await checkCaptcha(env, captcha, ip);
  await env.DB.prepare('insert into email_log (email,ip,at) values (?,?,?)').bind(email, ip, now).run();
  await env.DB.prepare('delete from email_log where at < ?')
    .bind(now - 86400e3)
    .run();
  await env.DB.prepare('delete from email_codes where expires_at < ? and coalesce(verified_until,0) < ?')
    .bind(now, now)
    .run();
  const code = live(env) ? sixDigits() : '123456';
  await env.DB.prepare(
    `insert into email_codes (email,purpose,code_hash,expires_at,tries,verified_until) values (?,?,?,?,0,null)
    on conflict (email,purpose) do update set code_hash = excluded.code_hash, expires_at = excluded.expires_at, tries = 0, verified_until = null`
  )
    .bind(email, purpose, await hashOf(purpose, email, code), now + TTL)
    .run();
  if (live(env)) await mail(env, email, code, lang);
}
/* Throws bad_code (wrong, tries left) or code_expired (expired, used up or never sent). App sign-in codes ('app') are deleted once used;
   a website form code ('join' or 'signup') becomes "confirmed" for an hour so the form can be sent. */
export async function checkCode(env, email, purpose, code) {
  if (!/^\d{6}$/.test(String(code || ''))) fail('bad_code');
  const now = Date.now();
  const r = await env.DB.prepare('select * from email_codes where email = ? and purpose = ?')
    .bind(email, purpose)
    .first();
  if (!r || !r.code_hash || r.expires_at < now || r.tries >= TRIES) fail('code_expired');
  if (r.code_hash !== (await hashOf(purpose, email, String(code)))) {
    await env.DB.prepare('update email_codes set tries = tries + 1 where email = ? and purpose = ?')
      .bind(email, purpose)
      .run();
    fail(r.tries + 1 >= TRIES ? 'code_expired' : 'bad_code');
  }
  if (purpose !== 'app')
    await env.DB.prepare('update email_codes set code_hash = null, verified_until = ? where email = ? and purpose = ?')
      .bind(now + VERIFIED_FOR, email, purpose)
      .run();
  else await env.DB.prepare('delete from email_codes where email = ? and purpose = ?').bind(email, purpose).run();
}
// Was this email confirmed with a website-form code in the last hour?
export async function isConfirmed(env, email, purpose) {
  const r = await env.DB.prepare('select verified_until from email_codes where email = ? and purpose = ?')
    .bind(email, purpose)
    .first();
  return !!(r && r.verified_until > Date.now());
}
// Used once the form was saved, so one confirmation cannot be used twice.
export const forgetConfirmed = (env, email, purpose) =>
  env.DB.prepare('delete from email_codes where email = ? and purpose = ?').bind(email, purpose).run();
/* Wraps a website endpoint so errors thrown above come back as {ok:false,error}. */
export const endpoint = fn => async ctx => {
  try {
    return await fn(ctx);
  } catch (e) {
    if (e instanceof ApiError) return json({ ok: false, error: e.code }, e.status);
    console.error('email code', (e && e.stack) || e);
    return json({ ok: false, error: 'server' }, 500);
  }
};
