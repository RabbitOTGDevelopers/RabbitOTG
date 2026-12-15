// Owner view of people who applied to be workers inside the Partner app (worker_apps). The ID documents are NOT here:
// they are in the owner's Google Form; match them by the email shown. GET lists applicants; POST {ref, status} approves
// ('verified', which opens jobs in the Partner app), marks 'contacted' or 'rejected', or sets it back to 'new'.
import { adminGuard, noindex } from '../../../lib/admin.js';
import { json } from '../../../lib/http.js';

const STATUSES = ['new', 'contacted', 'verified', 'rejected'];
const list = s => {
  try {
    return JSON.parse(s) || [];
  } catch (e) {
    return [];
  }
};
export async function onRequestGet({ request, env }) {
  const denied = await adminGuard(request, env);
  if (denied) return denied;
  const rows =
    (
      await env.DB.prepare(
        'select a.ref,a.status,a.name,a.skills,a.areas,a.anywhere,a.non_local,a.form_at,a.created_at,u.email,u.phone from worker_apps a join users u on u.id = a.user_id order by a.created_at desc limit 500'
      ).all()
    ).results || [];
  return json(
    {
      ok: true,
      apps: rows.map(r => ({
        ...r,
        skills: list(r.skills),
        areas: list(r.areas),
        anywhere: !!r.anywhere,
        non_local: !!r.non_local
      }))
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
  if (typeof b.ref !== 'string' || !/^A-[0-9A-F]{8}$/.test(b.ref) || !STATUSES.includes(b.status))
    return json({ ok: false, error: 'invalid' }, 400, noindex);
  const r = await env.DB.prepare('update worker_apps set status = ? where ref = ?').bind(b.status, b.ref).run();
  return json({ ok: true, changed: r.meta.changes }, 200, noindex);
}
export const onRequest = () => new Response('Method not allowed', { status: 405 });
