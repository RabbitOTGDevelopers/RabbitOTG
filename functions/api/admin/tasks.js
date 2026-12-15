// Owner view of app tasks (the Tasks tab of /admin.html).
// GET /api/admin/tasks: the latest 200 tasks with totals per status. Tasks that need the owner's decision (an open
// problem report on a job not decided yet) come first, with every report (who, when, text), the card hold deadline
// and contact details of both sides. The time rules (sweep) run first, so statuses are current.
// POST /api/admin/tasks {task_id, action}: the owner's decision on a reported problem:
//   'confirm' charges the held money and owes the worker (as if the customer confirmed; only once the job has started),
//   'release' gives the hold back to the customer and cancels the task,
//   'dismiss' closes the reports and the job carries on as normal (including the automatic confirmation).
import { adminGuard, noindex } from '../../../lib/admin.js';
import { json } from '../../../lib/http.js';
import {
  catchUp,
  closeReports,
  confirmTask,
  releasePayment,
  settleGroup,
  sweep,
  taskTimes
} from '../../../lib/app/api.js';
import { notify, deliver } from '../../../lib/app/push.js';

const JOB_STATES = ['accepted', 'in_progress', 'awaiting_confirm'];

export async function onRequestGet({ request, env }) {
  const denied = await adminGuard(request, env);
  if (denied) return denied;
  await sweep(env);
  const rows =
    (
      await env.DB.prepare(
        `select t.id,t.status,t.pay_status,t.category,t.title,t.district,t.starts_at,t.hours,t.price_cents,t.fee_cents,
          t.created_at,t.finished_at,t.customer_id,t.worker_user_id,
          c.name customer_name,c.email customer_email,c.phone customer_phone,
          coalesce(wk.name_en,w.name) worker_name,w.email worker_email,coalesce(wk.phone,w.phone) worker_phone,
          x.capture_before,x.issue,x.issue_at,x.resolved_at,x.resolution,
          coalesce(m.pay_mode,'digital') pay_mode,m.group_id,coalesce(m.seq,1) helper_no,coalesce(m.group_size,1) helpers_total
        from tasks t left join users c on c.id = t.customer_id left join users w on w.id = t.worker_user_id
          left join workers wk on wk.email = w.email left join task_extra x on x.task_id = t.id left join task_meta m on m.task_id = t.id
        order by (x.issue_at is not null and x.resolved_at is null and t.status in ('accepted','in_progress','awaiting_confirm')) desc,
          t.created_at desc limit 200`
      ).all()
    ).results || [];
  // reports and worker cancellations of the listed tasks (both tables stay small; D1 allows only 100 bound values,
  // so this filters in code instead of using "in (?,?,...)" with 200 ids)
  const listed = new Set(rows.map(r => r.id));
  const reports = (
    (
      await env.DB.prepare(
        'select task_id,role,reason,at,closed_at from task_reports order by at desc limit 5000'
      ).all()
    ).results || []
  )
    .filter(p => listed.has(p.task_id))
    .reverse();
  const drops = (
    (
      await env.DB.prepare(
        'select d.task_id,d.at,coalesce(wk.name_en,u.name) name from task_dropouts d left join users u on u.id = d.worker_user_id left join workers wk on wk.email = u.email order by d.at desc limit 5000'
      ).all()
    ).results || []
  )
    .filter(d => listed.has(d.task_id))
    .reverse();
  const tasks = rows.map(r => {
    const open = !!(r.issue_at && !r.resolved_at);
    let reps = reports.filter(p => p.task_id === r.id).map(({ task_id, ...p }) => p);
    // a report made with version 12 exists only in task_extra (one text, from the customer)
    if (!reps.length && r.issue_at)
      reps = [{ role: 'customer', reason: r.issue, at: r.issue_at, closed_at: r.resolved_at }];
    const { capture_before, issue, customer_id, worker_user_id, ...rest } = r;
    return {
      ...rest,
      ...taskTimes(r, r),
      needs_decision: open && JOB_STATES.includes(r.status),
      reports: reps,
      dropouts: drops.filter(d => d.task_id === r.id).map(d => ({ at: d.at, name: d.name }))
    };
  });
  const by = (await env.DB.prepare('select status, count(*) n from tasks group by status').all()).results || [];
  return json({ ok: true, by_status: Object.fromEntries(by.map(r => [r.status, r.n])), tasks }, 200, noindex);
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
  if (
    typeof b.task_id !== 'string' ||
    !/^T-[0-9A-F]{8}$/.test(b.task_id) ||
    !['confirm', 'release', 'dismiss'].includes(b.action)
  )
    return json({ ok: false, error: 'invalid' }, 400, noindex);
  const row = await env.DB.prepare('select * from tasks where id = ?').bind(b.task_id).first();
  if (!row) return json({ ok: false, error: 'not_found' }, 404, noindex);
  const t = await catchUp(env, row); // e.g. a job whose end just passed is awaiting_confirm, so it can be confirmed
  try {
    if (!JOB_STATES.includes(t.status)) return json({ ok: false, error: 'bad_state' }, 409, noindex);
    if (b.action === 'confirm') {
      await confirmTask(env, t, 'owner'); // only for a job that has started or ended (in_progress / awaiting_confirm)
    } else if (b.action === 'release') {
      await releasePayment(env, t);
      await env.DB.prepare(
        "update tasks set status = 'cancelled', cancelled_at = ? where id = ? and status in ('accepted','in_progress','awaiting_confirm')"
      )
        .bind(new Date().toISOString(), t.id)
        .run();
      await settleGroup(env, t.id);
      await notify(env, [t.customer_id], 'customer', 'released_customer', t);
      await notify(env, [t.worker_user_id], 'worker', 'released_worker', t);
    } else {
      await notify(env, [t.customer_id], 'customer', 'dismissed', t);
      await notify(env, [t.worker_user_id], 'worker', 'dismissed', t);
    }
  } catch (e) {
    return json({ ok: false, error: e.code || 'server' }, e.status || 500, noindex);
  }
  await closeReports(env, t.id, { confirm: 'confirmed', release: 'released', dismiss: 'dismissed' }[b.action]);
  // a dismissed report on a job already past its automatic confirmation time is confirmed right away
  if (b.action === 'dismiss')
    await catchUp(env, await env.DB.prepare('select * from tasks where id = ?').bind(t.id).first());
  await deliver(env, 10); // the notifications above (the timer sends any left)
  return json({ ok: true }, 200, noindex);
}
export const onRequest = () => new Response('Method not allowed', { status: 405 });
