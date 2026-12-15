// The website and the apps' CAPTCHA page call this first. ok is true only when the database and every core secret are
// in place. turnstile is the public Turnstile site key when the CAPTCHA is on (lib/captcha.js), otherwise null.
import { json } from '../../lib/http.js';
import { captchaOn } from '../../lib/captcha.js';
// GET /api/health: the website's store.js uses this to choose Cloudflare (live) mode or preview mode.
export async function onRequestGet({ env }) {
  let ok = false;
  try {
    if (env.DB && env.HKID_KEY && env.HKID_PEPPER && env.ADMIN_TOKEN) {
      await env.DB.prepare('select count(*) n from workers').first();
      ok = true;
    }
  } catch (e) {
    ok = false;
  }
  return json({ ok, turnstile: captchaOn(env) ? env.TURNSTILE_SITE_KEY : null });
}
