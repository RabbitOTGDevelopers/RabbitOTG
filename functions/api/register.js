// Adds one worker registration. Every rule is checked again here, whatever the browser sent.
import { validate } from '../../lib/validate.js';
import { encrypt, hmacHex, randomHex } from '../../lib/crypto.js';
import { json, clientIp } from '../../lib/http.js';
import { isConfirmed, forgetConfirmed } from '../../lib/otp.js';

// POST /api/register. Order: validate every field -> email confirmed? -> 10 per hour per IP -> encrypt the HKID
// -> insert with a random reference RB-XXXXXX (retried if taken) -> store FPS details -> answer {ok, ref, count}.
// A UNIQUE clash on HKID hash, phone or email answers 'duplicate'.
const INSERT = `insert into workers (ref,name_en,name_zh,hkid_hash,hkid_enc,hkid_masked,dob,phone,whatsapp,email,district,skills,experience,languages,bio,days,slots,hours_per_week,available_from,anywhere,areas,rate,em_name,em_phone,consent_marketing,pics_version,ui_lang,ip)
 values (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`;

export async function onRequestPost({ request, env }) {
  if (!env.DB || !env.HKID_KEY || !env.HKID_PEPPER) return json({ ok: false, error: 'server' });
  if ((Number(request.headers.get('content-length')) || 0) > 20000) return json({ ok: false, error: 'invalid' });
  let p;
  try {
    p = await request.json();
  } catch (e) {
    return json({ ok: false, error: 'invalid' });
  }
  const v = validate(p);
  if (v.error) return json({ ok: false, error: v.error });
  const d = v.data,
    ip = clientIp(request);
  if (!(await isConfirmed(env, d.email, 'join'))) return json({ ok: false, error: 'email_unconfirmed' }); // the code from /api/email/check comes first

  // 10 registrations per hour from one address
  if (ip) {
    const r = await env.DB.prepare('select count(*) n from workers where ip = ? and created_at > ?')
      .bind(ip, new Date(Date.now() - 3600e3).toISOString())
      .first();
    if (r && r.n >= 10) return json({ ok: false, error: 'rate' });
  }
  let hash = null,
    blob = null;
  try {
    if (d.hkid) {
      hash = await hmacHex(d.hkid, env.HKID_PEPPER);
      blob = await encrypt(d.hkid, env.HKID_KEY);
    }
  } catch (e) {
    return json({ ok: false, error: 'server' });
  }

  for (let i = 0; i < 5; i++) {
    const ref = 'RB-' + randomHex(3).toUpperCase();
    try {
      await env.DB.prepare(INSERT)
        .bind(
          ref,
          d.name_en,
          d.name_zh,
          hash,
          blob,
          d.hkid ? d.hkid.slice(0, 4) + '***(*)' : null,
          d.dob,
          d.phone,
          d.whatsapp ? 1 : 0,
          d.email,
          d.district,
          JSON.stringify(d.skills),
          d.experience,
          JSON.stringify(d.languages),
          d.bio,
          JSON.stringify(d.days),
          JSON.stringify(d.slots),
          d.hours_per_week,
          d.available_from,
          d.anywhere ? 1 : 0,
          JSON.stringify(d.areas),
          d.rate,
          d.em_name,
          d.em_phone,
          d.marketing ? 1 : 0,
          d.pics_version,
          d.ui_lang,
          ip
        )
        .run();
      await forgetConfirmed(env, d.email, 'join');
      if (d.fps)
        await env.DB.prepare('insert or replace into worker_payout (ref,fps,updated_at) values (?,?,?)')
          .bind(ref, d.fps, new Date().toISOString())
          .run();
      const c = await env.DB.prepare("select count(*) n from workers where status <> 'rejected'").first();
      return json({ ok: true, ref, count: c.n });
    } catch (e) {
      const m = String((e && e.message) || e);
      if (m.includes('workers.ref')) continue; // the reference was taken: try another
      if (m.includes('UNIQUE')) return json({ ok: false, error: 'duplicate' }); // same HKID, phone or email
      return json({ ok: false, error: 'server' });
    }
  }
  return json({ ok: false, error: 'server' });
}
// Any method other than POST.
export const onRequest = () => new Response('Method not allowed', { status: 405 });
