// Owner check shared by the admin endpoints: Bearer ADMIN_TOKEN, with a lockout after 10 wrong tries per 15 minutes per address.
import { safeEqual } from './crypto.js';
import { json, clientIp } from './http.js';
// Asks search engines not to index admin answers.
export const noindex = { 'x-robots-tag': 'noindex' };
/* Returns null when the owner is allowed in, otherwise the Response to send back. */
export async function adminGuard(request, env) {
  if (!env.ADMIN_TOKEN || !env.DB) return json({ ok: false, error: 'server' }, 500, noindex);
  const ip = clientIp(request) || '-',
    now = Date.now();
  const w = await env.DB.prepare('select count(*) n from admin_attempts where ip = ? and at > ?')
    .bind(ip, now - 15 * 60e3)
    .first();
  if (w && w.n >= 10) return json({ ok: false, error: 'locked' }, 429, noindex);
  const token = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!(await safeEqual(token, env.ADMIN_TOKEN))) {
    await env.DB.prepare('insert into admin_attempts (ip, at) values (?, ?)').bind(ip, now).run();
    await env.DB.prepare('delete from admin_attempts where at < ?')
      .bind(now - 86400e3)
      .run();
    return json({ ok: false, error: 'unauthorized' }, 401, noindex);
  }
  return null;
}
