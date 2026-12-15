// What the owner owes each worker. GET lists payouts (with the worker's name, email, phone and FPS details to pay them); POST {task_id} marks one as paid after you transferred the money.
import { adminGuard, noindex } from '../../../lib/admin.js';
import { json } from '../../../lib/http.js';
import { notify, deliver } from '../../../lib/app/push.js';
import { decrypt } from '../../../lib/crypto.js';
export async function onRequestGet({ request, env }) {
  const denied = await adminGuard(request, env);
  if (denied) return denied;
  const rows =
    (
      await env.DB.prepare(
        'select p.task_id,p.amount_cents,p.status,p.created_at,p.paid_at,u.email,coalesce(w.phone,u.phone) phone,coalesce(w.name_en,a.name) name,coalesce(w.ref,a.ref) ref,wp.fps,b.bank,b.holder,b.account_enc from payouts p join users u on u.id = p.worker_user_id left join workers w on w.email = u.email left join worker_apps a on a.user_id = u.id left join worker_payout wp on wp.ref = w.ref left join worker_bank b on b.user_id = u.id order by p.created_at desc limit 500'
      ).all()
    ).results || [];
  // Bank details (version 19) replace FPS: the admin page shows them in the same column as 'fps'. The account number is decrypted here only.
  const cache = {};
  for (const r of rows) {
    if (r.bank) {
      const key = r.email;
      if (!(key in cache)) {
        try {
          cache[key] = `${r.bank} / ${r.holder} / ${env.HKID_KEY ? await decrypt(r.account_enc, env.HKID_KEY) : '?'}`;
        } catch (e) {
          cache[key] = `${r.bank} / ${r.holder} / (cannot read)`;
        }
      }
      r.fps = cache[key];
    }
    delete r.account_enc;
    delete r.holder;
  }
  return json(
    {
      ok: true,
      owed_cents: rows.filter(r => r.status === 'owed').reduce((s, r) => s + r.amount_cents, 0),
      payouts: rows
    },
    200,
    noindex
  );
}
export async function onRequestPost({ request, env }) {
  const denied = await adminGuard(request, env);
  if (denied) return denied;
  let b;
  try {
    b = await request.json();
  } catch (e) {
    return json({ ok: false, error: 'invalid' }, 400, noindex);
  }
  if (typeof b.task_id !== 'string' || !/^T-[0-9A-F]{8}$/.test(b.task_id))
    return json({ ok: false, error: 'invalid' }, 400, noindex);
  const r = await env.DB.prepare(
    "update payouts set status = 'paid', paid_at = ? where task_id = ? and status = 'owed'"
  )
    .bind(new Date().toISOString(), b.task_id)
    .run();
  if (r.meta.changes) {
    // tell the worker (Partner app notification)
    const p = await env.DB.prepare(
      'select p.worker_user_id, p.amount_cents, t.id, t.title, t.district, t.starts_at from payouts p join tasks t on t.id = p.task_id where p.task_id = ?'
    )
      .bind(b.task_id)
      .first();
    if (p) {
      await notify(env, [p.worker_user_id], 'worker', 'paid', p, {
        amount: (p.amount_cents / 100).toLocaleString('en-US')
      });
      await deliver(env, 5);
    }
  }
  return json({ ok: true, changed: r.meta.changes }, 200, noindex);
}
export const onRequest = () => new Response('Method not allowed', { status: 405 });
