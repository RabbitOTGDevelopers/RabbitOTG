// Routes (all JSON; errors come back as {ok:false, error:'<code>'} with an HTTP status, see handle() at the end):
//   POST auth/request-otp {email, lang, captcha}   email a 6-digit sign-in code (lib/otp.js; CAPTCHA: lib/captcha.js)
//   POST auth/verify {email, code}           log in or sign up; returns a session token
//   POST auth/logout                         end this session
//   GET  me / PATCH me                       the signed-in user (+ worker registration, if any) / change name and mobile
//   POST assistant                           AI task assistant turn (lib/app/assistant.js)
//   GET  config | templates                  public (no sign-in): app settings / "Popular" job ideas for the home screen
//   GET  worker/feed | worker/jobs | worker/earnings   the Partner app
//   GET  worker/form | POST worker/apply     the worker application (the ID documents go to the owner's Google Form)
//   PATCH worker/bank                        bank details for payouts (replaces FPS)
//   POST photos {kind,data,task_id?} | GET|DELETE photos/:id   optional profile and task photos
//   POST tasks / GET tasks                   post a task: pay_mode digital (Stripe Checkout) or cash, helpers 1 to 5
//   GET  tasks/:id, GET|POST tasks/:id/messages
//   POST tasks/:id/pay|cancel|confirm|rate|report|accept   (cancel: the customer, or the worker 10 h or more before)
//   POST push/register {token, app, lang} | push/unregister {token}   phones for notifications (lib/app/push.js)
//   POST stripe/webhook                      Stripe says a card was authorised
// Task status: awaiting_payment -> open (card held) -> accepted -> in_progress (from the start time) ->
// awaiting_confirm (from the end time) -> completed; or cancelled (by the customer, unpaid after 2 h, or the owner) /
// expired (nobody accepted before the start time). A worker who cancels puts the task back to open.
// The worker never checks in or out: catchUp() moves the job on by the clock.
// Money (pay_status): unpaid -> authorized (held) -> captured (taken at confirm) | canceled (hold released).
// The app API (/api/v1/*). One router, small handlers. Every request after sign-in carries "Authorization: Bearer rb_...".
import { json, clientIp } from '../http.js';
import { randomHex, encrypt } from '../crypto.js';
import { TEMPLATES } from './templates.js';
import { DISTRICTS, SKILLS } from '../validate.js';
import {
  ApiError,
  fail,
  nowIso,
  normPhone,
  readJson,
  str,
  createSession,
  authUser,
  bearer,
  sha256,
  workerRow,
  activeWorker,
  feePct,
  cashPct,
  normBank
} from './core.js';
import { sendCode, checkCode, normEmail } from '../otp.js';
import { stripe, verifyWebhook } from './stripe.js';
import { assistant } from './assistant.js';
import { notify, notifyNewJob, deliver, takeQueued, registerToken, unregisterToken } from './push.js';

const MIN_PRICE = 50,
  MAX_PRICE = 5000; // HKD per task
const MAX_DAYS_AHEAD = 6; // a card hold lasts about 7 days (Stripe gives the exact deadline: capture_before)
// Time rules (applied by catchUp): an unpaid task is cancelled after UNPAID_MS; an unaccepted one expires at its start;
// an accepted one is 'awaiting_confirm' from its end (start + hours); an unconfirmed one is confirmed automatically
// AUTO_CONFIRM_MS after its end, or earlier so the card is charged HOLD_MARGIN_MS before its hold runs out.
const UNPAID_MS = 2 * 3600e3;
const AUTO_CONFIRM_MS = 48 * 3600e3;
const HOLD_MARGIN_MS = 6 * 3600e3;
const HOLD_FALLBACK_MS = 6.5 * 864e5; // when Stripe did not say: holds on online card payments last 7 days from payment
const WORKER_CANCEL_MS = 10 * 3600e3; // a worker may cancel an accepted job until 10 h before its start, not later
const MAX_REPORTS = 5; // problem reports per person per task
const MAX_HELPERS = 5; // helpers wanted for one job (the job is posted once per helper behind the scenes)
const MAX_TASK_PHOTOS = 3;
const LIVE = ['awaiting_payment', 'open', 'accepted', 'in_progress', 'awaiting_confirm']; // a task nobody has decided yet
const JOB_STATES = ['accepted', 'in_progress', 'awaiting_confirm']; // a worker is assigned and the job is not decided yet

// Small helpers: a success answer, the site address (for Stripe's return pages), and JSON parsing that cannot throw.
const ok = (o = {}) => json({ ok: true, ...o });
const siteUrl = env => (env.SITE_URL || 'https://rabbitotg.com').replace(/\/$/, '');
const parseJson = (s, d) => {
  try {
    return JSON.parse(s);
  } catch (e) {
    return d;
  }
};

// How a task is paid and grouped (task_meta). No row = an old task: digital, one helper.
const metaOf = async (env, id) =>
  (await env.DB.prepare('select * from task_meta where task_id = ?').bind(id).first()) || {
    pay_mode: 'digital',
    group_id: null,
    seq: 1,
    group_size: 1,
    settled: 0,
    repost_of: null
  };
// The tasks posted together with this one (itself included), in order.
async function groupTasks(env, t) {
  const m = await metaOf(env, t.id);
  if (!m.group_id) return [t];
  return (
    (
      await env.DB.prepare(
        'select t.* from tasks t join task_meta m on m.task_id = t.id where m.group_id = ? order by m.seq'
      )
        .bind(m.group_id)
        .all()
    ).results || []
  );
}
const avatarOf = async (env, userId) =>
  (await env.DB.prepare("select id from photos where owner_id = ? and kind = 'avatar'").bind(userId).first())?.id ||
  null;

/* ---------- shaping ---------- */
// Average stars a user received, rounded to one decimal; avg is null when nobody rated them yet.
async function ratingOf(env, userId) {
  const r = await env.DB.prepare('select count(*) n, avg(stars) a from ratings where to_user = ?').bind(userId).first();
  return { count: r.n, avg: r.n ? Math.round(r.a * 10) / 10 : null };
}
// The user fields the apps may see (never session data).
const userView = u => ({ id: u.id, email: u.email, phone: u.phone || '', name: u.name || '' });
// A task as one viewer may see it. The customer and the assigned worker see the address and each other's name;
// anyone else (a worker browsing the feed) sees no address. earning_cents is the price minus the platform share
// (PLATFORM_FEE_PCT, fixed at confirmation).
async function taskView(env, t, viewer) {
  const mine = t.customer_id === viewer.id,
    assigned = t.worker_user_id === viewer.id;
  const meta = await metaOf(env, t.id),
    pct = meta.pay_mode === 'cash' ? cashPct(env) : feePct(env),
    fee = t.status === 'completed' ? t.fee_cents : Math.round((t.price_cents * pct) / 100);
  const v = {
    id: t.id,
    category: t.category,
    title: t.title,
    description: t.description || '',
    district: t.district,
    starts_at: t.starts_at,
    hours: t.hours,
    price_cents: t.price_cents,
    earning_cents: t.price_cents - fee,
    status: t.status,
    pay_status: t.pay_status,
    created_at: t.created_at,
    end_at: new Date(endOf(t)).toISOString(),
    role: mine ? 'customer' : assigned ? 'worker' : 'viewer',
    pay_mode: meta.pay_mode,
    group_id: meta.group_id || null,
    helper_no: meta.seq,
    helpers_total: meta.group_size,
    repost_of: meta.repost_of || null,
    photos: (
      (await env.DB.prepare('select id from photos where task_id = ? order by created_at').bind(t.id).all()).results ||
      []
    ).map(r => r.id)
  };
  if (mine || assigned) {
    v.address = t.address;
    // a reported problem (paused auto-confirmation) and when the job will be confirmed if the customer does nothing
    const x = await extraOf(env, t.id),
      at = t.status === 'awaiting_confirm' ? autoConfirmAt(t, x) : null,
      reps = await openReports(env, t, x);
    v.issue = reps.length > 0;
    v.issue_by_me = reps.some(r => r.user_id === viewer.id);
    v.issue_by_other = reps.some(r => r.user_id !== viewer.id);
    v.auto_confirm_at = at === null ? null : new Date(at).toISOString();
  }
  // the worker's last moment to cancel (WORKER_CANCEL_MS before the start)
  if (assigned && t.status === 'accepted')
    v.cancel_until = new Date(Date.parse(t.starts_at) - WORKER_CANCEL_MS).toISOString();
  // the customer's task is back to "Finding a worker" because the helper who had accepted it cancelled
  if (mine && t.status === 'open')
    v.helper_cancelled = !!(await env.DB.prepare('select 1 from task_dropouts where task_id = ? limit 1')
      .bind(t.id)
      .first());
  if (t.worker_user_id && (mine || assigned)) {
    const w = await env.DB.prepare(
      'select u.id, coalesce(w.name_en,u.name) name from users u left join workers w on w.email = u.email where u.id = ?'
    )
      .bind(t.worker_user_id)
      .first();
    v.worker = {
      name: (w && w.name) || 'Worker',
      rating: await ratingOf(env, t.worker_user_id),
      photo_id: await avatarOf(env, t.worker_user_id)
    };
  }
  if (assigned) {
    const c = await env.DB.prepare('select name from users where id = ?').bind(t.customer_id).first();
    v.customer = { name: ((c && c.name) || 'Customer').split(' ')[0], photo_id: await avatarOf(env, t.customer_id) };
  }
  if (mine || assigned) {
    const r = await env.DB.prepare('select stars from ratings where task_id = ? and from_user = ?')
      .bind(t.id, viewer.id)
      .first();
    v.my_rating = r ? r.stars : null;
  }
  return v;
}
// Loads a task by id (T- and 8 hex digits) or answers 404, brought up to date with the time rules first, so whoever
// looks at a task (list, detail screen, any action) sees the same, current status.
async function loadTask(env, id) {
  if (!/^T-[0-9A-F]{8}$/.test(id)) fail('not_found', 404);
  const t = await env.DB.prepare('select * from tasks where id = ?').bind(id).first();
  return t ? catchUp(env, t) : fail('not_found', 404);
}
// When the job ends: start time + hours, in ms.
const endOf = t => Date.parse(t.starts_at) + t.hours * 3600e3;
// More about a task, kept in task_extra so the tasks table needs no change: Stripe's capture deadline and a reported problem.
const extraOf = async (env, id) => ({
  ...((await env.DB.prepare('select * from task_extra where task_id = ?').bind(id).first()) || {}),
  cash: (await metaOf(env, id)).pay_mode === 'cash'
});
// When an unconfirmed, ended job is confirmed automatically (ms): 48 h after it ended, or earlier so the card is
// charged before its hold runs out. null while a reported problem is not resolved: the owner decides then.
function autoConfirmAt(t, x) {
  if (x.issue_at && !x.resolved_at) return null;
  const ended = Date.parse(t.finished_at || '') || endOf(t);
  const cash = x.cash || x.pay_mode === 'cash'; // a cash job has no card hold to run out
  const hold = cash
    ? Infinity
    : x.capture_before
      ? x.capture_before * 1000 - HOLD_MARGIN_MS
      : Date.parse(t.created_at) + HOLD_FALLBACK_MS - HOLD_MARGIN_MS;
  return Math.min(ended + AUTO_CONFIRM_MS, hold);
}
// The problem reports still waiting for the owner's decision. Reports made with version 12 exist only in task_extra
// (one text, always the customer's), so they are shown as one customer report.
async function openReports(env, t, x) {
  if (!x.issue_at || x.resolved_at) return [];
  const rows =
    (
      await env.DB.prepare(
        'select user_id, role, reason, at from task_reports where task_id = ? and closed_at is null order by at'
      )
        .bind(t.id)
        .all()
    ).results || [];
  return rows.length ? rows : [{ user_id: t.customer_id, role: 'customer', reason: x.issue, at: x.issue_at }];
}
// Closes the open reports of a task: the owner decided ('confirmed', 'released', 'dismissed') or the worker cancelled.
// After 'dismissed' the job carries on as normal, including the automatic confirmation.
export async function closeReports(env, taskId, resolution) {
  const at = nowIso();
  await env.DB.prepare('update task_reports set closed_at = ? where task_id = ? and closed_at is null')
    .bind(at, taskId)
    .run();
  await env.DB.prepare(
    'insert into task_extra (task_id,resolved_at,resolution) values (?,?,?) on conflict (task_id) do update set resolved_at = excluded.resolved_at, resolution = excluded.resolution'
  )
    .bind(taskId, at, resolution)
    .run();
}
// For the owner's task list: the times that matter (ISO strings or null).
export function taskTimes(t, x) {
  const at = t.status === 'awaiting_confirm' ? autoConfirmAt(t, x) : null;
  return {
    end_at: new Date(endOf(t)).toISOString(),
    auto_confirm_at: at === null ? null : new Date(at).toISOString(),
    hold_until: x.capture_before ? new Date(x.capture_before * 1000).toISOString() : null
  };
}
// Which side of the task this user is on; anyone else gets 403.
function party(t, user) {
  if (t.customer_id === user.id) return 'customer';
  if (t.worker_user_id === user.id) return 'worker';
  return fail('forbidden', 403);
}

/* ---------- payments ---------- */
// The customer's card is now held for this task: it becomes 'open' and shows in matching workers' feeds.
// If the task was cancelled in the meantime, the late hold is released at once.
async function markAuthorized(env, taskId, pi) {
  const t = await env.DB.prepare('select * from tasks where id = ?').bind(taskId).first();
  if (!t || t.pay_status !== 'unpaid') return;
  if (t.status === 'awaiting_payment') {
    // one hold pays for every task posted together (several helpers)
    const members = await groupTasks(env, t);
    const opened = [];
    for (const m of members) {
      const r = await env.DB.prepare(
        "update tasks set pay_status = 'authorized', stripe_pi = ?, status = 'open' where id = ? and status = 'awaiting_payment' and pay_status = 'unpaid'"
      )
        .bind(pi || null, m.id)
        .run();
      if (r.meta.changes) opened.push(m.id);
    }
    await rememberHoldDeadline(env, opened, pi);
    // workers hear about the job once, not once per helper wanted
    if (opened.length)
      await notifyNewJob(
        env,
        await env.DB.prepare('select * from tasks where id = ?').bind(opened[0]).first(),
        feePct(env)
      );
  } else if (pi && ['cancelled', 'expired'].includes(t.status)) {
    // paid after the task was cancelled: give the money back at once
    await stripe(env, 'POST', `/v1/payment_intents/${pi}/cancel`, {}, `cancel-late-${taskId}`);
    await env.DB.prepare("update tasks set pay_status = 'canceled', stripe_pi = ? where id = ?").bind(pi, taskId).run();
  }
}
// Stores Stripe's deadline for taking the held money (the card charge's capture_before, unix seconds). Stripe asks
// apps to read it rather than assume 7 days. If it cannot be read, autoConfirmAt() assumes 7 days from payment.
async function rememberHoldDeadline(env, taskIds, pi) {
  if (!pi || !taskIds.length) return;
  try {
    const p = await stripe(env, 'GET', `/v1/payment_intents/${pi}?expand[]=latest_charge`);
    const cb = p.latest_charge && p.latest_charge.payment_method_details && p.latest_charge.payment_method_details.card;
    if (cb && Number.isInteger(cb.capture_before))
      for (const taskId of taskIds)
        await env.DB.prepare(
          'insert into task_extra (task_id,capture_before) values (?,?) on conflict (task_id) do update set capture_before = excluded.capture_before'
        )
          .bind(taskId, cb.capture_before)
          .run();
  } catch (e) {
    console.error('hold deadline', taskIds.join(','), e && e.message);
  }
}
/* Asks Stripe whether the customer finished paying. Used when they come back to the app, and as a backup if a webhook is late. */
async function syncPayment(env, t) {
  if (t.pay_status !== 'unpaid' || t.status !== 'awaiting_payment' || !t.stripe_session) return t;
  const s = await stripe(env, 'GET', '/v1/checkout/sessions/' + t.stripe_session);
  if (s.status === 'complete' && s.payment_intent) {
    const pi = await stripe(env, 'GET', '/v1/payment_intents/' + s.payment_intent);
    if (pi.status === 'requires_capture' || pi.status === 'succeeded') await markAuthorized(env, t.id, pi.id);
  }
  return loadTask(env, t.id);
}
// Closes an unused Stripe payment page, so a cancelled task cannot be paid any more. Errors are ignored.
async function closeCheckout(env, t) {
  if (t.status === 'awaiting_payment' && t.stripe_session) {
    try {
      await stripe(env, 'POST', `/v1/checkout/sessions/${t.stripe_session}/expire`, {});
    } catch (e) {}
  }
}
// Gives up the hold on the customer's card (cancel, nobody accepted in time, or the owner after a problem). Nothing is charged.
export async function releasePayment(env, t) {
  if ((await metaOf(env, t.id)).group_id) {
    // a shared hold: only this helper's share is marked, settleGroup() gives the money back or takes it once no helper is pending
    await env.DB.prepare("update tasks set pay_status = 'canceled' where id = ? and pay_status = 'authorized'")
      .bind(t.id)
      .run();
    return;
  }
  if (t.pay_status === 'authorized' && t.stripe_pi) {
    await stripe(env, 'POST', `/v1/payment_intents/${t.stripe_pi}/cancel`, {}, `cancel-${t.id}`);
    await env.DB.prepare("update tasks set pay_status = 'canceled' where id = ?").bind(t.id).run();
  }
}
/* Several helpers share one card hold. When none of them is still pending (every task completed, cancelled or
   expired), take the money for the completed ones (a partial capture: Stripe gives the rest back) or release the
   whole hold if none was completed. Safe to call again: task_meta.settled stops a second run. */
export async function settleGroup(env, taskId) {
  const m = await metaOf(env, taskId);
  if (!m.group_id || m.settled) return;
  const members = await groupTasks(env, { id: taskId });
  if (members.some(x => LIVE.includes(x.status))) return;
  const pi = (members.find(x => x.stripe_pi) || {}).stripe_pi;
  const held = members.some(x => ['authorized', 'canceled'].includes(x.pay_status));
  const done = members.filter(x => x.status === 'completed'),
    sum = done.reduce((a, x) => a + x.price_cents, 0),
    total = members.reduce((a, x) => a + x.price_cents, 0);
  if (pi && held) {
    if (!done.length) {
      try {
        await stripe(env, 'POST', `/v1/payment_intents/${pi}/cancel`, {}, `cancel-${m.group_id}`);
      } catch (e) {
        console.error('settle cancel', m.group_id, e && (e.code || e.message)); // e.g. already cancelled
      }
    } else
      await stripe(
        env,
        'POST',
        `/v1/payment_intents/${pi}/capture`,
        sum < total ? { amount_to_capture: sum } : {},
        `capture-${m.group_id}`
      );
  }
  for (const x of members)
    await env.DB.prepare("update tasks set pay_status = ? where id = ? and pay_status in ('authorized','canceled')")
      .bind(x.status === 'completed' ? 'captured' : 'canceled', x.id)
      .run();
  await env.DB.prepare('update task_meta set settled = 1 where group_id = ?').bind(m.group_id).run();
}
// The job is done: take the held money (capture), fix the platform share, and record what is owed to the worker
// in payouts (the owner pays by hand, by FPS, and marks it paid in /api/admin/payouts). Used by the customer's
// Confirm, by catchUp() when the customer did not answer in time, and by the owner after a reported problem.
// by: 'customer' (they pressed Confirm), 'auto' (catchUp) or 'owner' (admin page): decides who is notified.
export async function confirmTask(env, t, by = 'customer') {
  if (!['in_progress', 'awaiting_confirm'].includes(t.status) || !t.worker_user_id) fail('bad_state', 409);
  const meta = await metaOf(env, t.id),
    cash = meta.pay_mode === 'cash',
    grouped = !!meta.group_id;
  // digital: take the held money now (a group takes it once, in settleGroup). Cash: the worker was paid by the customer.
  if (!cash) {
    if (t.pay_status === 'authorized') {
      if (!grouped) await stripe(env, 'POST', `/v1/payment_intents/${t.stripe_pi}/capture`, {}, `capture-${t.id}`);
    } else if (t.pay_status !== 'captured') fail('not_paid', 409);
  }
  const pct = cash ? cashPct(env) : feePct(env),
    fee = Math.round((t.price_cents * pct) / 100);
  const pay = cash || grouped ? t.pay_status : 'captured';
  const r = await env.DB.prepare(
    "update tasks set status = 'completed', pay_status = ?, fee_cents = ?, confirmed_at = ? where id = ? and status in ('in_progress','awaiting_confirm')"
  )
    .bind(pay, fee, nowIso(), t.id)
    .run();
  if (r.meta.changes) {
    if (cash) {
      // RabbitOTG's share of a cash job is recorded while CASH_FEE_PCT is above 0 (nothing is collected automatically yet)
      if (fee > 0)
        await env.DB.prepare(
          'insert or ignore into cash_fees (task_id,worker_user_id,amount_cents,created_at) values (?,?,?,?)'
        )
          .bind(t.id, t.worker_user_id, fee, nowIso())
          .run();
    } else {
      await env.DB.prepare('insert or ignore into payouts (task_id,worker_user_id,amount_cents) values (?,?,?)')
        .bind(t.id, t.worker_user_id, t.price_cents - fee)
        .run();
      await notify(env, [t.worker_user_id], 'worker', 'earned', t, { earn: Math.round((t.price_cents - fee) / 100) });
    }
    if (by !== 'customer') await notify(env, [t.customer_id], 'customer', 'auto_confirmed', t);
    if (grouped) await settleGroup(env, t.id);
  }
}
/* The time rules for one task (see the constants at the top). There is no scheduler on this plan, so they are applied
   whenever a task is read (loadTask) and, for tasks nobody is looking at, by sweep() when a list loads. Steps can
   follow each other in one call (an accepted job long past its end becomes awaiting_confirm, then completed).
   A failure (e.g. Stripe unreachable) is logged and the task is returned as it was, to be tried again next time. */
export async function catchUp(env, t) {
  for (let i = 0; i < 3; i++) {
    const now = Date.now();
    try {
      if (t.status === 'awaiting_payment' && Date.parse(t.created_at) < now - UNPAID_MS) {
        await closeCheckout(env, t);
        await env.DB.prepare(
          "update tasks set status = 'cancelled', cancelled_at = ? where id = ? and status = 'awaiting_payment'"
        )
          .bind(nowIso(), t.id)
          .run();
      } else if (t.status === 'open' && Date.parse(t.starts_at) < now) {
        await releasePayment(env, t);
        const r = await env.DB.prepare("update tasks set status = 'expired' where id = ? and status = 'open'")
          .bind(t.id)
          .run();
        if (r.meta.changes) await notify(env, [t.customer_id], 'customer', 'expired', t);
        await settleGroup(env, t.id);
      } else if ((t.status === 'accepted' || t.status === 'in_progress') && endOf(t) <= now) {
        // the booked time is over: the customer is asked to confirm, whether or not the worker tapped Start/Finish
        const r = await env.DB.prepare(
          "update tasks set status = 'awaiting_confirm', finished_at = ? where id = ? and status in ('accepted','in_progress')"
        )
          .bind(new Date(endOf(t)).toISOString(), t.id)
          .run();
        if (r.meta.changes) await notify(env, [t.customer_id], 'customer', 'please_confirm', t);
      } else if (t.status === 'accepted' && Date.parse(t.starts_at) <= now) {
        // the start time has come: the job is in progress (the worker does not check in)
        await env.DB.prepare(
          "update tasks set status = 'in_progress', started_at = ? where id = ? and status = 'accepted'"
        )
          .bind(t.starts_at, t.id)
          .run();
      } else if (t.status === 'awaiting_confirm') {
        const at = autoConfirmAt(t, await extraOf(env, t.id));
        if (at === null || at > now) return t;
        await confirmTask(env, t, 'auto');
      } else return t;
    } catch (e) {
      console.error('catch-up', t.id, t.status, (e && e.message) || e);
      return t;
    }
    t = await env.DB.prepare('select * from tasks where id = ?').bind(t.id).first();
  }
  return t;
}
/* Housekeeping for tasks nobody is looking at: a few of each kind per list load (and when the owner lists tasks). */
export async function sweep(env) {
  const iso = nowIso();
  const due = [
    [
      "select * from tasks where status = 'awaiting_payment' and created_at < ? limit 5",
      new Date(Date.now() - UNPAID_MS).toISOString()
    ],
    ["select * from tasks where status = 'open' and starts_at < ? limit 5", iso],
    ["select * from tasks where status = 'accepted' and starts_at <= ? limit 5", iso],
    [
      "select * from tasks where status in ('accepted','in_progress') and julianday(starts_at) + hours / 24.0 <= julianday(?) limit 5",
      iso
    ],
    [
      "select t.* from tasks t join task_meta m on m.task_id = t.id where m.group_id is not null and m.settled = 0 and t.status in ('completed','cancelled','expired') limit 5"
    ],
    [
      "select t.* from tasks t left join task_extra x on x.task_id = t.id where t.status = 'awaiting_confirm' and (x.issue_at is null or x.resolved_at is not null) order by t.finished_at limit 5"
    ]
  ];
  for (const [q, arg] of due) {
    const st = env.DB.prepare(q);
    for (const t of (await (arg === undefined ? st : st.bind(arg)).all()).results || []) {
      await catchUp(env, t);
      await settleGroup(env, t.id).catch(e => console.error('settle', t.id, e && (e.code || e.message)));
    }
  }
}

/* ---------- handlers ---------- */
// ---------- sign-in and profile ----------
// Emails a sign-in code. Limits (5 per address, 20 per IP per hour) are in lib/otp.js.
async function requestOtp({ request, env }) {
  const b = await readJson(request),
    email = normEmail(b.email);
  if (!email) fail('invalid_email');
  await sendCode(env, email, 'app', clientIp(request), b.lang, b.captcha); // captcha: from /captcha.html in the app
  return ok();
}
/* Does this account still have to accept the privacy statement? A consent given at the website sign-up or in the app
   (user_consents), or the consent boxes of a worker registration, count. */
async function needsConsent(env, u) {
  if (await env.DB.prepare("select 1 from user_consents where user_id = ? and kind = 'pics'").bind(u.id).first())
    return false;
  return !(await workerRow(env, u));
}
/* The same code both logs in and signs up: an unknown email gets a new account. The answer says which happened
   (new_account), so the app can say "Create your account" or "Welcome back"; it is only known after the right code. */
async function verifyOtp({ request, env }) {
  const b = await readJson(request),
    email = normEmail(b.email);
  if (!email) fail('invalid_email');
  await checkCode(env, email, 'app', b.code);
  let u = await env.DB.prepare('select * from users where email = ?').bind(email).first();
  const created = !u;
  if (!u) {
    // a worker who registered on the website starts with the name and mobile from that registration
    const id = 'U-' + randomHex(8),
      w = await env.DB.prepare('select name_en, phone from workers where email = ?').bind(email).first();
    await env.DB.prepare('insert into users (id,email,name,phone) values (?,?,?,?)')
      .bind(id, email, w ? w.name_en : null, w ? w.phone : null)
      .run();
    u = await env.DB.prepare('select * from users where id = ?').bind(id).first();
  }
  await env.DB.prepare('update users set last_login = ? where id = ?').bind(nowIso(), u.id).run();
  return ok({
    token: await createSession(env, u.id),
    user: userView(u),
    worker_status: (await workerRow(env, u))?.status || null,
    new_account: created,
    needs_consent: await needsConsent(env, u)
  });
}
// Deletes this session's token (the app also forgets it).
async function logout({ request, env }) {
  await authUser(request, env);
  await env.DB.prepare('delete from sessions where token_hash = ?')
    .bind(await sha256(bearer(request)))
    .run();
  return ok();
}
// The worker's bank details for payouts: bank, holder and the last 4 digits only (the number stays encrypted).
const bankOf = async (env, userId) => {
  const b = await env.DB.prepare('select bank, holder, account_last from worker_bank where user_id = ?')
    .bind(userId)
    .first();
  return b ? { bank: b.bank, holder: b.holder, last4: b.account_last } : null;
};
// The signed-in user, their rating, and their worker registration (status decides what the Partner app shows).
async function getMe({ request, env }) {
  const u = await authUser(request, env),
    w = await workerRow(env, u);
  return ok({
    user: userView(u),
    photo_id: await avatarOf(env, u.id),
    rating: await ratingOf(env, u.id),
    worker: w
      ? {
          ref: w.ref,
          status: w.status,
          name: w.name_en,
          from_app: !!w.from_app,
          skills: parseJson(w.skills, []),
          areas: parseJson(w.areas, []),
          anywhere: !!w.anywhere,
          bank: await bankOf(env, u.id)
        }
      : null
  });
}
// Changes name and/or mobile. The email cannot change: it is the sign-in.
async function patchMe({ request, env }) {
  const u = await authUser(request, env),
    b = await readJson(request);
  let name = u.name,
    phone = u.phone; // the email is the sign-in and cannot be changed here
  if ('name' in b) {
    name = str(b.name, 1, 60);
    if (!name) fail('invalid_name');
  }
  if ('phone' in b) {
    phone = normPhone(b.phone);
    if (!phone) fail('invalid_phone');
  }
  // Finishing a new account (no name or mobile yet) needs the privacy consent, as the website sign-up does.
  if ((!u.name || !u.phone) && (await needsConsent(env, u))) {
    if (b.c_pics !== true) fail('consent_required');
    await env.DB.prepare("insert into user_consents (user_id,kind,version,ui_lang,at) values (?,'pics',?,?,?)")
      .bind(u.id, str(b.pics_version, 1, 40), ['en', 'zh', 'cn'].includes(b.lang) ? b.lang : null, nowIso())
      .run();
  }
  await env.DB.prepare('update users set name = ?, phone = ? where id = ?').bind(name, phone, u.id).run();
  return ok({ user: userView({ ...u, name, phone }) });
}

// ---------- customer side ----------
// Posts a task: checks every field again. How it is paid is chosen here and never changes afterwards:
//  - digital (default): opens a Stripe Checkout page with manual capture (the card is only held). The task waits in
//    'awaiting_payment' until markAuthorized().
//  - cash: no card; the task is open at once and the customer pays the helper in cash after the job.
// helpers (1 to 5): the job is posted once per helper (tasks share a group_id, one card hold pays for all of them).
// At most 5 unfinished jobs per customer (a job for several helpers counts once).
async function createTask({ request, env }) {
  const u = await authUser(request, env),
    b = await readJson(request);
  if (!u.name || !u.phone) fail('profile_required');
  const category = SKILLS.includes(b.category) ? b.category : fail('invalid'),
    title = str(b.title, 3, 80) || fail('invalid'),
    district = DISTRICTS.includes(b.district) ? b.district : fail('invalid'),
    address = str(b.address, 3, 200) || fail('invalid');
  const description = b.description ? str(b.description, 0, 500) : '';
  if (description === null) fail('invalid');
  const hours = Number(b.hours),
    price = Number(b.price_hkd); // per helper
  if (!Number.isInteger(hours) || hours < 1 || hours > 12) fail('invalid');
  if (!Number.isInteger(price) || price < MIN_PRICE || price > MAX_PRICE) fail('invalid_price');
  const payMode =
    b.pay_mode === undefined ? 'digital' : ['digital', 'cash'].includes(b.pay_mode) ? b.pay_mode : fail('invalid');
  const helpers = b.helpers === undefined ? 1 : Number(b.helpers);
  if (!Number.isInteger(helpers) || helpers < 1 || helpers > MAX_HELPERS) fail('invalid');
  let repostOf = null;
  if (b.repost_of !== undefined && b.repost_of !== null && b.repost_of !== '') {
    const old =
      /^T-[0-9A-F]{8}$/.test(b.repost_of) &&
      (await env.DB.prepare('select customer_id from tasks where id = ?').bind(b.repost_of).first());
    if (!old || old.customer_id !== u.id) fail('invalid');
    repostOf = b.repost_of;
  }
  const start = new Date(b.starts_at);
  if (isNaN(start)) fail('invalid');
  if (start.getTime() < Date.now() + 30 * 60e3 || start.getTime() > Date.now() + MAX_DAYS_AHEAD * 864e5)
    fail('invalid_time');
  const live = await env.DB.prepare(
    "select count(*) n from tasks t left join task_meta m on m.task_id = t.id where t.customer_id = ? and t.status in ('awaiting_payment','open','accepted','in_progress','awaiting_confirm') and (m.seq is null or m.seq = 1)"
  )
    .bind(u.id)
    .first();
  if (live.n >= 5) fail('too_many_tasks', 429);

  const ids = Array.from({ length: helpers }, () => 'T-' + randomHex(4).toUpperCase()),
    group = helpers > 1 ? 'G-' + randomHex(4) : null,
    cents = price * 100,
    cash = payMode === 'cash';
  let session = null;
  if (!cash)
    session = await stripe(
      env,
      'POST',
      '/v1/checkout/sessions',
      {
        mode: 'payment',
        client_reference_id: ids[0],
        success_url: `${siteUrl(env)}/pay-done.html?task=${ids[0]}`,
        cancel_url: `${siteUrl(env)}/pay-done.html?task=${ids[0]}&cancelled=1`,
        line_items: {
          0: {
            quantity: 1,
            price_data: {
              currency: 'hkd',
              unit_amount: cents * helpers,
              product_data: { name: helpers > 1 ? `${title} (${helpers} helpers)` : title }
            }
          }
        },
        payment_intent_data: { capture_method: 'manual', metadata: { task_id: ids[0] } },
        metadata: { task_id: ids[0] }
      },
      `session-${ids[0]}`
    );
  for (let i = 0; i < ids.length; i++) {
    await env.DB.prepare(
      'insert into tasks (id,customer_id,category,title,description,district,address,starts_at,hours,price_cents,status,stripe_session) values (?,?,?,?,?,?,?,?,?,?,?,?)'
    )
      .bind(
        ids[i],
        u.id,
        category,
        title,
        description,
        district,
        address,
        start.toISOString(),
        hours,
        cents,
        cash ? 'open' : 'awaiting_payment',
        session ? session.id : null
      )
      .run();
    await env.DB.prepare(
      'insert into task_meta (task_id,pay_mode,group_id,seq,group_size,repost_of) values (?,?,?,?,?,?)'
    )
      .bind(ids[i], payMode, group, i + 1, helpers, repostOf)
      .run();
  }
  if (cash)
    await notifyNewJob(
      env,
      await env.DB.prepare('select * from tasks where id = ?').bind(ids[0]).first(),
      cashPct(env)
    );
  const views = [];
  for (const id of ids) views.push(await taskView(env, await loadTask(env, id), u));
  return ok({ task: views[0], tasks: views, pay_url: session ? session.url : null });
}
// The customer came back from the payment page: ask Stripe, and give the payment link again while still unpaid.
async function payLink({ request, env, id }) {
  const u = await authUser(request, env),
    t = await loadTask(env, id);
  if (t.customer_id !== u.id) fail('forbidden', 403);
  const fresh = await syncPayment(env, t);
  let pay_url = null;
  if (fresh.status === 'awaiting_payment') {
    const s = await stripe(env, 'GET', '/v1/checkout/sessions/' + fresh.stripe_session);
    if (s.status === 'open') pay_url = s.url;
    else fail('payment_expired', 410);
  }
  return ok({ task: await taskView(env, fresh, u), pay_url });
}
// The customer's own tasks, newest first. Runs the housekeeping first (see sweep).
async function myTasks({ request, env }) {
  const u = await authUser(request, env);
  await sweep(env);
  const rows =
    (
      await env.DB.prepare('select * from tasks where customer_id = ? order by created_at desc limit 100')
        .bind(u.id)
        .all()
    ).results || [];
  return ok({ tasks: await Promise.all(rows.map(t => taskView(env, t, u))) });
}
// One task: its customer and worker may always read it; other active workers only while it is open (the feed).
async function getTask({ request, env, id }) {
  const u = await authUser(request, env),
    t = await loadTask(env, id);
  if (t.customer_id !== u.id && t.worker_user_id !== u.id) {
    if (t.status !== 'open') fail('forbidden', 403);
    await activeWorker(env, u);
  }
  return ok({ task: await taskView(env, t, u) });
}
// The customer cancels before the job starts: the payment page closes or the hold is released.
// The assigned worker may cancel too (see workerCancel).
async function cancelTask({ request, env, id }) {
  const u = await authUser(request, env),
    t = await loadTask(env, id);
  if (t.worker_user_id === u.id) return workerCancel(env, t, u);
  if (t.customer_id !== u.id) fail('forbidden', 403);
  if (!['awaiting_payment', 'open', 'accepted'].includes(t.status)) fail('bad_state', 409);
  await closeCheckout(env, t);
  // one payment page pays for the whole group, so an unpaid group is cancelled as a whole
  const targets = t.status === 'awaiting_payment' ? await groupTasks(env, t) : [t];
  let r = { meta: { changes: 0 } };
  for (const x of targets) {
    await releasePayment(env, x);
    const y = await env.DB.prepare(
      "update tasks set status = 'cancelled', cancelled_at = ? where id = ? and status in ('awaiting_payment','open','accepted')"
    )
      .bind(nowIso(), x.id)
      .run();
    if (x.id === t.id) r = y;
  }
  await settleGroup(env, t.id);
  if (r.meta.changes && t.status === 'accepted')
    await notify(env, [t.worker_user_id], 'worker', 'customer_cancelled', t);
  return ok({ task: await taskView(env, await loadTask(env, id), u) });
}
// The worker gives an accepted job back, at least WORKER_CANCEL_MS before its start (later: too_late). The task is
// open again for other matching workers, the customer's card stays held, and this worker cannot take it again
// (task_dropouts). Open problem reports are closed: they were about this worker's job.
async function workerCancel(env, t, u) {
  if (t.status !== 'accepted') fail('bad_state', 409);
  const r = await env.DB.prepare(
    "update tasks set status = 'open', worker_user_id = null, accepted_at = null where id = ? and status = 'accepted' and worker_user_id = ? and starts_at >= ?"
  )
    .bind(t.id, u.id, new Date(Date.now() + WORKER_CANCEL_MS).toISOString())
    .run();
  if (!r.meta.changes) fail('too_late', 409);
  await env.DB.prepare('insert into task_dropouts (task_id,worker_user_id,at) values (?,?,?)')
    .bind(t.id, u.id, nowIso())
    .run();
  if ((await openReports(env, t, await extraOf(env, t.id))).length) await closeReports(env, t.id, 'worker_cancelled');
  await notify(env, [t.customer_id], 'customer', 'helper_cancelled', t);
  await notifyNewJob(env, t, feePct(env)); // other matching workers (not this one: task_dropouts)
  return ok({ task: await taskView(env, await loadTask(env, t.id), u) });
}
// The customer confirms the job is done (see confirmTask).
async function confirm({ request, env, id }) {
  const u = await authUser(request, env),
    t = await loadTask(env, id);
  if (t.customer_id !== u.id) fail('forbidden', 403);
  await confirmTask(env, t);
  return ok({ task: await taskView(env, await loadTask(env, id), u) });
}
// The customer or the assigned worker reports a problem (helper did not come, customer not home, job not done...):
// automatic confirmation stops, nothing is charged, and the owner decides in /admin.html (POST /api/admin/tasks:
// confirm = charge and pay the worker, release = give the hold back, dismiss = carry on as normal).
// Possible from acceptance until the job is decided; at most MAX_REPORTS per person per task. task_reports keeps
// every report; task_extra.issue holds the latest text and issue_at pauses the automatic confirmation.
async function report({ request, env, id }) {
  const u = await authUser(request, env),
    t = await loadTask(env, id),
    role = party(t, u);
  if (!JOB_STATES.includes(t.status)) fail('bad_state', 409);
  const reason = str((await readJson(request)).reason, 3, 500) || fail('invalid');
  const n = await env.DB.prepare('select count(*) n from task_reports where task_id = ? and user_id = ?')
    .bind(t.id, u.id)
    .first();
  if (n.n >= MAX_REPORTS) fail('rate', 429);
  await env.DB.prepare('insert into task_reports (task_id,user_id,role,reason,at) values (?,?,?,?,?)')
    .bind(t.id, u.id, role, reason, nowIso())
    .run();
  if (role === 'customer') await notify(env, [t.worker_user_id], 'worker', 'reported_by_customer', t);
  else await notify(env, [t.customer_id], 'customer', 'reported_by_worker', t);
  await env.DB.prepare(
    'insert into task_extra (task_id,issue,issue_at) values (?,?,?) on conflict (task_id) do update set issue = excluded.issue, issue_at = excluded.issue_at, resolved_at = null, resolution = null'
  )
    .bind(t.id, reason, nowIso())
    .run();
  return ok({ task: await taskView(env, t, u) });
}
// After completion each side may rate the other once, 1 to 5 stars with an optional comment.
async function rate({ request, env, id }) {
  const u = await authUser(request, env),
    t = await loadTask(env, id),
    role = party(t, u),
    b = await readJson(request);
  if (t.status !== 'completed') fail('bad_state', 409);
  const stars = Number(b.stars);
  if (!Number.isInteger(stars) || stars < 1 || stars > 5) fail('invalid');
  const comment = b.comment ? str(b.comment, 0, 200) : '';
  if (comment === null) fail('invalid');
  const to = role === 'customer' ? t.worker_user_id : t.customer_id;
  const r = await env.DB.prepare(
    'insert or ignore into ratings (task_id,from_user,to_user,stars,comment) values (?,?,?,?,?)'
  )
    .bind(t.id, u.id, to, stars, comment)
    .run();
  if (!r.meta.changes) fail('already_rated', 409);
  return ok();
}

/* ----- worker side ----- */
// THE MATCHING. An active worker sees open (paid) tasks that start in the future, are not their own, and fit them:
// the task's category is one of their skills (or the task is 'other'), and its district is one of their areas (or
// they ticked 'anywhere'). Availability days/times are not used yet. Never gender.
async function feed({ request, env }) {
  const u = await authUser(request, env),
    w = await activeWorker(env, u);
  await sweep(env);
  const skills = parseJson(w.skills, []),
    areas = parseJson(w.areas, []);
  const rows =
    (
      await env.DB.prepare(
        "select * from tasks where status = 'open' and customer_id <> ? and starts_at > ? and id not in (select task_id from task_dropouts where worker_user_id = ?) and id not in (select m.task_id from task_meta m where m.group_id is not null and m.group_id in (select m2.group_id from task_meta m2 join tasks t2 on t2.id = m2.task_id where t2.worker_user_id = ?)) order by starts_at limit 100"
      )
        .bind(u.id, nowIso(), u.id, u.id)
        .all()
    ).results || [];
  const fit = rows.filter(
    t => (t.category === 'other' || skills.includes(t.category)) && (w.anywhere || areas.includes(t.district))
  );
  return ok({ tasks: await Promise.all(fit.slice(0, 50).map(t => taskView(env, t, u))) });
}
// Tasks this worker accepted, newest start first.
async function myJobs({ request, env }) {
  const u = await authUser(request, env);
  await activeWorker(env, u);
  await sweep(env);
  const rows =
    (
      await env.DB.prepare('select * from tasks where worker_user_id = ? order by starts_at desc limit 100')
        .bind(u.id)
        .all()
    ).results || [];
  return ok({ tasks: await Promise.all(rows.map(t => taskView(env, t, u))) });
}
// What RabbitOTG owes this worker and has paid (payouts table), jobs done, and their rating.
async function earnings({ request, env }) {
  const u = await authUser(request, env);
  await activeWorker(env, u);
  const s = await env.DB.prepare(
    "select coalesce(sum(case when status='owed' then amount_cents end),0) owed, coalesce(sum(case when status='paid' then amount_cents end),0) paid, count(*) n from payouts where worker_user_id = ?"
  )
    .bind(u.id)
    .first();
  return ok({ owed_cents: s.owed, paid_cents: s.paid, jobs: s.n, rating: await ratingOf(env, u.id) });
}
/* Where the owner sends the worker's earnings by hand: bank transfer. The account number is encrypted (HKID_KEY).
   Any registered or applying worker may set it, approved or not. An empty bank removes it. */
async function setBank({ request, env }) {
  const u = await authUser(request, env),
    w = await workerRow(env, u);
  if (!w) fail('not_a_worker', 403);
  const b = await readJson(request);
  if (!String(b.bank || '').trim() && !String(b.account || '').trim()) {
    await env.DB.prepare('delete from worker_bank where user_id = ?').bind(u.id).run();
    return ok({ bank: null });
  }
  const d = normBank(b) || fail('invalid_bank');
  if (!env.HKID_KEY) fail('server', 500);
  await env.DB.prepare(
    'insert or replace into worker_bank (user_id,bank,holder,account_enc,account_last,updated_at) values (?,?,?,?,?,?)'
  )
    .bind(u.id, d.bank, d.holder, await encrypt(d.account, env.HKID_KEY), d.account.slice(-4), nowIso())
    .run();
  return ok({ bank: await bankOf(env, u.id) });
}
/* The owner's Google Form for worker applications (secret WORKER_FORM_URL). The ID documents (HKID, or visa, NOL and
   passport for non-local applicants, and a selfie) are collected there and never stored in our database.
   WORKER_FORM_EMAIL_ENTRY (like entry.123456789) fills the applicant's email in for them. */
async function workerForm({ request, env }) {
  const u = await authUser(request, env);
  if (!env.WORKER_FORM_URL) return ok({ url: null });
  let url = env.WORKER_FORM_URL;
  if (/^entry\.\d+$/.test(env.WORKER_FORM_EMAIL_ENTRY || ''))
    url += (url.includes('?') ? '&' : '?') + env.WORKER_FORM_EMAIL_ENTRY + '=' + encodeURIComponent(u.email);
  return ok({ url });
}
/* Applying to be a worker: name, mobile, skills and areas (for matching) are saved here; the documents go to the
   Google Form (workerForm). form_sent: true says the applicant sent that form. Calling it again updates skills and areas.
   The owner then checks the form answers and approves in /admin.html (Applicants), after which the Partner app opens jobs. */
async function workerApply({ request, env }) {
  const u = await authUser(request, env),
    b = await readJson(request);
  if (await env.DB.prepare('select 1 from workers where email = ?').bind(u.email).first())
    fail('already_registered', 409);
  const name = str(b.name, 2, 60) || fail('invalid_name'),
    phone = normPhone(b.phone) || fail('invalid_phone');
  const skills = Array.isArray(b.skills) ? [...new Set(b.skills.map(String))].sort() : [];
  if (!skills.length || !skills.every(x => SKILLS.includes(x))) fail('invalid');
  const anywhere = b.anywhere === true,
    areas = Array.isArray(b.areas) ? [...new Set(b.areas.map(String))].sort() : [];
  if (!areas.every(x => DISTRICTS.includes(x)) || (!anywhere && !areas.length)) fail('invalid');
  if (await needsConsent(env, u)) {
    if (b.c_pics !== true) fail('consent_required');
    await env.DB.prepare("insert into user_consents (user_id,kind,version,ui_lang,at) values (?,'pics',?,?,?)")
      .bind(u.id, str(b.pics_version, 1, 40), ['en', 'zh', 'cn'].includes(b.lang) ? b.lang : null, nowIso())
      .run();
  }
  await env.DB.prepare('update users set name = ?, phone = ? where id = ?').bind(name, phone, u.id).run();
  const old = await env.DB.prepare('select * from worker_apps where user_id = ?').bind(u.id).first();
  const formAt = b.form_sent === true ? nowIso() : old ? old.form_at : null;
  if (old) {
    await env.DB.prepare(
      'update worker_apps set name = ?, skills = ?, areas = ?, anywhere = ?, non_local = ?, form_at = ? where user_id = ?'
    )
      .bind(
        name,
        JSON.stringify(skills),
        JSON.stringify(areas),
        anywhere ? 1 : 0,
        b.non_local === true ? 1 : 0,
        formAt,
        u.id
      )
      .run();
  } else {
    await env.DB.prepare(
      'insert into worker_apps (user_id,ref,name,skills,areas,anywhere,non_local,form_at) values (?,?,?,?,?,?,?,?)'
    )
      .bind(
        u.id,
        'A-' + randomHex(4).toUpperCase(),
        name,
        JSON.stringify(skills),
        JSON.stringify(areas),
        anywhere ? 1 : 0,
        b.non_local === true ? 1 : 0,
        formAt
      )
      .run();
  }
  return getMe({ request, env });
}
/* The GoGoVan model for cash jobs: RabbitOTG's share is taken from the worker's unwithdrawn earnings, so a worker needs
   that much in 'owed' payouts to take a cash job. CASH_FEE_PCT is 0 for now, so nothing is required or charged. */
async function cashGate(env, u, t) {
  const pct = cashPct(env);
  if (pct <= 0) return;
  const need = Math.ceil((t.price_cents * pct) / 100);
  const o = await env.DB.prepare(
    "select coalesce(sum(amount_cents),0) n from payouts where worker_user_id = ? and status = 'owed'"
  )
    .bind(u.id)
    .first();
  if (o.n < need) fail('need_balance', 402);
}
// First come, first served: the update only succeeds while the task is still open and paid.
async function accept({ request, env, id }) {
  const u = await authUser(request, env);
  await activeWorker(env, u);
  if (!u.name || !u.phone) fail('profile_required'); // a name and a mobile number are needed to take jobs
  const t = await loadTask(env, id);
  if (t.customer_id === u.id) fail('forbidden', 403);
  const meta = await metaOf(env, t.id);
  // one helper per task of a group: a worker cannot take two of the helper places of the same job
  if (
    meta.group_id &&
    (await env.DB.prepare(
      'select 1 from tasks t join task_meta m on m.task_id = t.id where m.group_id = ? and t.worker_user_id = ?'
    )
      .bind(meta.group_id, u.id)
      .first())
  )
    fail('already_in_group', 409);
  if (meta.pay_mode === 'cash') await cashGate(env, u, t);
  if (
    await env.DB.prepare('select 1 from task_dropouts where task_id = ? and worker_user_id = ?')
      .bind(t.id, u.id)
      .first()
  )
    fail('dropped', 409); // this worker cancelled it before
  const r = await env.DB.prepare(
    "update tasks set status = 'accepted', worker_user_id = ?, accepted_at = ? where id = ? and status = 'open' and (pay_status = 'authorized' or id in (select task_id from task_meta where pay_mode = 'cash'))"
  )
    .bind(u.id, nowIso(), id)
    .run();
  if (!r.meta.changes) fail('taken', 409); // someone else was first, or the customer cancelled
  await notify(env, [t.customer_id], 'customer', 'accepted', t, { name: u.name || 'Your helper' });
  return ok({ task: await taskView(env, await loadTask(env, id), u) });
}
/* ----- public (no sign-in): the apps can be browsed before logging in ----- */
// Settings the apps need before sign-in.
async function config({ env }) {
  return ok({
    worker_form: !!env.WORKER_FORM_URL,
    cash_fee_pct: cashPct(env),
    max_helpers: MAX_HELPERS,
    min_price_hkd: MIN_PRICE,
    max_price_hkd: MAX_PRICE
  });
}
// "Popular" job ideas for the customer home screen. There is no usage data yet: a fresh random pick of the pool on
// every call, so the list changes a little each time the app is opened. Once there is data, rank by real posts here.
async function popular({ request }) {
  const q = new URL(request.url).searchParams.get('lang'),
    lang = ['en', 'zh', 'cn'].includes(q) ? q : 'en';
  const pool = [...TEMPLATES];
  const rnd = crypto.getRandomValues(new Uint32Array(pool.length));
  const picked = pool
    .map((t, i) => [rnd[i], t])
    .sort((a, b) => a[0] - b[0])
    .slice(0, 6)
    .map(([, t]) => ({
      key: t.key,
      category: t.category,
      hours: t.hours,
      price_hkd: t.price_hkd,
      title: t.title[lang],
      details: t.details[lang]
    }));
  return ok({ templates: picked });
}

/* ----- optional photos ----- */
// A small picture (the apps shrink it first) as base64 JPEG or PNG: the user's profile picture ('avatar', replaces the
// old one) or up to 3 pictures of a task ('task', by its customer).
async function uploadPhoto({ request, env }) {
  const u = await authUser(request, env),
    b = await readJson(request, 400000);
  const kind = b.kind === 'avatar' ? 'avatar' : b.kind === 'task' ? 'task' : fail('invalid');
  const data = typeof b.data === 'string' ? b.data.replace(/\s/g, '') : '';
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(data) || data.length < 100 || data.length > 300000) fail('invalid_photo');
  const mime = data.startsWith('/9j/') ? 'image/jpeg' : data.startsWith('iVBOR') ? 'image/png' : fail('invalid_photo');
  let taskId = null;
  if (kind === 'task') {
    const t = await loadTask(env, str(b.task_id, 1, 20) || fail('invalid'));
    if (t.customer_id !== u.id) fail('forbidden', 403);
    if (!LIVE.includes(t.status)) fail('bad_state', 409);
    const n = await env.DB.prepare('select count(*) n from photos where task_id = ?').bind(t.id).first();
    if (n.n >= MAX_TASK_PHOTOS) fail('too_many_photos', 409);
    taskId = t.id;
  } else await env.DB.prepare("delete from photos where owner_id = ? and kind = 'avatar'").bind(u.id).run();
  const id = 'P-' + randomHex(8);
  await env.DB.prepare('insert into photos (id,owner_id,kind,task_id,mime,data,created_at) values (?,?,?,?,?,?,?)')
    .bind(id, u.id, kind, taskId, mime, data, nowIso())
    .run();
  return ok({ photo_id: id });
}
// The picture itself (an image, not JSON). Profile pictures need a sign-in; a task's pictures show to its customer,
// its worker, and approved workers while the task is open.
async function getPhoto({ request, env, pid }) {
  const u = await authUser(request, env);
  const p = await env.DB.prepare('select * from photos where id = ?').bind(pid).first();
  if (!p) fail('not_found', 404);
  if (p.kind === 'task') {
    const t = await env.DB.prepare('select * from tasks where id = ?').bind(p.task_id).first();
    let allowed = !!t && (t.customer_id === u.id || t.worker_user_id === u.id);
    if (!allowed && t && t.status === 'open') allowed = !!(await activeWorker(env, u).catch(() => null));
    if (!allowed) fail('forbidden', 403);
  }
  const bytes = Uint8Array.from(atob(p.data), c => c.charCodeAt(0));
  return new Response(bytes, {
    headers: { 'content-type': p.mime, 'cache-control': 'private, max-age=86400', 'x-content-type-options': 'nosniff' }
  });
}
async function deletePhoto({ request, env, pid }) {
  const u = await authUser(request, env);
  const r = await env.DB.prepare('delete from photos where id = ? and owner_id = ?').bind(pid, u.id).run();
  if (!r.meta.changes) fail('not_found', 404);
  return ok();
}

/* ----- chat ----- */
// Chat on one task between its customer and worker. ?after=<id> returns only newer messages (the apps poll).
// The worker sees only messages since they accepted: if an earlier helper cancelled, that chat stays private.
async function listMessages({ request, env, id }) {
  const u = await authUser(request, env),
    t = await loadTask(env, id),
    since = party(t, u) === 'worker' ? t.accepted_at || '' : '';
  const after = Math.max(0, Number(new URL(request.url).searchParams.get('after')) || 0);
  const rows =
    (
      await env.DB.prepare(
        'select id,sender_id,body,created_at from messages where task_id = ? and id > ? and created_at >= ? order by id limit 200'
      )
        .bind(id, after, since)
        .all()
    ).results || [];
  return ok({ messages: rows.map(m => ({ id: m.id, mine: m.sender_id === u.id, body: m.body, at: m.created_at })) });
}
// Sends a chat message once a worker has accepted; at most 20 per minute per sender.
async function postMessage({ request, env, id }) {
  const u = await authUser(request, env),
    t = await loadTask(env, id);
  party(t, u);
  if (!['accepted', 'in_progress', 'awaiting_confirm', 'completed'].includes(t.status)) fail('bad_state', 409);
  const body = str((await readJson(request)).body, 1, 500) || fail('invalid');
  const recent = await env.DB.prepare('select count(*) n from messages where sender_id = ? and created_at > ?')
    .bind(u.id, new Date(Date.now() - 60e3).toISOString())
    .first();
  if (recent.n >= 20) fail('rate', 429);
  // the time is set here (not by the database) so it compares exactly with accepted_at in listMessages
  await env.DB.prepare('insert into messages (task_id,sender_id,body,created_at) values (?,?,?,?)')
    .bind(id, u.id, body, nowIso())
    .run();
  // tell the other side (the text itself is never in the notification; one waiting notification per chat at most)
  const toWorker = u.id === t.customer_id,
    name = toWorker ? (u.name || '').split(' ')[0] || 'The customer' : u.name || 'Your helper';
  await notify(
    env,
    [toWorker ? t.worker_user_id : t.customer_id],
    toWorker ? 'worker' : 'customer',
    'message',
    t,
    { name },
    {
      unsent: true
    }
  );
  return ok();
}

/* ----- notifications (lib/app/push.js) ----- */
// The app sends its Firebase device token after sign-in and when it changes or the language changes.
async function pushRegister({ request, env }) {
  const u = await authUser(request, env),
    b = await readJson(request);
  const token = str(b.token, 20, 4096) || fail('invalid');
  if (!['customer', 'worker'].includes(b.app)) fail('invalid');
  await registerToken(env, u.id, token, b.app, ['en', 'zh', 'cn'].includes(b.lang) ? b.lang : 'en');
  return ok();
}
// Signing out: this phone stops getting this account's notifications.
async function pushUnregister({ request, env }) {
  const u = await authUser(request, env),
    token = str((await readJson(request)).token, 20, 4096) || fail('invalid');
  await unregisterToken(env, u.id, token);
  return ok();
}

/* ----- AI task assistant (lib/app/assistant.js) ----- */
async function askAssistant({ request, env }) {
  const u = await authUser(request, env);
  return ok(await assistant({ request, env, user: u }));
}

/* ----- Stripe tells us a customer's card was authorised ----- */
// Only answered when the Stripe-Signature header checks out against STRIPE_WEBHOOK_SECRET.
async function webhook({ request, env }) {
  const raw = await request.text();
  if (!(await verifyWebhook(raw, request.headers.get('stripe-signature'), env.STRIPE_WEBHOOK_SECRET)))
    fail('bad_signature', 400);
  let ev;
  try {
    ev = JSON.parse(raw);
  } catch (e) {
    fail('invalid');
  }
  const o = (ev.data && ev.data.object) || {};
  if (ev.type === 'checkout.session.completed' && o.metadata && o.metadata.task_id) {
    const t = await env.DB.prepare('select * from tasks where id = ?').bind(o.metadata.task_id).first();
    if (t) await syncPayment(env, t);
  } else if (ev.type === 'payment_intent.amount_capturable_updated' && o.metadata && o.metadata.task_id) {
    await markAuthorized(env, o.metadata.task_id, o.id);
  }
  return ok();
}

/* ---------- routes ---------- */
// The router. seg is the path after /api/v1/ split on '/'. Every handler throws ApiError (via fail()) for an
// expected problem; anything else is logged and answered as 'server' (500).
/* The API entry (functions/api/v1/[[route]].js). waitUntil lets work continue after the answer is sent: if this
   request queued notifications, a few are sent right away in the background (the timer sends the rest). */
export async function handle(request, env, seg, waitUntil) {
  const res = await route(request, env, seg);
  if (takeQueued()) {
    const job = deliver(env, 8);
    if (waitUntil) waitUntil(job);
    else await job;
  }
  return res;
}
async function route(request, env, seg) {
  try {
    if (!env.DB) fail('server', 500);
    const m = request.method,
      a = seg[0],
      c = { request, env };
    const id = seg[1] && /^T-/.test(seg[1]) ? seg[1] : null;
    if (m === 'POST' && seg.join('/') === 'auth/request-otp') return await requestOtp(c);
    if (m === 'POST' && seg.join('/') === 'auth/verify') return await verifyOtp(c);
    if (m === 'POST' && seg.join('/') === 'auth/logout') return await logout(c);
    if (a === 'me' && seg.length === 1)
      return m === 'GET' ? await getMe(c) : m === 'PATCH' ? await patchMe(c) : fail('method', 405);
    if (m === 'POST' && seg.join('/') === 'stripe/webhook') return await webhook(c);
    if (m === 'POST' && seg.join('/') === 'assistant') return await askAssistant(c);
    if (m === 'POST' && seg.join('/') === 'push/register') return await pushRegister(c);
    if (m === 'POST' && seg.join('/') === 'push/unregister') return await pushUnregister(c);
    if (m === 'GET' && seg.join('/') === 'config') return await config(c);
    if (m === 'GET' && seg.join('/') === 'templates') return await popular(c);
    if (a === 'photos') {
      if (m === 'POST' && seg.length === 1) return await uploadPhoto(c);
      const pid = /^P-[0-9a-f]{16}$/.test(seg[1] || '') ? seg[1] : fail('not_found', 404);
      if (m === 'GET' && seg.length === 2) return await getPhoto({ ...c, pid });
      if (m === 'DELETE' && seg.length === 2) return await deletePhoto({ ...c, pid });
    }
    if (a === 'worker') {
      if (m === 'GET' && seg[1] === 'form') return await workerForm(c);
      if (m === 'POST' && seg[1] === 'apply') return await workerApply(c);
      if (m === 'GET' && seg[1] === 'feed') return await feed(c);
      if (m === 'GET' && seg[1] === 'jobs') return await myJobs(c);
      if (m === 'GET' && seg[1] === 'earnings') return await earnings(c);
      if (m === 'PATCH' && seg[1] === 'bank' && seg.length === 2) return await setBank(c);
    }
    if (a === 'tasks') {
      if (seg.length === 1)
        return m === 'POST' ? await createTask(c) : m === 'GET' ? await myTasks(c) : fail('method', 405);
      if (id && seg.length === 2 && m === 'GET') return await getTask({ ...c, id });
      if (id && seg.length === 3) {
        const k = seg[2];
        if (m === 'GET' && k === 'messages') return await listMessages({ ...c, id });
        if (m === 'POST') {
          if (k === 'messages') return await postMessage({ ...c, id });
          if (k === 'pay') return await payLink({ ...c, id });
          if (k === 'cancel') return await cancelTask({ ...c, id });
          if (k === 'confirm') return await confirm({ ...c, id });
          if (k === 'rate') return await rate({ ...c, id });
          if (k === 'report') return await report({ ...c, id });
          if (k === 'accept') return await accept({ ...c, id });
        }
      }
    }
    return fail('not_found', 404);
  } catch (e) {
    if (e instanceof ApiError) return json({ ok: false, error: e.code }, e.status);
    console.error('app api', (e && e.stack) || e);
    return json({ ok: false, error: 'server' }, 500);
  }
}
