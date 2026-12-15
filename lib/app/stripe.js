// Minimal Stripe client over fetch (no SDK). STRIPE_API_BASE lets the tests point at a local stand-in.
import { ApiError } from './core.js';
const enc = new TextEncoder();

// Stripe takes form fields, not JSON: {a:{b:1}} becomes a[b]=1.
function flat(o, prefix, out) {
  for (const [k, v] of Object.entries(o)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (typeof v === 'object') flat(v, key, out);
    else out.push([key, String(v)]);
  }
  return out;
}
// One Stripe API call with the secret key. idem is an idempotency key, so a retried call (e.g. capture) runs once.
// Throws payments_unavailable (no key set) or payment_failed (Stripe said no; the reason is logged).
export async function stripe(env, method, path, data, idem) {
  if (!env.STRIPE_SECRET_KEY) throw new ApiError('payments_unavailable', 503);
  const headers = { authorization: 'Bearer ' + env.STRIPE_SECRET_KEY };
  let body;
  if (method === 'POST') {
    headers['content-type'] = 'application/x-www-form-urlencoded';
    body = new URLSearchParams(flat(data || {}, '', [])).toString();
    if (idem) headers['idempotency-key'] = idem;
  }
  const res = await fetch((env.STRIPE_API_BASE || 'https://api.stripe.com') + path, { method, headers, body });
  let j = {};
  try {
    j = await res.json();
  } catch (e) {}
  if (!res.ok) {
    console.error('stripe', path, res.status, j && j.error && j.error.message);
    throw new ApiError('payment_failed', 502);
  }
  return j;
}
/* Checks the Stripe-Signature header (t=timestamp,v1=hmac) against the raw body. */
export async function verifyWebhook(raw, header, secret) {
  if (!secret || !header) return false;
  const parts = Object.fromEntries(
    header
      .split(',')
      .map(x => x.split('='))
      .filter(x => x.length === 2)
  );
  const t = Number(parts.t);
  if (!t || Math.abs(Date.now() / 1000 - t) > 300) return false;
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign'
  ]);
  const sig = [...new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(`${t}.${raw}`)))]
    .map(x => x.toString(16).padStart(2, '0'))
    .join('');
  const given = String(parts.v1 || '');
  if (given.length !== sig.length) return false;
  let d = 0;
  for (let i = 0; i < sig.length; i++) d |= sig.charCodeAt(i) ^ given.charCodeAt(i);
  return d === 0;
}
