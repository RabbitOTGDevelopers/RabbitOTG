// POST /api/cron: the every-minute timer (the small Worker in cron/ calls it with "Authorization: Bearer <CRON_SECRET>").
// Cloudflare Pages has no timer of its own, so this is how time-based things happen without anyone opening an app:
//  1. the time rules for tasks (sweep in lib/app/api.js): expired, in progress, job time over, automatic confirmation,
//  2. the reminder to the worker about 1 hour before an accepted job starts,
//  3. sending queued notifications (lib/app/push.js), and forgetting old ones.
// The free plan allows 50 outside calls per request: the time rules may call Stripe, so notifications get about 30.
import { json } from '../../lib/http.js';
import { sweep } from '../../lib/app/api.js';
import { notify, deliver, cleanQueue } from '../../lib/app/push.js';

// Compares the secret without revealing how much of it matched (constant time).
function same(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

export async function onRequestPost({ request, env }) {
  if (!env.CRON_SECRET) return json({ ok: false, error: 'not_found' }, 404);
  const given = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!same(given, env.CRON_SECRET)) return json({ ok: false, error: 'unauthorized' }, 401);
  const out = { ok: true };
  try {
    await sweep(env);
    // reminders: accepted jobs starting within the next 65 minutes (the timer runs every minute; once per job)
    const now = Date.now();
    const soon =
      (
        await env.DB.prepare(
          "select * from tasks where status = 'accepted' and starts_at > ? and starts_at <= ? order by starts_at limit 50"
        )
          .bind(new Date(now).toISOString(), new Date(now + 65 * 60e3).toISOString())
          .all()
      ).results || [];
    for (const t of soon) await notify(env, [t.worker_user_id], 'worker', 'reminder', t, {}, { once: true });
    out.reminders = soon.length;
    await cleanQueue(env);
    out.sent = await deliver(env, 30);
  } catch (e) {
    console.error('cron', (e && e.stack) || e);
    return json({ ok: false, error: 'server' }, 500);
  }
  return json(out);
}
export const onRequest = () => new Response('Method not allowed', { status: 405 });
