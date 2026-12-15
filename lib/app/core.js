// Shared helpers for the app API: errors, phone numbers, request bodies, sign-in sessions.
import { randomHex } from '../crypto.js';
const enc = new TextEncoder();
export const sha256 = async s =>
  [...new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(s)))]
    .map(x => x.toString(16).padStart(2, '0'))
    .join('');
export class ApiError extends Error {
  constructor(code, status = 400) {
    super(code);
    this.code = code;
    this.status = status;
  }
}
// Stops a handler with an error code the apps understand (see errorText() in apps/rabbit_core/lib/src/widgets.dart).
export const fail = (code, status = 400) => {
  throw new ApiError(code, status);
};
// Times are stored as ISO strings in UTC (e.g. 2026-11-09T02:00:00.000Z) and compare correctly as text.
export const nowIso = () => new Date().toISOString();

/* Hong Kong mobile numbers only, stored as +852XXXXXXXX (the same form the website uses). */
export function normPhone(raw) {
  const d = String(raw || '').replace(/\D/g, '');
  const m = d.match(/^(?:852)?([5679]\d{7})$/);
  return m ? '+852' + m[1] : null;
}
// The request body as a JSON object (at most about 20 kB), or 'invalid'.
export async function readJson(request, max = 20000) {
  if ((Number(request.headers.get('content-length')) || 0) > max) fail('invalid');
  try {
    const b = await request.json();
    if (b && typeof b === 'object' && !Array.isArray(b)) return b;
  } catch (e) {}
  return fail('invalid');
}
// A trimmed string between min and max characters long, otherwise null.
export const str = (v, min, max) => {
  const s = typeof v === 'string' ? v.trim() : '';
  return s.length >= min && s.length <= max ? s : null;
};

// Sign-in sessions: a random token rb_<64 hex> given to the app once; only its SHA-256 is stored (sessions table).
const SESSION_DAYS = 30;
export async function createSession(env, userId) {
  const token = 'rb_' + randomHex(32);
  await env.DB.prepare('insert into sessions (token_hash,user_id,expires_at) values (?,?,?)')
    .bind(await sha256(token), userId, Date.now() + SESSION_DAYS * 864e5)
    .run();
  await env.DB.prepare('delete from sessions where expires_at < ?').bind(Date.now()).run();
  return token;
}
// The token from the Authorization: Bearer header.
export function bearer(request) {
  return (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
}
// The signed-in user for this request, or 401 (the apps then show the sign-in screen again).
export async function authUser(request, env) {
  const t = bearer(request);
  if (!/^rb_[0-9a-f]{64}$/.test(t)) return fail('unauthorized', 401);
  const r = await env.DB.prepare(
    'select u.* from sessions s join users u on u.id = s.user_id where s.token_hash = ? and s.expires_at > ?'
  )
    .bind(await sha256(t), Date.now())
    .first();
  return r || fail('unauthorized', 401);
}
/* The worker registration (made on the website) that belongs to this email address, if any. Both sides confirmed the address with a code. */
export async function workerRow(env, user) {
  const w = await env.DB.prepare('select * from workers where email = ?').bind(user.email).first();
  if (w) return w;
  // Someone who applied inside the Partner app (worker_apps) looks the same to the rest of the code.
  const a = await env.DB.prepare('select * from worker_apps where user_id = ?').bind(user.id).first();
  return a
    ? {
        ref: a.ref,
        status: a.status,
        name_en: a.name,
        skills: a.skills,
        areas: a.areas,
        anywhere: a.anywhere,
        phone: user.phone,
        email: user.email,
        from_app: true
      }
    : null;
}
// Only approved workers (status 'verified', set in /admin.html) may see and take jobs. 'active' was a separate step
// until 2026-11-25 and is still accepted, in case a row was not converted yet (db/schema.sql converts them).
export const APPROVED = ['verified', 'active'];
export async function activeWorker(env, user) {
  const w = await workerRow(env, user);
  if (!w) return fail('not_a_worker', 403);
  if (!APPROVED.includes(w.status)) return fail('worker_not_active', 403);
  return w;
}
/* Bank details for paying a worker by transfer: bank name, account holder and 6 to 20 digits. Returns null when wrong. */
export function normBank(b) {
  const bank = str(b.bank, 2, 60),
    holder = str(b.holder, 2, 60),
    account = String(b.account || '').replace(/[\s-]/g, '');
  return bank && holder && /^\d{6,20}$/.test(account) ? { bank, holder, account } : null;
}
// Cash jobs: RabbitOTG's share in percent (secret CASH_FEE_PCT, 0 to 50). 0 for now: nothing is charged or required.
export const cashPct = env => {
  const n = Number(env.CASH_FEE_PCT);
  return Number.isFinite(n) ? Math.min(50, Math.max(0, n)) : 0;
};
// RabbitOTG's share of each task price in percent (secret PLATFORM_FEE_PCT, 0 to 50; 0 when not set).
export const feePct = env => {
  const n = Number(env.PLATFORM_FEE_PCT);
  return Number.isFinite(n) ? Math.min(50, Math.max(0, n)) : 0;
};
