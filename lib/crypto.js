// HKID protection. Keys come from Cloudflare secrets (never from the code or the browser).
const enc = new TextEncoder(),
  dec = new TextDecoder();
const b64 = buf => {
  let s = '';
  new Uint8Array(buf).forEach(b => (s += String.fromCharCode(b)));
  return btoa(s);
};
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const hex = buf => [...new Uint8Array(buf)].map(x => x.toString(16).padStart(2, '0')).join('');

/* AES-256-GCM. Stored as "v1.<iv>.<ciphertext>". HKID_KEY is 32 random bytes, base64. */
export async function encrypt(text, keyB64) {
  const key = await crypto.subtle.importKey('raw', unb64(keyB64), 'AES-GCM', false, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(text));
  return 'v1.' + b64(iv) + '.' + b64(ct);
}
// Reverses encrypt(); throws when the key is wrong or the text was changed (GCM checks it).
export async function decrypt(blob, keyB64) {
  const [v, iv, ct] = String(blob).split('.');
  if (v !== 'v1') throw new Error('format');
  const key = await crypto.subtle.importKey('raw', unb64(keyB64), 'AES-GCM', false, ['decrypt']);
  return dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) }, key, unb64(ct)));
}
/* Keyed hash of the HKID: lets the database refuse a second registration with the same number without storing it in the clear. */
export async function hmacHex(text, pepperB64) {
  const key = await crypto.subtle.importKey('raw', unb64(pepperB64), { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign'
  ]);
  return hex(await crypto.subtle.sign('HMAC', key, enc.encode(text)));
}
// n random bytes as hex (reference numbers, ids, session tokens).
export const randomHex = n => hex(crypto.getRandomValues(new Uint8Array(n)));
/* Compare two strings without leaking where they differ. */
export async function safeEqual(a, b) {
  const [x, y] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(String(a))),
    crypto.subtle.digest('SHA-256', enc.encode(String(b)))
  ]);
  const p = new Uint8Array(x),
    q = new Uint8Array(y);
  let d = 0;
  for (let i = 0; i < p.length; i++) d |= p[i] ^ q[i];
  return d === 0;
}
