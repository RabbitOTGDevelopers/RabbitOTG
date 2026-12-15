// Run against `wrangler pages dev` (see README). Usage: node tests/api.test.mjs http://127.0.0.1:8788 <ADMIN_TOKEN>
import { startMockTurnstile } from './mock-turnstile.mjs';
const turnstile = startMockTurnstile(8794); // the CAPTCHA check (run-local.sh switches the CAPTCHA on)
const [base, ADMIN] = [process.argv[2] || 'http://127.0.0.1:8788', process.argv[3] || ''];
let pass = 0,
  fail = 0;
const t = (name, ok, detail = '') => {
  ok ? pass++ : fail++;
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : '  ' + detail));
};
/* Code requests need a CAPTCHA token (stand-in: tests/mock-turnstile.mjs, started below) and allow one per address
   per second in the tests. post() adds a passing token unless the body has captcha, and retries once on too_soon. */
let tok = 0;
const post = async (path, body, headers = {}) => {
  const code = path === '/api/email/send' || path === '/api/v1/auth/request-otp';
  if (code && body && !('captcha' in body)) body = { ...body, captcha: 'pass-w' + ++tok };
  let r = await post1(path, body, headers);
  if (code && r.json?.error === 'too_soon') {
    await new Promise(res => setTimeout(res, 1100));
    r = await post1(path, { ...body, captcha: 'pass-w' + ++tok }, headers);
  }
  return r;
};
const post1 = async (path, body, headers = {}) => {
  const r = await fetch(base + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body)
  });
  return { status: r.status, json: await r.json().catch(() => null) };
};
const get = async (path, headers = {}) => {
  const r = await fetch(base + path, { headers });
  return { status: r.status, json: await r.json().catch(() => null) };
};
const validId = (L, D) => {
  const l = [...L].map(c => c.charCodeAt(0) - 55),
    ls = l.length === 1 ? [36, l[0]] : l;
  let s = ls[0] * 9 + ls[1] * 8;
  [...D].forEach((d, i) => (s += +d * (7 - i)));
  const c = (11 - (s % 11)) % 11;
  return L + D + (c === 10 ? 'A' : c);
};
let n = 0;
const base0 = (o = {}) => ({
  name_en: 'WONG Mei Ling',
  name_zh: '黃美玲',
  hkid: 'G123456(A)',
  dob: '1994-07-12',
  phone: '+85261234567',
  whatsapp: true,
  email: 'Mei@Example.com',
  district: 'Sha Tin',
  skills: ['photo', 'cleaning'],
  experience: '1to3',
  languages: ['yue', 'cmn'],
  bio: 'hello',
  days: ['sat', 'sun'],
  slots: ['am'],
  hours_per_week: '20to30',
  available_from: '2w',
  anywhere: false,
  areas: ['Sha Tin', 'Tai Po'],
  rate: 90,
  em_name: 'Lee Siu Ming',
  em_phone: '+85291234567',
  c_work: true,
  c_true: true,
  c_pics: true,
  c_mkt: false,
  pics_version: 'v1',
  ui_lang: 'cn',
  elapsed_ms: 60000,
  website: '',
  ...o
});
const fresh = (o = {}) => {
  n++;
  return base0({
    hkid: validId('M', String(100000 + n)),
    phone: '+8529' + String(7000000 + n),
    email: `w${n}@example.com`,
    ...o
  });
};
const ip = i => ({ 'CF-Connecting-IP': i });
/* The email must be confirmed with a code first (OTP_DEV=1: the code is always 123456). Each confirmation comes from its own address so the per-address limits stay out of the way. */
let ipc = 0;
const cip = () => ip(`10.77.${(++ipc >> 8) & 255}.${ipc & 255}`);
const confirmEmail = async email => {
  await post('/api/email/send', { email }, cip());
  return post('/api/email/check', { email, code: '123456' }, cip());
};
const reg = async (body, headers) => {
  await confirmEmail(body.email);
  return post('/api/register', body, headers);
};

t('health ok (database and all secrets present)', (await get('/api/health')).json?.ok === true);
t('count starts at 0', (await get('/api/count')).json === 0);
const r1 = await reg(base0(), ip('10.0.0.1'));
t(
  'valid registration -> ok, ref, count 1',
  r1.json?.ok === true && /^RB-[0-9A-F]{6}$/.test(r1.json.ref) && r1.json.count === 1,
  JSON.stringify(r1.json)
);
t('count is 1', (await get('/api/count')).json === 1);
t(
  'same HKID, other phone -> duplicate',
  (await reg(base0({ phone: '+85269999999', email: 'other1@example.com' }), ip('10.0.0.2'))).json?.error === 'duplicate'
);
t(
  'same phone, other HKID -> duplicate',
  (await reg(base0({ hkid: 'A123456(3)', email: 'other2@example.com' }), ip('10.0.0.3'))).json?.error === 'duplicate'
);
t(
  'HKID typed in lower case with spaces counts as the same -> duplicate',
  (await reg(base0({ hkid: 'g 123456 (a)', phone: '+85268888888', email: 'other3@example.com' }), ip('10.0.0.3'))).json
    ?.error === 'duplicate'
);
for (const [name, o] of [
  ['bad HKID check digit', { hkid: 'A123456(7)' }],
  ['under 18', { dob: new Date(Date.now() - 17 * 365.25 * 864e5).toISOString().slice(0, 10) }],
  ['honeypot filled', { website: 'http://spam' }],
  ['too fast', { elapsed_ms: 900 }],
  ['bad phone', { phone: '+85212345678' }],
  ['emergency = own phone', { em_phone: '__SAME__' }],
  ['consent missing', { c_pics: false }],
  ['unknown skill', { skills: ['hacker'] }],
  ['unknown district', { district: 'Mars' }],
  ['no area and not anywhere', { areas: [] }],
  ['rate out of range', { rate: 99999 }],
  ['bad email', { email: 'x@' }],
  ['bad name', { name_en: '<script>' }],
  ['bio too long', { bio: 'x'.repeat(301) }],
  ['impossible date', { dob: '1990-02-31' }]
]) {
  const f = fresh(o);
  if (o.em_phone === '__SAME__') f.em_phone = f.phone;
  t(name + ' -> invalid', (await reg(f, ip('10.0.0.4'))).json?.error === 'invalid');
}
t(
  'junk payload -> invalid',
  (await post('/api/register', [1, 2], ip('10.0.0.4'))).json?.error === 'invalid' &&
    (await post('/api/register', {}, ip('10.0.0.4'))).json?.error === 'invalid'
);
t(
  'not JSON -> invalid',
  (await (await fetch(base + '/api/register', { method: 'POST', body: 'nope' })).json()).error === 'invalid'
);
t('GET on register is refused', (await fetch(base + '/api/register')).status === 405);
t('count still 1 after every failure', (await get('/api/count')).json === 1);
// rate limit: 10 per hour per address
let rl = [];
for (let i = 0; i < 12; i++) rl.push((await reg(fresh(), ip('198.51.100.9'))).json);
t(
  'rate limit: 10 accepted then refused',
  rl.slice(0, 10).every(x => x.ok) && rl[10].error === 'rate' && rl[11].error === 'rate',
  JSON.stringify(rl.map(x => (x.ok ? 'ok' : x.error)))
);
// admin
t('admin without token -> 401', (await get('/api/admin/list')).status === 401);
t('admin with wrong token -> 401', (await get('/api/admin/list', { authorization: 'Bearer wrong' })).status === 401);
const L = await get('/api/admin/list', { authorization: 'Bearer ' + ADMIN });
const first = L.json?.workers?.find(w => w.ref === r1.json.ref);
t(
  'admin list works and shows 11 people',
  L.status === 200 && L.json.ok && L.json.workers.length === 11,
  String(L.json?.workers?.length)
);
t(
  'admin sees the HKID decrypted, other data intact',
  first?.hkid === 'G123456A' &&
    first.email === 'mei@example.com' &&
    first.phone === '+85261234567' &&
    first.skills.join() === 'cleaning,photo' &&
    first.hkid_masked === 'G123***(*)',
  JSON.stringify(first)
);
t('encrypted HKID and hash are never sent to the admin page', !('hkid_enc' in first) && !('hkid_hash' in first));
const st = await post(
  '/api/admin/status',
  { ref: r1.json.ref, status: 'verified' },
  { authorization: 'Bearer ' + ADMIN }
);
t('admin can set status', st.json?.ok && st.json.changed === 1);
t(
  'bad status refused',
  (await post('/api/admin/status', { ref: r1.json.ref, status: 'banana' }, { authorization: 'Bearer ' + ADMIN }))
    .status === 400
);
await post('/api/admin/status', { ref: r1.json.ref, status: 'rejected' }, { authorization: 'Bearer ' + ADMIN });
t('rejected people are not counted', (await get('/api/count')).json === 10);
const del = await post('/api/admin/delete', { ref: r1.json.ref }, { authorization: 'Bearer ' + ADMIN });
t(
  'admin can delete a person',
  del.json?.changed === 1 &&
    (await get('/api/admin/list', { authorization: 'Bearer ' + ADMIN })).json.workers.length === 10
);
t('same HKID can register again after deletion', (await reg(base0(), ip('10.0.0.50'))).json?.ok === true);
// guessing lockout
let last;
for (let i = 0; i < 12; i++)
  last = await get('/api/admin/list', { authorization: 'Bearer guess' + i, 'CF-Connecting-IP': '203.0.113.99' });
t('12 wrong guesses -> locked out (429)', last.status === 429, String(last.status));
t(
  'even the right token is refused while locked out',
  (await get('/api/admin/list', { authorization: 'Bearer ' + ADMIN, 'CF-Connecting-IP': '203.0.113.99' })).status ===
    429
);
t(
  'other addresses are not affected',
  (await get('/api/admin/list', { authorization: 'Bearer ' + ADMIN, 'CF-Connecting-IP': '203.0.113.100' })).status ===
    200
);
{
  const r = await reg(
    base0({ hkid: '', phone: '+85266660001', em_phone: '+85291230001', email: 'nohk1@example.com' }),
    ip('10.0.1.1')
  );
  t('no HKID is accepted', r.json?.ok === true, JSON.stringify(r.json));
  const r2 = await reg(
    base0({ hkid: '', phone: '+85266660002', em_phone: '+85291230001', email: 'nohk2@example.com' }),
    ip('10.0.1.2')
  );
  t('two workers without HKID do not clash', r2.json?.ok === true, JSON.stringify(r2.json));
}
{
  const l = await get('/api/admin/list', { authorization: 'Bearer ' + ADMIN });
  const w = (l.json?.workers || l.json?.rows || []).find?.(x => x.phone === '+85266660001');
  t(
    'admin shows a worker without HKID',
    !!w && w.hkid === null && w.hkid_masked === null,
    JSON.stringify(l.json).slice(0, 200)
  );
}
t(
  'a wrongly formed HKID is still refused when given',
  (
    await reg(
      base0({ hkid: 'A123456(7)', phone: '+85266660003', em_phone: '+85291230001', email: 'nohk3@example.com' }),
      ip('10.0.1.3')
    )
  ).json?.error === 'invalid'
);
// email confirmation
t(
  'send code: bad email -> invalid_email',
  (await post('/api/email/send', { email: 'x@' }, cip())).json?.error === 'invalid_email'
);
t(
  'register without a confirmed email -> email_unconfirmed',
  (await post('/api/register', fresh({ email: 'unconfirmed@example.com' }), ip('10.0.2.1'))).json?.error ===
    'email_unconfirmed'
);
await post('/api/email/send', { email: 'wrong@example.com' }, cip());
t(
  'wrong code -> bad_code',
  (await post('/api/email/check', { email: 'wrong@example.com', code: '000000' }, cip())).json?.error === 'bad_code'
);
t(
  'code checked against the right address',
  (await post('/api/email/check', { email: 'someone-else@example.com', code: '123456' }, cip())).json?.error ===
    'code_expired'
);
t(
  'right code -> ok',
  (await post('/api/email/check', { email: 'wrong@example.com', code: '123456' }, cip())).json?.ok === true
);
t(
  'a registered email is reported only after the right code',
  (await confirmEmail('mei@example.com')).json?.error === 'duplicate'
);
t(
  'same email, other phone and HKID -> duplicate',
  (await reg(fresh({ email: 'MEI@example.com' }), ip('10.0.2.2'))).json?.error === 'duplicate'
);
{
  const f = fresh({ email: 'once@example.com' });
  t('confirmed email registers', (await reg(f, ip('10.0.2.3'))).json?.ok === true);
  t(
    'the confirmation is used up by the registration',
    (await post('/api/register', fresh({ email: 'once@example.com' }), ip('10.0.2.4'))).json?.error ===
      'email_unconfirmed'
  );
}
{
  let last;
  for (let i = 0; i < 6; i++) last = await post('/api/email/send', { email: 'flood@example.com' }, cip());
  t('6th code email in an hour -> rate', last.json?.error === 'rate', JSON.stringify(last.json));
}
t('GET on email send is refused', (await fetch(base + '/api/email/send')).status === 405);
// FPS details for payouts
{
  const A = { authorization: 'Bearer ' + ADMIN };
  const f1 = fresh({ email: 'fps1@example.com', fps: '9123 4567' }),
    r1 = await reg(f1, ip('10.0.3.1'));
  const f2 = fresh({ email: 'fps2@example.com', fps: '1234567' }),
    r2 = await reg(f2, ip('10.0.3.2'));
  t('registration with FPS mobile and FPS ID accepted', r1.json?.ok && r2.json?.ok, JSON.stringify([r1.json, r2.json]));
  t(
    'a wrong FPS value is refused',
    (await reg(fresh({ email: 'fps3@example.com', fps: '12345' }), ip('10.0.3.3'))).json?.error === 'invalid'
  );
  const l = (await get('/api/admin/list', A)).json.workers,
    w1 = l.find(w => w.ref === r1.json.ref),
    w2 = l.find(w => w.ref === r2.json.ref);
  t(
    'admin sees the FPS details, stored in one form',
    w1?.payout_fps === '+85291234567' && w2?.payout_fps === '1234567',
    JSON.stringify([w1?.payout_fps, w2?.payout_fps])
  );
  t('a worker without FPS shows none', l.find(w => w.email === 'mei@example.com')?.payout_fps === null);
}
// customer sign-up (#signup)
{
  const cust = (o = {}) => ({
    name: 'Amy Chan',
    email: 'amy.c@example.com',
    phone: '+85291112222',
    c_pics: true,
    c_mkt: true,
    lang: 'zh',
    pics_version: 'v3',
    elapsed_ms: 9000,
    website: '',
    ...o
  });
  const cconfirm = async email => {
    await post('/api/email/send', { email, for: 'customer' }, cip());
    return post('/api/email/check', { email, code: '123456', for: 'customer' }, cip());
  };
  t(
    'sign-up without a confirmed email -> email_unconfirmed',
    (await post('/api/signup', cust(), cip())).json?.error === 'email_unconfirmed'
  );
  await confirmEmail('amy.c@example.com');
  t(
    'a worker-form confirmation does not count for the customer sign-up',
    (await post('/api/signup', cust(), cip())).json?.error === 'email_unconfirmed'
  );
  t('customer code confirms the email', (await cconfirm('amy.c@example.com')).json?.ok === true);
  for (const [n, o, e] of [
    ['no consent', { c_pics: false }, 'invalid'],
    ['bad mobile', { phone: '+85212345678' }, 'invalid_phone'],
    ['no name', { name: '' }, 'invalid_name'],
    ['bot field', { website: 'x' }, 'invalid'],
    ['too fast', { elapsed_ms: 500 }, 'invalid']
  ])
    t('sign-up ' + n + ' -> ' + e, (await post('/api/signup', cust(o), cip())).json?.error === e);
  const ok = await post('/api/signup', cust(), cip());
  t('customer sign-up creates the account', ok.json?.ok === true, JSON.stringify(ok.json));
  t('the same email cannot sign up twice', (await cconfirm('amy.c@example.com')).json?.error === 'duplicate');
  await post('/api/v1/auth/request-otp', { email: 'Amy.C@example.com' }, cip());
  const app = (await post('/api/v1/auth/verify', { email: 'amy.c@example.com', code: '123456' }, cip())).json;
  t(
    'the website account signs in to the app as an existing account, name, mobile and consent already set',
    app?.ok &&
      app.user.name === 'Amy Chan' &&
      app.user.phone === '+85291112222' &&
      app.new_account === false &&
      app.needs_consent === false,
    JSON.stringify(app)
  );
  t(
    'a customer account does not block a worker registration with the same email',
    (await reg(fresh({ email: 'amy.c@example.com' }), ip('10.0.3.9'))).json?.ok === true
  );
}
/* ---- CAPTCHA on the website forms ---- */
t(
  'website code without the CAPTCHA -> captcha_required',
  (await post1('/api/email/send', { email: 'bot@example.com' }, { 'CF-Connecting-IP': '10.0.9.1' })).json?.error ===
    'captcha_required'
);
t(
  'website code with a failed CAPTCHA -> captcha_failed',
  (await post1('/api/email/send', { email: 'bot@example.com', captcha: 'nope' }, { 'CF-Connecting-IP': '10.0.9.1' }))
    .json?.error === 'captcha_failed'
);
t(
  "the check was asked with the visitor's IP",
  turnstile.calls.some(c => c.token === 'nope' && c.ip === '10.0.9.1')
);
console.log(`\n${pass} passed, ${fail} failed`);
turnstile.close();
process.exit(fail ? 1 : 0);
