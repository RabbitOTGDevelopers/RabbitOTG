// Cloudflare Turnstile (a free CAPTCHA that is usually invisible) in front of every code email: the website forms
// (public/js/captcha.js) and app sign-in (the apps open /captcha.html in a small web view when the server asks).
// On only when BOTH are set: TURNSTILE_SITE_KEY (public, given to browsers by /api/health) and TURNSTILE_SECRET
// (secret). tools/setup.mjs asks for both. Without them nothing changes, so the site keeps working while not set up.
import { fail } from './app/core.js';

export const captchaOn = env => !!(env.TURNSTILE_SECRET && env.TURNSTILE_SITE_KEY);

/* Throws captcha_required (no token) or captcha_failed (Cloudflare says no, the token was used before, or Cloudflare
   could not be asked). A token works once and for 5 minutes. */
export async function checkCaptcha(env, token, ip) {
  if (!captchaOn(env)) return;
  if (typeof token !== 'string' || !token || token.length > 2048) fail('captcha_required', 400);
  let j = {};
  try {
    const res = await fetch(env.TURNSTILE_VERIFY_URL || 'https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: token, ...(ip ? { remoteip: ip } : {}) })
    });
    j = await res.json();
  } catch (e) {
    console.error('turnstile', e && e.message);
  }
  if (!j.success) fail('captcha_failed', 400);
}
