// Owner-only actions: list, status, delete. Needs the ADMIN_TOKEN secret as "Authorization: Bearer <token>".
import { decrypt } from '../../../lib/crypto.js';
import { json } from '../../../lib/http.js';
import { adminGuard } from '../../../lib/admin.js';

// Registration statuses. 'verified' means checked and approved: it unlocks jobs in the Partner app. 'rejected' is not
// counted in the milestone. ('active' was a separate step until 2026-11-25; it can no longer be chosen.)
const STATUSES = ['new', 'contacted', 'verified', 'rejected'];
const noindex = { 'x-robots-tag': 'noindex' };
const parse = r => {
  const o = { ...r };
  for (const k of ['skills', 'languages', 'days', 'slots', 'areas']) {
    try {
      o[k] = JSON.parse(r[k]);
    } catch (e) {
      o[k] = [];
    }
  }
  return o;
};

// GET list (every registration with the HKID decrypted), POST status {ref, status}, POST delete {ref}.
export async function onRequest({ request, env, params }) {
  if (!env.HKID_KEY) return json({ ok: false, error: 'server' }, 500, noindex);
  const denied = await adminGuard(request, env);
  if (denied) return denied;

  const action = params.action;
  if (action === 'list' && request.method === 'GET') {
    const rows =
      (
        await env.DB.prepare(
          'select w.*, p.fps payout_fps from workers w left join worker_payout p on p.ref = w.ref order by w.id desc'
        ).all()
      ).results || [];
    const workers = await Promise.all(
      rows.map(async r => {
        let hkid = null;
        if (r.hkid_enc) {
          try {
            hkid = await decrypt(r.hkid_enc, env.HKID_KEY);
          } catch (e) {}
        }
        const { hkid_enc, hkid_hash, ...rest } = parse(r);
        return {
          ...rest,
          hkid,
          whatsapp: !!r.whatsapp,
          anywhere: !!r.anywhere,
          consent_marketing: !!r.consent_marketing
        };
      })
    );
    return json({ ok: true, count: workers.filter(x => x.status !== 'rejected').length, workers }, 200, noindex);
  }
  if (request.method !== 'POST') return json({ ok: false, error: 'method' }, 405, noindex);
  let b;
  try {
    b = await request.json();
  } catch (e) {
    return json({ ok: false, error: 'invalid' }, 400, noindex);
  }
  if (typeof b.ref !== 'string' || !/^RB-[0-9A-F]{6}$/.test(b.ref))
    return json({ ok: false, error: 'invalid' }, 400, noindex);
  if (action === 'status') {
    if (!STATUSES.includes(b.status)) return json({ ok: false, error: 'invalid' }, 400, noindex);
    const r = await env.DB.prepare('update workers set status = ? where ref = ?').bind(b.status, b.ref).run();
    return json({ ok: true, changed: r.meta.changes }, 200, noindex);
  }
  if (action === 'delete') {
    const r = await env.DB.prepare('delete from workers where ref = ?').bind(b.ref).run();
    await env.DB.prepare('delete from worker_payout where ref = ?').bind(b.ref).run();
    return json({ ok: true, changed: r.meta.changes }, 200, noindex);
  }
  return json({ ok: false, error: 'not_found' }, 404, noindex);
}
