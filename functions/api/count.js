// The public milestone number. A bare count, no personal data.
import { json } from '../../lib/http.js';
// GET /api/count: the number of registrations that are not rejected; cached for 10 seconds.
export async function onRequestGet({ env }) {
  try {
    const r = await env.DB.prepare("select count(*) n from workers where status <> 'rejected'").first();
    return json(r.n, 200, { 'cache-control': 'public, max-age=10' });
  } catch (e) {
    return json({ ok: false, error: 'server' }, 500);
  }
}
