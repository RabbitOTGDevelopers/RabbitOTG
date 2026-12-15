// Checks the app API against a local server with a stand-in for Stripe. Run: node tests/app.test.mjs http://127.0.0.1:8788 <ADMIN_TOKEN>
// The server needs .dev.vars with: OTP_DEV=1 (no email is sent, every code is 123456), AI_API_BASE=http://127.0.0.1:8796, AI_DAILY_LIMIT=60, STRIPE_SECRET_KEY=sk_test_x, STRIPE_API_BASE=http://127.0.0.1:8799, STRIPE_WEBHOOK_SECRET=whsec_test, PLATFORM_FEE_PCT=10
import http from 'node:http';
import crypto from 'node:crypto';
import { startMockAi } from './mock-ai.mjs';
import { execSync } from 'node:child_process';
// Changes the local test database directly (to move task times into the past). Runs in the server's folder.
const sql = q =>
  execSync(`${process.env.WRANGLER || 'npx wrangler'} d1 execute rabbitotg --local --command "${q}"`, {
    stdio: 'ignore'
  });
const ago = h => new Date(Date.now() - h * 3600e3).toISOString();
const ai = startMockAi(8796);
import { startMockTurnstile } from './mock-turnstile.mjs';
const turnstile = startMockTurnstile(8794);
/* stand-in for Google (Firebase Cloud Messaging): checks the server's signed sign-in request with the public key from
   tests/fcm-test-vars.mjs, then records every notification in pushes. A token starting with "dead" is unknown. */
import { readFileSync } from 'node:fs';
const pushes = [],
  fcmLog = [];
const fcm = http
  .createServer((req, res) => {
    let b = '';
    req.on('data', d => (b += d));
    req.on('end', () => {
      const send = (code, o) => {
        res.statusCode = code;
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify(o));
      };
      fcmLog.push(req.method + ' ' + req.url);
      if (req.url === '/token') {
        const jwt = new URLSearchParams(b).get('assertion') || '';
        const [h, c, sig] = jwt.split('.');
        const okSig =
          process.env.FCM_PUB &&
          crypto.verify(
            'RSA-SHA256',
            Buffer.from(h + '.' + c),
            readFileSync(process.env.FCM_PUB),
            Buffer.from(sig || '', 'base64url')
          );
        const claims = JSON.parse(Buffer.from(c || '', 'base64url').toString() || '{}');
        if (!okSig || !/firebase\.messaging/.test(claims.scope || '')) return send(401, { error: 'invalid_grant' });
        return send(200, { access_token: 'ya29.test', expires_in: 3600 });
      }
      if (req.url === '/v1/projects/rabbitotg-test/messages:send') {
        if (req.headers.authorization !== 'Bearer ya29.test')
          return send(401, { error: { status: 'UNAUTHENTICATED' } });
        const m = JSON.parse(b).message;
        if (m.token.startsWith('dead'))
          return send(404, { error: { status: 'NOT_FOUND', details: [{ errorCode: 'UNREGISTERED' }] } });
        pushes.push({ token: m.token, ...m.notification, data: m.data });
        return send(200, { name: 'projects/rabbitotg-test/messages/1' });
      }
      send(404, {});
    });
  })
  .listen(8797);
const BASE = process.argv[2] || 'http://127.0.0.1:8788',
  ADMIN = process.argv[3];
let pass = 0,
  fail = 0;
const t = (n, c, x = '') => {
  c ? pass++ : fail++;
  console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : '  ' + x));
};

/* stand-in for Stripe */
let holdSecs = 7 * 86400; // how long the stand-in says a card hold lasts
const sess = {},
  pis = {},
  caps = [],
  cancels = [],
  log = [];
const mock = http
  .createServer((req, res) => {
    let b = '';
    req.on('data', d => (b += d));
    req.on('end', () => {
      const u = req.url,
        send = o => {
          res.setHeader('content-type', 'application/json');
          res.end(JSON.stringify(o));
        };
      log.push(req.method + ' ' + u);
      let m;
      if (req.method === 'POST' && u === '/v1/checkout/sessions') {
        const id = 'cs_' + crypto.randomBytes(4).toString('hex');
        sess[id] = { id, status: 'open', url: 'https://pay.test/' + id, payment_intent: null, body: b };
        return send(sess[id]);
      }
      if (req.method === 'GET' && (m = u.match(/^\/v1\/checkout\/sessions\/(\w+)$/)))
        return sess[m[1]] ? send(sess[m[1]]) : ((res.statusCode = 404), send({ error: { message: 'nope' } }));
      if (req.method === 'GET' && (m = u.match(/^\/v1\/payment_intents\/(\w+)(?:\?.*)?$/)))
        return send({
          ...(pis[m[1]] || { id: m[1], status: 'requires_capture' }),
          // like Stripe with ?expand[]=latest_charge: the deadline for taking the held money (tests can shorten holdSecs)
          latest_charge: {
            payment_method_details: { card: { capture_before: Math.floor(Date.now() / 1000) + holdSecs } }
          }
        });
      if (req.method === 'POST' && (m = u.match(/^\/v1\/payment_intents\/(\w+)\/(capture|cancel)$/))) {
        (m[2] === 'capture' ? caps : cancels).push({ pi: m[1], body: b });
        pis[m[1]] = { id: m[1], status: m[2] === 'capture' ? 'succeeded' : 'canceled' };
        return send(pis[m[1]]);
      }
      if (req.method === 'POST' && (m = u.match(/^\/v1\/checkout\/sessions\/(\w+)\/expire$/))) {
        sess[m[1]].status = 'expired';
        return send(sess[m[1]]);
      }
      if (req.method === 'POST' && (m = u.match(/^\/__pay\/(\w+)$/))) {
        sess[m[1]].status = 'complete';
        sess[m[1]].payment_intent = 'pi_' + m[1];
        pis['pi_' + m[1]] = { id: 'pi_' + m[1], status: 'requires_capture' };
        return send({});
      }
      res.statusCode = 404;
      send({});
    });
  })
  .listen(8799);
const payNow = async url => {
  await fetch('http://127.0.0.1:8799/__pay/' + url.split('/').pop(), { method: 'POST' });
};

let ipn = 0;
/* Code requests need a CAPTCHA token (stand-in: tests/mock-turnstile.mjs) and allow one per address per second in
   the tests (90 s for real). call() adds a passing token unless the body says captcha (even ''), and waits and
   retries once on too_soon, unless strict is set (the tests of those rules). */
let tok = 0;
const isCodeSend = p => p === '/api/v1/auth/request-otp' || p === '/api/email/send';
const call = async (method, path, opts = {}) => {
  if (isCodeSend(path) && opts.body && !('captcha' in opts.body))
    opts = { ...opts, body: { ...opts.body, captcha: 'pass-' + ++tok } };
  let r = await call1(method, path, opts);
  if (isCodeSend(path) && !opts.strict && r.j?.error === 'too_soon') {
    await new Promise(res => setTimeout(res, 1100));
    if (opts.body?.captcha?.startsWith('pass')) opts = { ...opts, body: { ...opts.body, captcha: 'pass-' + ++tok } };
    r = await call1(method, path, opts);
  }
  return r;
};
const call1 = async (method, path, { token, body, headers = {}, raw } = {}) => {
  const r = await fetch(BASE + path, {
    method,
    headers: {
      ...(body ? { 'content-type': 'application/json' } : {}),
      ...(token ? { authorization: 'Bearer ' + token } : {}),
      'CF-Connecting-IP': '10.9.0.' + (++ipn % 250),
      ...headers
    },
    body: raw ?? (body ? JSON.stringify(body) : undefined)
  });
  let j = null;
  try {
    j = await r.json();
  } catch (e) {}
  return { s: r.status, j };
};
const ask2 = email => call('POST', '/api/v1/auth/request-otp', { body: { email }, strict: true });
const login = async email => {
  await call('POST', '/api/v1/auth/request-otp', { body: { email } });
  return (await call('POST', '/api/v1/auth/verify', { body: { email, code: '123456' } })).j;
};
const soon = h => new Date(Date.now() + h * 3600e3).toISOString();
const task = (o = {}) => ({
  category: 'cleaning',
  title: 'Clean my flat',
  description: 'Two rooms',
  district: 'Sha Tin',
  address: 'Flat 1, Block A, Sha Tin',
  starts_at: soon(5),
  hours: 3,
  price_hkd: 300,
  ...o
});

/* ---- sign-in ---- */
t(
  'bad email refused',
  (await call('POST', '/api/v1/auth/request-otp', { body: { email: 'amy@' } })).j?.error === 'invalid_email'
);
t(
  'a code that was never sent is refused',
  (await call('POST', '/api/v1/auth/verify', { body: { email: 'nobody@example.com', code: '123456' } })).j?.error ===
    'code_expired'
);
await call('POST', '/api/v1/auth/request-otp', { body: { email: 'amy@example.com' } });
t(
  'wrong code refused',
  (await call('POST', '/api/v1/auth/verify', { body: { email: 'amy@example.com', code: '000000' } })).j?.error ===
    'bad_code'
);
const c = await login('Amy@Example.com');
t(
  'a new email signs up: account created, marked new, consent still needed',
  c.ok &&
    c.token?.startsWith('rb_') &&
    c.user.email === 'amy@example.com' &&
    c.user.phone === '' &&
    c.worker_status === null &&
    c.new_account === true &&
    c.needs_consent === true,
  JSON.stringify(c)
);
t(
  'a sign-in code works only once',
  (await call('POST', '/api/v1/auth/verify', { body: { email: 'amy@example.com', code: '123456' } })).j?.error ===
    'code_expired'
);
t('no token -> 401', (await call('GET', '/api/v1/me')).s === 401);
t('garbage token -> 401', (await call('GET', '/api/v1/me', { token: 'rb_' + '0'.repeat(64) })).s === 401);
{
  let last;
  for (let i = 0; i < 6; i++)
    last = await call('POST', '/api/v1/auth/request-otp', { body: { email: 'spam@example.com' } });
  t('6th code request in an hour -> rate', last.j?.error === 'rate', JSON.stringify(last.j));
}
{
  await call('POST', '/api/v1/auth/request-otp', { body: { email: 'guess@example.com' } });
  const r = [];
  for (let i = 0; i < 6; i++)
    r.push(
      (await call('POST', '/api/v1/auth/verify', { body: { email: 'guess@example.com', code: '00000' + i } })).j?.error
    );
  r.push(
    (await call('POST', '/api/v1/auth/verify', { body: { email: 'guess@example.com', code: '123456' } })).j?.error
  );
  t(
    '5 wrong codes use the code up, even the right one then fails',
    r.slice(0, 4).every(x => x === 'bad_code') && r.slice(4).every(x => x === 'code_expired'),
    r.join()
  );
}

/* ---- profile ---- */
t(
  'task needs a name and mobile first',
  (await call('POST', '/api/v1/tasks', { token: c.token, body: task() })).j?.error === 'profile_required'
);
t(
  'mobile checked',
  (await call('PATCH', '/api/v1/me', { token: c.token, body: { phone: '1234' } })).j?.error === 'invalid_phone'
);
t(
  'finishing a new account without the privacy consent is refused',
  (await call('PATCH', '/api/v1/me', { token: c.token, body: { name: 'Amy Chan' } })).j?.error === 'consent_required'
);
t(
  'with the consent the name is saved',
  (
    await call('PATCH', '/api/v1/me', {
      token: c.token,
      body: { name: 'Amy Chan', c_pics: true, pics_version: '2026-11-v3', lang: 'zh' }
    })
  ).j?.user?.name === 'Amy Chan'
);
t(
  'name alone is not enough to post',
  (await call('POST', '/api/v1/tasks', { token: c.token, body: task() })).j?.error === 'profile_required'
);
{
  const u = (
    await call('PATCH', '/api/v1/me', { token: c.token, body: { phone: '6111 0001', email: 'other@example.com' } })
  ).j?.user;
  t(
    'mobile saved, sign-in email cannot be changed',
    u?.phone === '+85261110001' && u.name === 'Amy Chan' && u.email === 'amy@example.com',
    JSON.stringify(u)
  );
}
{
  const again = await login('amy@example.com');
  t(
    'logging in again: not new, consent already given',
    again.ok && again.new_account === false && again.needs_consent === false,
    JSON.stringify(again)
  );
}
t(
  'editing a finished profile needs no consent box',
  (await call('PATCH', '/api/v1/me', { token: c.token, body: { name: 'Amy Chan' } })).j?.ok === true
);

/* ---- AI task assistant (tests/mock-ai.mjs plays the AI) ---- */
const ask = (token, ...said) =>
  call('POST', '/api/v1/assistant', {
    token,
    body: { lang: 'en', messages: said.map((content, i) => ({ role: i % 2 ? 'assistant' : 'user', content })) }
  });
t('assistant needs sign-in', (await ask(null, 'hi')).s === 401);
t(
  'assistant refuses a conversation that does not end with the customer',
  (await ask(c.token, 'hi', 'hello')).j?.error === 'invalid'
);
t(
  'assistant refuses turns that do not alternate',
  (
    await call('POST', '/api/v1/assistant', {
      token: c.token,
      body: {
        messages: [
          { role: 'assistant', content: 'Hi' },
          { role: 'user', content: 'hello' }
        ]
      }
    })
  ).j?.error === 'invalid'
);
t(
  'assistant refuses an empty or huge message',
  (await call('POST', '/api/v1/assistant', { token: c.token, body: { messages: [] } })).j?.error === 'invalid' &&
    (await ask(c.token, 'x'.repeat(1001))).j?.error === 'invalid'
);
{
  const r = (await ask(c.token, 'I need two helpers for a birthday party')).j;
  t(
    'first answer: a question back, a partial draft, not ready',
    r?.ok &&
      r.reply.includes('Which district') &&
      r.draft.category === 'events' &&
      r.draft.title === 'Birthday party helper' &&
      !r.ready &&
      r.missing.includes('district') &&
      r.missing.includes('price_hkd'),
    JSON.stringify(r)
  );
  const req = ai.seen[ai.seen.length - 1];
  t(
    'AI asked for strict JSON, Gemma 4, no thinking, with Hong Kong time and the rules',
    req.model === '@cf/google/gemma-4-26b-a4b-it' &&
      req.body.response_format.type === 'json_schema' &&
      req.body.response_format.json_schema.name === 'task_draft' &&
      req.body.chat_template_kwargs.enable_thinking === false &&
      req.body.messages[0].role === 'system' &&
      req.body.messages[0].content.includes('Now in Hong Kong') &&
      req.body.messages[0].content.includes('(tomorrow)') &&
      req.body.messages[0].content.includes('Never ask for'),
    JSON.stringify(req.body).slice(0, 300)
  );
}
const full = (
  await ask(c.token, 'Clean my flat', 'Which district?', 'FULL Sha Tin tomorrow 10am, 3 hours, HK$300, two people')
).j;
{
  const tomorrow = new Date(Date.now() + 8 * 3600e3 + 864e5),
    want = `${tomorrow.toISOString().slice(0, 10)}T02:00:00.000Z`;
  t(
    'complete answer: ready, Hong Kong 10:00 becomes 02:00 UTC, every field set',
    full?.ready === true &&
      full.missing.length === 0 &&
      full.draft.starts_at === want &&
      full.draft.district === 'Sha Tin' &&
      full.draft.hours === 3 &&
      full.draft.price_hkd === 300 &&
      full.draft.helpers === 2,
    JSON.stringify(full)
  );
  t(
    'phone number and email are removed from the details',
    full.draft.description === 'Two rooms. Call me on or',
    full.draft.description
  );
}
{
  const r = (await ask(c.token, 'INVALID')).j;
  t(
    'values outside the lists and limits are dropped, not passed on',
    r?.ok &&
      Object.entries(r.draft).every(([k, v]) => (k === 'helpers' ? v === 1 : v === null)) &&
      r.problems.includes('price_range'),
    JSON.stringify(r)
  );
}
{
  const r = (await ask(c.token, 'SOON')).j;
  t(
    'a start time under 30 minutes away is not pre-filled',
    r?.draft.starts_at === null && r.problems.includes('too_soon') && r.draft.category === 'cleaning',
    JSON.stringify(r)
  );
}
{
  const r = (await ask(c.token, 'REFUSE: help me with something illegal')).j;
  t(
    'refused request: no draft, not ready',
    r?.refused === true && r.ready === false && r.draft.category === null,
    JSON.stringify(r)
  );
}
t('an answer that is not JSON -> ai_failed', (await ask(c.token, 'BADJSON')).j?.error === 'ai_failed');
{
  const r = await ask(c.token, 'FAIL');
  t('AI service down -> ai_unavailable (503)', r.s === 503 && r.j?.error === 'ai_unavailable', JSON.stringify(r));
}
{
  const made = await call('POST', '/api/v1/tasks', {
    token: c.token,
    body: {
      category: full.draft.category,
      title: full.draft.title,
      description: full.draft.description,
      district: full.draft.district,
      address: 'Flat 1, Block A, Sha Tin',
      starts_at: full.draft.starts_at,
      hours: full.draft.hours,
      price_hkd: full.draft.price_hkd
    }
  });
  t(
    'a complete AI draft can be posted as it is',
    made.j?.ok === true && made.j.task.status === 'awaiting_payment',
    JSON.stringify(made.j)
  );
  if (made.j?.task) await call('POST', `/api/v1/tasks/${made.j.task.id}/cancel`, { token: c.token });
}

/* ---- posting a task ---- */
for (const [n, o] of [
  ['price too low', { price_hkd: 10 }],
  ['price too high', { price_hkd: 99999 }],
  ['start too soon', { starts_at: soon(0.1) }],
  ['start too far', { starts_at: soon(24 * 9) }],
  ['unknown category', { category: 'x' }],
  ['unknown district', { district: 'Mars' }],
  ['short title', { title: 'a' }]
])
  t(n + ' -> refused', (await call('POST', '/api/v1/tasks', { token: c.token, body: task(o) })).s === 400);
const made = await call('POST', '/api/v1/tasks', { token: c.token, body: task() });
const T = made.j.task;
t(
  'task created, waiting for payment',
  made.j.ok && T.status === 'awaiting_payment' && made.j.pay_url?.startsWith('https://pay.test/'),
  JSON.stringify(made.j)
);
t(
  'Stripe asked for HKD, manual capture, amount in cents',
  (() => {
    const b = decodeURIComponent(Object.values(sess)[0].body);
    return b.includes('currency%5D=hkd') || b.includes('[currency]=hkd');
  })() &&
    Object.values(sess)[0].body.includes('manual') &&
    Object.values(sess)[0].body.includes('30000'),
  Object.values(sess)[0].body
);

/* ---- worker side ---- */
t(
  'website registration needs a confirmed email',
  (
    await call('POST', '/api/register', {
      body: {
        name_en: 'WONG Mei Ling',
        hkid: '',
        dob: '1994-07-12',
        phone: '+85262220001',
        email: 'mei@example.com',
        district: 'Sha Tin',
        skills: ['cleaning'],
        experience: '1to3',
        languages: ['yue'],
        days: ['sat'],
        slots: ['am'],
        hours_per_week: '20to30',
        available_from: 'now',
        anywhere: true,
        areas: [],
        em_name: 'Lee Siu Ming',
        em_phone: '+85291230001',
        c_work: true,
        c_true: true,
        c_pics: true,
        elapsed_ms: 60000,
        website: ''
      }
    })
  ).j?.error === 'email_unconfirmed'
);
await call('POST', '/api/email/send', { body: { email: 'mei@example.com' } });
t(
  'website code confirms the email',
  (await call('POST', '/api/email/check', { body: { email: 'mei@example.com', code: '123456' } })).j?.ok === true
);
const regBody = {
  name_en: 'WONG Mei Ling',
  hkid: '',
  dob: '1994-07-12',
  phone: '+85262220001',
  email: 'mei@example.com',
  district: 'Sha Tin',
  skills: ['cleaning', 'photo'],
  experience: '1to3',
  languages: ['yue'],
  days: ['sat'],
  slots: ['am'],
  hours_per_week: '20to30',
  available_from: 'now',
  anywhere: false,
  areas: ['Sha Tin', 'Tai Po'],
  rate: 90,
  em_name: 'Lee Siu Ming',
  em_phone: '+85291230001',
  c_work: true,
  c_true: true,
  c_pics: true,
  elapsed_ms: 60000,
  website: ''
};
const reg = await call('POST', '/api/register', { body: regBody });
t('worker registered on the website', reg.j?.ok === true, JSON.stringify(reg.j));
const w = await login('mei@example.com');
t(
  'worker signs in with the same email, status new, name and mobile taken from the registration, consent from the registration counts',
  w.worker_status === 'new' &&
    w.user.name === 'WONG Mei Ling' &&
    w.user.phone === '+85262220001' &&
    w.new_account === true &&
    w.needs_consent === false,
  JSON.stringify(w)
);
t(
  'worker not approved yet -> feed refused',
  (await call('GET', '/api/v1/worker/feed', { token: w.token })).j?.error === 'worker_not_active'
);
t(
  'customer is not a worker',
  (await call('GET', '/api/v1/worker/feed', { token: c.token })).j?.error === 'not_a_worker'
);
const setStatus = s => call('POST', '/api/admin/status', { token: ADMIN, body: { ref: reg.j.ref, status: s } });
t(
  'contacted is not enough to see jobs',
  (await setStatus('contacted')).j?.changed === 1 &&
    (await call('GET', '/api/v1/worker/feed', { token: w.token })).j?.error === 'worker_not_active'
);
t('the old status "active" can no longer be chosen', (await setStatus('active')).s === 400);
t('owner approves the worker: verified', (await setStatus('verified')).j?.changed === 1);
t('a verified worker sees jobs', (await call('GET', '/api/v1/worker/feed', { token: w.token })).j?.ok === true);
sql(`update workers set status = 'active' where ref = '${reg.j.ref}'`); // a row from before the merge
t(
  'a worker still marked "active" from before keeps working',
  (await call('GET', '/api/v1/worker/feed', { token: w.token })).j?.ok === true
);
sql(`update workers set status = 'verified' where ref = '${reg.j.ref}'`);
{
  const bank = (token, body) => call('PATCH', '/api/v1/worker/bank', { token, body });
  t(
    'bank details: a short account number is refused',
    (await bank(w.token, { bank: 'Hang Seng Bank', holder: 'WONG Mei Ling', account: '12345' })).j?.error ===
      'invalid_bank'
  );
  t(
    'bank details: a missing holder is refused',
    (await bank(w.token, { bank: 'Hang Seng Bank', holder: '', account: '123456789012' })).j?.error === 'invalid_bank'
  );
  {
    const r = await bank(w.token, { bank: 'Hang Seng Bank', holder: 'WONG Mei Ling', account: '123-456 789012' });
    t(
      'bank details saved, only the last 4 digits come back',
      r.j?.bank?.last4 === '9012' && !JSON.stringify(r.j).includes('123456789012'),
      JSON.stringify(r.j)
    );
  }
  t(
    'bank details show in /me without the number',
    (await call('GET', '/api/v1/me', { token: w.token })).j?.worker?.bank?.bank === 'Hang Seng Bank'
  );
  t(
    'the old FPS route is gone',
    (await call('PATCH', '/api/v1/worker/payout', { token: w.token, body: { fps: '1234567' } })).s === 404
  );
  t(
    'a customer who is not a worker cannot set bank details',
    (await bank(c.token, { bank: 'HSBC', holder: 'Amy Chan', account: '123456789012' })).s === 403
  );
}
t(
  'unpaid task is not in the feed',
  !(await call('GET', '/api/v1/worker/feed', { token: w.token })).j.tasks.some(x => x.id === T.id)
);
t(
  'cannot accept an unpaid task',
  (await call('POST', `/api/v1/tasks/${T.id}/accept`, { token: w.token })).j?.error === 'taken'
);

/* ---- payment ---- */
const unpaid = await call('POST', `/api/v1/tasks/${T.id}/pay`, { token: c.token });
t(
  'still unpaid before the customer pays, link offered again',
  unpaid.j.task.status === 'awaiting_payment' && unpaid.j.pay_url === made.j.pay_url,
  JSON.stringify(unpaid.j)
);
await payNow(made.j.pay_url);
const paid = await call('POST', `/api/v1/tasks/${T.id}/pay`, { token: c.token });
t(
  'after paying the task is open and authorised',
  paid.j.task.status === 'open' && paid.j.task.pay_status === 'authorized' && !paid.j.pay_url,
  JSON.stringify(paid.j)
);

/* ---- matching ---- */
const other = await call('POST', '/api/v1/tasks', {
  token: c.token,
  body: task({ category: 'moving', title: 'Move boxes' })
});
await payNow(other.j.pay_url);
await call('POST', `/api/v1/tasks/${other.j.task.id}/pay`, { token: c.token });
const far = await call('POST', '/api/v1/tasks', {
  token: c.token,
  body: task({ district: 'Islands', title: 'Clean on island' })
});
await payNow(far.j.pay_url);
await call('POST', `/api/v1/tasks/${far.j.task.id}/pay`, { token: c.token });
const feed = (await call('GET', '/api/v1/worker/feed', { token: w.token })).j.tasks;
t(
  'worker sees the matching task',
  feed.some(x => x.id === T.id)
);
t('no street address in the feed', !feed.find(x => x.id === T.id).address);
t('skill mismatch hidden (moving)', !feed.some(x => x.id === other.j.task.id));
t('area mismatch hidden (Islands)', !feed.some(x => x.id === far.j.task.id));
t('earning shown after the 10% fee', feed.find(x => x.id === T.id).earning_cents === 27000);
t('customer cannot see the worker feed', (await call('GET', '/api/v1/worker/feed', { token: c.token })).s === 403);

/* ---- accepting ---- */
const stranger = await login('stranger@example.com');
t(
  'stranger cannot read a task they are not on (non-open)',
  (await call('GET', `/api/v1/tasks/${other.j.task.id}`, { token: stranger.token })).s === 403
);
const acc = await call('POST', `/api/v1/tasks/${T.id}/accept`, { token: w.token });
t(
  'worker accepts, address revealed',
  acc.j.task.status === 'accepted' &&
    acc.j.task.address === 'Flat 1, Block A, Sha Tin' &&
    acc.j.task.customer.name === 'Amy',
  JSON.stringify(acc.j)
);
t(
  'second accept loses -> taken',
  (await call('POST', `/api/v1/tasks/${T.id}/accept`, { token: w.token })).j?.error === 'taken'
);
t(
  'stranger cannot read accepted task',
  (await call('GET', `/api/v1/tasks/${T.id}`, { token: stranger.token })).s === 403
);
t(
  'customer sees the worker name',
  (await call('GET', `/api/v1/tasks/${T.id}`, { token: c.token })).j.task.worker.name === 'WONG Mei Ling'
);

/* ---- chat ---- */
t(
  'customer sends a message',
  (await call('POST', `/api/v1/tasks/${T.id}/messages`, { token: c.token, body: { body: 'Please bring a mop' } })).j.ok
);
t(
  'worker replies',
  (await call('POST', `/api/v1/tasks/${T.id}/messages`, { token: w.token, body: { body: 'Sure' } })).j.ok
);
const ms = (await call('GET', `/api/v1/tasks/${T.id}/messages`, { token: w.token })).j.messages;
t('both messages listed, mine flag correct', ms.length === 2 && ms[0].mine === false && ms[1].mine === true);
t(
  'only new messages with ?after',
  (await call('GET', `/api/v1/tasks/${T.id}/messages?after=${ms[0].id}`, { token: c.token })).j.messages.length === 1
);
t(
  'stranger cannot read or write chat',
  (await call('GET', `/api/v1/tasks/${T.id}/messages`, { token: stranger.token })).s === 403 &&
    (await call('POST', `/api/v1/tasks/${T.id}/messages`, { token: stranger.token, body: { body: 'hi' } })).s === 403
);

/* ---- doing the job: the clock moves it on, the worker never checks in or out ---- */
t(
  'there is no Start or Finish any more',
  (await call('POST', `/api/v1/tasks/${T.id}/start`, { token: w.token })).s === 404 &&
    (await call('POST', `/api/v1/tasks/${T.id}/finish`, { token: w.token })).s === 404
);
t(
  'customer cannot confirm before the job starts',
  (await call('POST', `/api/v1/tasks/${T.id}/confirm`, { token: c.token })).j?.error === 'bad_state'
);
sql(`update tasks set starts_at = '${new Date(Date.now() - 3600e3).toISOString()}' where id = '${T.id}'`);
t(
  'from the start time the job is in progress by itself',
  (await call('GET', `/api/v1/tasks/${T.id}`, { token: w.token })).j.task.status === 'in_progress'
);
t(
  'once it has started the customer cannot cancel',
  (await call('POST', `/api/v1/tasks/${T.id}/cancel`, { token: c.token })).j?.error === 'bad_state'
);
t('worker cannot confirm own pay', (await call('POST', `/api/v1/tasks/${T.id}/confirm`, { token: w.token })).s === 403);
const done = await call('POST', `/api/v1/tasks/${T.id}/confirm`, { token: c.token });
t(
  'customer confirms: completed, card charged',
  done.j.task.status === 'completed' && done.j.task.pay_status === 'captured' && log.some(l => l.includes('/capture')),
  JSON.stringify(done.j)
);
t('confirming twice is refused', (await call('POST', `/api/v1/tasks/${T.id}/confirm`, { token: c.token })).s === 409);
const ea = (await call('GET', '/api/v1/worker/earnings', { token: w.token })).j;
t('earnings: 270 HKD owed', ea.owed_cents === 27000 && ea.paid_cents === 0 && ea.jobs === 1, JSON.stringify(ea));

/* ---- ratings ---- */
t(
  'customer rates the worker',
  (await call('POST', `/api/v1/tasks/${T.id}/rate`, { token: c.token, body: { stars: 5, comment: 'Great' } })).j.ok
);
t(
  'rating twice refused',
  (await call('POST', `/api/v1/tasks/${T.id}/rate`, { token: c.token, body: { stars: 1 } })).s === 409
);
t(
  'worker rates the customer',
  (await call('POST', `/api/v1/tasks/${T.id}/rate`, { token: w.token, body: { stars: 4 } })).j.ok
);
t(
  'bad stars refused',
  (await call('POST', `/api/v1/tasks/${T.id}/rate`, { token: w.token, body: { stars: 9 } })).s === 400
);
t('worker average shown', (await call('GET', '/api/v1/me', { token: w.token })).j.rating.avg === 5);

/* ---- cancelling ---- */
const cancelled = await call('POST', `/api/v1/tasks/${other.j.task.id}/cancel`, { token: c.token });
t(
  'customer cancels an open task, hold released',
  cancelled.j.task.status === 'cancelled' &&
    cancelled.j.task.pay_status === 'canceled' &&
    log.some(l => l.includes('/cancel')),
  JSON.stringify(cancelled.j)
);
t(
  'cancelled task cannot be accepted',
  (await call('POST', `/api/v1/tasks/${other.j.task.id}/accept`, { token: w.token })).j?.error === 'taken'
);
t(
  'completed task cannot be cancelled',
  (await call('POST', `/api/v1/tasks/${T.id}/cancel`, { token: c.token })).s === 409
);
t(
  'customer list shows own tasks only',
  (await call('GET', '/api/v1/tasks', { token: c.token })).j.tasks.length >= 3 &&
    (await call('GET', '/api/v1/tasks', { token: stranger.token })).j.tasks.length === 0
);

/* ---- Stripe webhook ---- */
const sign = (body, secret = 'whsec_test', ts = Math.floor(Date.now() / 1000)) =>
  `t=${ts},v1=${crypto.createHmac('sha256', secret).update(`${ts}.${body}`).digest('hex')}`;
const w2 = await call('POST', '/api/v1/tasks', { token: c.token, body: task({ title: 'Webhook task' }) });
await payNow(w2.j.pay_url);
const ev = JSON.stringify({
  type: 'checkout.session.completed',
  data: { object: { id: 'x', metadata: { task_id: w2.j.task.id } } }
});
t(
  'webhook with a wrong signature refused',
  (await call('POST', '/api/v1/stripe/webhook', { raw: ev, headers: { 'stripe-signature': sign(ev, 'wrong') } })).s ===
    400
);
t(
  'webhook with an old timestamp refused',
  (
    await call('POST', '/api/v1/stripe/webhook', {
      raw: ev,
      headers: { 'stripe-signature': sign(ev, 'whsec_test', 1000) }
    })
  ).s === 400
);
t('webhook without signature refused', (await call('POST', '/api/v1/stripe/webhook', { raw: ev })).s === 400);
t(
  'signed webhook accepted',
  (await call('POST', '/api/v1/stripe/webhook', { raw: ev, headers: { 'stripe-signature': sign(ev) } })).j?.ok === true
);
t(
  'webhook opened the task',
  (await call('GET', `/api/v1/tasks/${w2.j.task.id}`, { token: c.token })).j.task.status === 'open'
);

/* ---- cancel before paying, then a late payment must be refunded ---- */
{
  const e1 = await call('POST', '/api/v1/tasks', { token: c.token, body: task({ title: 'Cancel unpaid' }) });
  const c1 = await call('POST', `/api/v1/tasks/${e1.j.task.id}/cancel`, { token: c.token });
  t(
    'unpaid task can be cancelled, payment page closed',
    c1.j.task.status === 'cancelled' && sess[e1.j.pay_url.split('/').pop()].status === 'expired',
    JSON.stringify(c1.j)
  );
  const before = log.length;
  await call('GET', `/api/v1/tasks/${e1.j.task.id}`, { token: c.token });
  await call('POST', `/api/v1/tasks/${e1.j.task.id}/pay`, { token: c.token });
  t('cancelled task does not keep calling Stripe', log.length === before, log.slice(before).join(','));
  const e2 = await call('POST', '/api/v1/tasks', { token: c.token, body: task({ title: 'Late payer' }) });
  await call('POST', `/api/v1/tasks/${e2.j.task.id}/cancel`, { token: c.token });
  const sid = e2.j.pay_url.split('/').pop();
  sess[sid].status = 'complete';
  sess[sid].payment_intent = 'pi_late';
  pis.pi_late = { id: 'pi_late', status: 'requires_capture' };
  const evl = JSON.stringify({
    type: 'payment_intent.amount_capturable_updated',
    data: { object: { id: 'pi_late', metadata: { task_id: e2.j.task.id } } }
  });
  await call('POST', '/api/v1/stripe/webhook', { raw: evl, headers: { 'stripe-signature': sign(evl) } });
  t(
    'payment that arrives after cancelling is released',
    pis.pi_late.status === 'canceled' &&
      (await call('GET', `/api/v1/tasks/${e2.j.task.id}`, { token: c.token })).j.task.status === 'cancelled'
  );
}

/* ---- owner ---- */
const at = await call('GET', '/api/admin/tasks', { token: ADMIN });
t(
  'owner sees tasks and counts',
  at.j?.ok && at.j.by_status.completed === 1 && at.j.tasks.length >= 4,
  JSON.stringify(at.j?.by_status)
);
t('admin tasks need the token', (await call('GET', '/api/admin/tasks', { token: 'nope' })).s === 401);
const po = await call('GET', '/api/admin/payouts', { token: ADMIN });
t(
  'owner sees 270 HKD owed to the worker, with the bank details to pay',
  po.j?.owed_cents === 27000 &&
    po.j.payouts[0].name === 'WONG Mei Ling' &&
    po.j.payouts[0].fps === 'Hang Seng Bank / WONG Mei Ling / 123456789012',
  JSON.stringify(po.j)
);
t(
  'owner marks it paid',
  (await call('POST', '/api/admin/payouts', { token: ADMIN, body: { task_id: T.id } })).j?.changed === 1
);
t(
  'worker now sees it as paid',
  (await call('GET', '/api/v1/worker/earnings', { token: w.token })).j.paid_cents === 27000
);
t('website admin list still works', (await call('GET', '/api/admin/list', { token: ADMIN })).j?.ok === true);

/* ---- time rules: catchUp() in lib/app/api.js (times are moved into the past in the database) ---- */
{
  const h = await login('timehirer@example.com');
  await call('PATCH', '/api/v1/me', { token: h.token, body: { name: 'Tim Hirer', phone: '61119999', c_pics: true } });
  const post = async title => {
    const r = await call('POST', '/api/v1/tasks', { token: h.token, body: task({ title, district: 'Sha Tin' }) });
    await payNow(r.j.pay_url);
    await call('POST', `/api/v1/tasks/${r.j.task.id}/pay`, { token: h.token });
    return r.j.task.id;
  };
  const get = async (id, token = h.token) => (await call('GET', `/api/v1/tasks/${id}`, { token })).j.task;

  // 1. nobody accepted, start passed: the detail read itself expires it (the list does not need to be opened)
  const t1 = await post('Nobody came');
  sql(`update tasks set starts_at = '${ago(0.1)}' where id = '${t1}'`);
  const v1 = await get(t1);
  t(
    'open task past its start: expired on the detail read, hold released',
    v1.status === 'expired' && v1.pay_status === 'canceled',
    JSON.stringify(v1)
  );

  // 2. accepted, end passed (3 h job started 4 h ago): awaiting the customer's confirmation, for both sides
  const t2 = await post('Ended job');
  await call('POST', `/api/v1/tasks/${t2}/accept`, { token: w.token });
  sql(`update tasks set starts_at = '${ago(4)}' where id = '${t2}'`);
  const v2 = await get(t2),
    w2 = await get(t2, w.token);
  const end2 = Date.parse(v2.starts_at) + 3 * 3600e3;
  t(
    'accepted job past its end: awaiting_confirm without the worker tapping Start/Finish',
    v2.status === 'awaiting_confirm' && w2.status === 'awaiting_confirm',
    JSON.stringify(v2)
  );
  t(
    'the customer is told when it confirms itself: 48 h after the end',
    Date.parse(v2.auto_confirm_at) === end2 + 48 * 3600e3 && v2.end_at === new Date(end2).toISOString(),
    JSON.stringify([v2.end_at, v2.auto_confirm_at])
  );
  t(
    'confirming by hand still works',
    (await call('POST', `/api/v1/tasks/${t2}/confirm`, { token: h.token })).j?.task?.status === 'completed'
  );

  // 3. ended 49 h ago, nobody confirmed: completed automatically, card charged, worker owed
  const t3 = await post('Forgot to confirm');
  await call('POST', `/api/v1/tasks/${t3}/accept`, { token: w.token });
  sql(`update tasks set starts_at = '${ago(52)}' where id = '${t3}'`);
  const v3 = await get(t3);
  t(
    '48 h after the end: completed automatically, card charged',
    v3.status === 'completed' && v3.pay_status === 'captured',
    JSON.stringify(v3)
  );
  t(
    'the worker is owed for it',
    (await call('GET', '/api/admin/payouts', { token: ADMIN })).j.payouts.some(
      p => p.task_id === t3 && p.status === 'owed'
    )
  );

  // 4. the card hold runs out soon (Stripe's capture_before): charged before it does, not after 48 h
  holdSecs = 5 * 3600; // the stand-in says this payment's hold lasts 5 hours
  const t4 = await post('Short card hold');
  holdSecs = 7 * 86400;
  await call('POST', `/api/v1/tasks/${t4}/accept`, { token: w.token });
  sql(`update tasks set starts_at = '${ago(4)}' where id = '${t4}'`);
  const v4 = await get(t4);
  t(
    'hold ending within 6 h: confirmed and charged at once instead of waiting 48 h',
    v4.status === 'completed' && v4.pay_status === 'captured',
    JSON.stringify(v4)
  );

  // 5. a reported problem stops the automatic payment; the owner decides
  const t5 = await post('Worker never came');
  await call('POST', `/api/v1/tasks/${t5}/accept`, { token: w.token });
  t(
    'a report needs a reason',
    (await call('POST', `/api/v1/tasks/${t5}/report`, { token: h.token, body: { reason: '' } })).j?.error === 'invalid'
  );
  t(
    'someone not on the task cannot report',
    (await call('POST', `/api/v1/tasks/${t5}/report`, { token: stranger.token, body: { reason: 'nope' } })).s === 403
  );
  const r5 = await call('POST', `/api/v1/tasks/${t5}/report`, {
    token: h.token,
    body: { reason: 'The helper did not come.' }
  });
  t('customer reports a problem', r5.j?.task?.issue === true, JSON.stringify(r5.j));
  sql(`update tasks set starts_at = '${ago(80)}' where id = '${t5}'`);
  const v5 = await get(t5);
  t(
    'reported: not charged automatically even long after the end',
    v5.status === 'awaiting_confirm' && v5.pay_status === 'authorized' && v5.auto_confirm_at === null,
    JSON.stringify(v5)
  );
  const w5 = await get(t5, w.token);
  t(
    'the worker sees that the customer reported it',
    w5.issue === true && w5.issue_by_other === true && w5.issue_by_me === false,
    JSON.stringify(w5)
  );
  t('the customer sees it as their own report', v5.issue_by_me === true && v5.issue_by_other === false);
  const at = await call('GET', '/api/admin/tasks', { token: ADMIN });
  const a5 = at.j.tasks[0];
  t(
    'owner sees the reported task first, marked as needing a decision, with who reported and why',
    a5.id === t5 &&
      a5.needs_decision === true &&
      a5.reports.length === 1 &&
      a5.reports[0].role === 'customer' &&
      a5.reports[0].reason === 'The helper did not come.' &&
      a5.hold_until &&
      a5.customer_email === 'timehirer@example.com' &&
      a5.worker_email === 'mei@example.com',
    JSON.stringify(a5)
  );
  t('the owner list shows no internal ids', !('customer_id' in a5) && !('capture_before' in a5));
  t(
    'owner decision needs a valid action',
    (await call('POST', '/api/admin/tasks', { token: ADMIN, body: { task_id: t5, action: 'maybe' } })).s === 400
  );
  t(
    'owner releases the hold',
    (await call('POST', '/api/admin/tasks', { token: ADMIN, body: { task_id: t5, action: 'release' } })).j?.ok === true
  );
  const v5b = await get(t5);
  t(
    'released: cancelled, nothing charged, report resolved',
    v5b.status === 'cancelled' && v5b.pay_status === 'canceled' && v5b.issue === false,
    JSON.stringify(v5b)
  );
  const t6 = await post('Disputed but fine');
  await call('POST', `/api/v1/tasks/${t6}/accept`, { token: w.token });
  await call('POST', `/api/v1/tasks/${t6}/report`, { token: h.token, body: { reason: 'Came late.' } });
  sql(`update tasks set starts_at = '${ago(4)}' where id = '${t6}'`);
  t(
    'owner confirms after checking: completed and charged',
    (await call('POST', '/api/admin/tasks', { token: ADMIN, body: { task_id: t6, action: 'confirm' } })).j?.ok ===
      true && (await get(t6)).status === 'completed'
  );

  // 8. the worker reports too; the owner dismisses it and the job carries on (and is confirmed if already due)
  const t8 = await post('Customer not home');
  await call('POST', `/api/v1/tasks/${t8}/accept`, { token: w.token });
  const r8 = await call('POST', `/api/v1/tasks/${t8}/report`, {
    token: w.token,
    body: { reason: 'Nobody opened the door.' }
  });
  t('worker reports a problem', r8.j?.task?.issue_by_me === true, JSON.stringify(r8.j));
  const c8 = await get(t8);
  t('the customer sees the helper reported it', c8.issue === true && c8.issue_by_other === true && !c8.issue_by_me);
  sql(`update tasks set starts_at = '${ago(60)}' where id = '${t8}'`);
  t('a worker report also stops the automatic payment', (await get(t8)).status === 'awaiting_confirm');
  const a8 = (await call('GET', '/api/admin/tasks', { token: ADMIN })).j.tasks.find(x => x.id === t8);
  t('owner sees it was the worker', a8.needs_decision && a8.reports[0].role === 'worker', JSON.stringify(a8));
  t(
    'owner dismisses: reports closed, the overdue job is confirmed as normal',
    (await call('POST', '/api/admin/tasks', { token: ADMIN, body: { task_id: t8, action: 'dismiss' } })).j?.ok &&
      (await get(t8)).status === 'completed'
  );
  const a8b = (await call('GET', '/api/admin/tasks', { token: ADMIN })).j.tasks.find(x => x.id === t8);
  t(
    'the owner list keeps the history',
    !a8b.needs_decision && a8b.resolution === 'dismissed' && a8b.reports[0].closed_at,
    JSON.stringify(a8b)
  );
  t(
    'no decision on a finished task',
    (await call('POST', '/api/admin/tasks', { token: ADMIN, body: { task_id: t8, action: 'release' } })).s === 409
  );
  const t8b = await post('Report before the start');
  await call('POST', `/api/v1/tasks/${t8b}/accept`, { token: w.token });
  await call('POST', `/api/v1/tasks/${t8b}/report`, { token: h.token, body: { reason: 'Wrong person?' } });
  t(
    'cannot charge a job that has not started',
    (await call('POST', '/api/admin/tasks', { token: ADMIN, body: { task_id: t8b, action: 'confirm' } })).j?.error ===
      'bad_state'
  );
  let lastRep;
  for (let i = 0; i < 5; i++)
    lastRep = await call('POST', `/api/v1/tasks/${t8b}/report`, { token: h.token, body: { reason: 'again ' + i } });
  t('at most 5 reports per person per task', lastRep.j?.error === 'rate', JSON.stringify(lastRep.j));

  // 9. the worker cancels: only 10 h or more before the start; the job goes back to other workers
  const t9 = await post('Far ahead');
  sql(`update tasks set starts_at = '${soon(30)}' where id = '${t9}'`);
  await call('POST', `/api/v1/tasks/${t9}/accept`, { token: w.token });
  await call('POST', `/api/v1/tasks/${t9}/messages`, { token: h.token, body: { body: 'Gate code is 1234' } });
  const wv9 = await get(t9, w.token);
  t(
    'the worker is told until when they can cancel',
    Date.parse(wv9.cancel_until) === Date.parse(wv9.starts_at) - 10 * 3600e3,
    JSON.stringify(wv9)
  );
  const wc9 = await call('POST', `/api/v1/tasks/${t9}/cancel`, { token: w.token });
  t(
    'worker cancels 30 h before: open again, card still held',
    wc9.j?.task?.status === 'open' && wc9.j.task.pay_status === 'authorized' && !wc9.j.task.address,
    JSON.stringify(wc9.j)
  );
  const cv9 = await get(t9);
  t('the customer is told the helper cancelled', cv9.status === 'open' && cv9.helper_cancelled === true);
  t(
    "the job is not in that worker's feed any more",
    !(await call('GET', '/api/v1/worker/feed', { token: w.token })).j.tasks.some(x => x.id === t9)
  );
  t(
    'and they cannot take it again',
    (await call('POST', `/api/v1/tasks/${t9}/accept`, { token: w.token })).j?.error === 'dropped'
  );
  t('nor read its chat', (await call('GET', `/api/v1/tasks/${t9}/messages`, { token: w.token })).s === 403);
  // a second worker takes it: they do not see the chat with the first one
  await call('POST', '/api/email/send', { body: { email: 'kit@example.com' } });
  await call('POST', '/api/email/check', { body: { email: 'kit@example.com', code: '123456' } });
  const reg2 = await call('POST', '/api/register', {
    body: {
      ...JSON.parse(JSON.stringify(regBody)),
      name_en: 'CHAN Kit',
      phone: '+85262220002',
      email: 'kit@example.com'
    }
  });
  await call('POST', '/api/admin/status', { token: ADMIN, body: { ref: reg2.j.ref, status: 'verified' } });
  const k = await login('kit@example.com');
  t(
    'another matching worker sees it in their feed',
    (await call('GET', '/api/v1/worker/feed', { token: k.token })).j.tasks.some(x => x.id === t9),
    JSON.stringify(reg2.j)
  );
  await call('POST', `/api/v1/tasks/${t9}/accept`, { token: k.token });
  await call('POST', `/api/v1/tasks/${t9}/messages`, { token: k.token, body: { body: 'Hi, I am Kit' } });
  const km = (await call('GET', `/api/v1/tasks/${t9}/messages`, { token: k.token })).j.messages;
  const hm = (await call('GET', `/api/v1/tasks/${t9}/messages`, { token: h.token })).j.messages;
  t(
    'the new worker sees only the chat since they accepted; the customer sees all',
    km.length === 1 && km[0].body === 'Hi, I am Kit' && hm.length === 2,
    JSON.stringify([km, hm])
  );
  t('helper_cancelled is not shown once a new helper accepted', !('helper_cancelled' in (await get(t9))));
  const t10 = await post('Tomorrow morning');
  sql(`update tasks set starts_at = '${soon(9)}' where id = '${t10}'`);
  await call('POST', `/api/v1/tasks/${t10}/accept`, { token: k.token });
  t(
    'less than 10 h before the start: the worker cannot cancel',
    (await call('POST', `/api/v1/tasks/${t10}/cancel`, { token: k.token })).j?.error === 'too_late' &&
      (await get(t10)).status === 'accepted'
  );
  t(
    'the customer still can (before the start)',
    (await call('POST', `/api/v1/tasks/${t10}/cancel`, { token: h.token })).j?.task?.status === 'cancelled'
  );

  // 7. tasks nobody looks at are handled when a list loads
  const t7 = await post('Nobody looks at this');
  sql(`update tasks set starts_at = '${ago(0.1)}' where id = '${t7}'`);
  const list = (await call('GET', '/api/v1/tasks', { token: h.token })).j.tasks;
  t('list load expires it too', list.find(x => x.id === t7)?.status === 'expired');
}

/* ---- assistant limits (last: they use up the day's allowance) ---- */
{
  const f = await login('aiflood@example.com');
  let last;
  for (let i = 0; i < 41; i++) last = await ask(f.token, 'hello ' + i);
  t('41st assistant turn in an hour -> rate (429)', last.s === 429 && last.j?.error === 'rate', JSON.stringify(last.j));
}
{
  const g = await login('aiday@example.com');
  let r,
    n = 0;
  do {
    r = await ask(g.token, 'hi');
    n++;
  } while (r.j?.ok && n < 40);
  t(
    'everyone together past AI_DAILY_LIMIT -> ai_busy',
    r.s === 429 && r.j?.error === 'ai_busy',
    n + ' ' + JSON.stringify(r.j)
  );
}

/* ---- CAPTCHA and the wait between codes (lib/captcha.js, lib/otp.js) ---- */
{
  const e = 'robot@example.com';
  const ask = (captcha, strict = true) =>
    call('POST', '/api/v1/auth/request-otp', { body: { email: e, captcha }, strict });
  t('no CAPTCHA token -> captcha_required', (await ask('')).j?.error === 'captcha_required');
  t('a bad CAPTCHA token -> captcha_failed', (await ask('robot-guess')).j?.error === 'captcha_failed');
  t('a good token -> code sent', (await ask('pass-once-1')).j?.ok === true);
  const again = await ask('pass-once-2');
  t('a second code to the same address right away -> too_soon (429)', again.s === 429 && again.j?.error === 'too_soon');
  t(
    'the CAPTCHA was not used up by the refused request',
    turnstile.calls.every(c => c.token !== 'pass-once-2')
  );
  await new Promise(r => setTimeout(r, 1100));
  t('after the wait it works', (await ask('pass-once-3')).j?.ok === true);
  t(
    'a CAPTCHA token works only once',
    (
      await call('POST', '/api/v1/auth/request-otp', {
        body: { email: 'other@example.com', captcha: 'pass-once-3' },
        strict: true
      })
    ).j?.error === 'captcha_failed'
  );
  t('another address is not held up by the wait', (await ask2('next@example.com')).j?.ok === true);
  t(
    'a website code does not hold up the app sign-in for the same address',
    (await call('POST', '/api/email/send', { body: { email: 'both@example.com' }, strict: true })).j?.ok === true &&
      (await ask2('both@example.com')).j?.ok === true
  );
  const h = (await call('GET', '/api/health')).j;
  t('the website and apps get the public site key', h.turnstile === '1x00000000000000000000AA', JSON.stringify(h));
  t('the CAPTCHA page for the apps is served', (await fetch(BASE + '/captcha.html')).status === 200);
}

/* ---- notifications (lib/app/push.js), sent to the Google stand-in above ---- */
{
  const wait = async (f, ms = 4000) => {
    for (let i = 0; i < ms / 100 && !f(); i++) await new Promise(r => setTimeout(r, 100));
    return f();
  };
  const to = tok => pushes.filter(p => p.token === tok);
  const n = await login('notif@example.com');
  await call('PATCH', '/api/v1/me', { token: n.token, body: { name: 'Nora Lam', phone: '61118888', c_pics: true } });
  const reg = (token, body) => call('POST', '/api/v1/push/register', { token, body });
  t('a phone token must look right', (await reg(n.token, { token: 'x', app: 'customer' })).j?.error === 'invalid');
  t(
    'the app must be customer or worker',
    (await reg(n.token, { token: 'tok-'.padEnd(40, 'c'), app: 'boss' })).j?.error === 'invalid'
  );
  const CT = 'tok-customer-'.padEnd(40, 'c'),
    WT = 'tok-worker-'.padEnd(40, 'w'),
    DEAD = 'dead-worker-'.padEnd(40, 'd');
  t('customer phone registered (Chinese)', (await reg(n.token, { token: CT, app: 'customer', lang: 'zh' })).j?.ok);
  t('worker phone registered', (await reg(w.token, { token: WT, app: 'worker', lang: 'en' })).j?.ok);
  await reg(w.token, { token: DEAD, app: 'worker', lang: 'en' }); // a phone whose app was removed
  t(
    'signing in needs a token',
    (await call('POST', '/api/v1/push/register', { body: { token: CT, app: 'customer' } })).s === 401
  );

  // a new matching job: the worker is told (what they earn, district, no address)
  const r = await call('POST', '/api/v1/tasks', {
    token: n.token,
    body: task({ title: 'Iron my shirts', district: 'Tai Po', starts_at: soon(30) })
  });
  await payNow(r.j.pay_url);
  await call('POST', `/api/v1/tasks/${r.j.task.id}/pay`, { token: n.token });
  const id = r.j.task.id;
  t(
    'new matching job: the worker gets a notification',
    await wait(() => to(WT).some(p => p.data.kind === 'new_job' && p.data.task_id === id)),
    JSON.stringify(pushes) + JSON.stringify(fcmLog)
  );
  const nj = to(WT).find(p => p.data.kind === 'new_job');
  t(
    'it says the title, district and what they earn, never the address',
    nj &&
      nj.title === 'New job: Iron my shirts' &&
      /Tai Po/.test(nj.body) &&
      /HK\$ 270/.test(nj.body) &&
      !/Flat 1/.test(nj.body),
    JSON.stringify(nj)
  );
  t(
    'a phone Google no longer knows is forgotten',
    (await wait(() => fcmLog.filter(l => l.includes('messages:send')).length >= 2)) && !to(DEAD).length
  );
  t('the customer is not told about their own job', !to(CT).some(p => p.data.kind === 'new_job'));

  // the worker accepts: the customer is told in their language (Chinese)
  await call('POST', `/api/v1/tasks/${id}/accept`, { token: w.token });
  t(
    'helper accepted: the customer is told, in Chinese',
    await wait(() => to(CT).some(p => p.data.kind === 'accepted' && p.title === 'WONG Mei Ling 接了你的任務')),
    JSON.stringify(to(CT))
  );
  // chat: a notification without the text; several quick messages do not pile up
  for (const m of ['Hello', 'Gate code 1234', 'See you'])
    await call('POST', `/api/v1/tasks/${id}/messages`, { token: w.token, body: { body: m } });
  await wait(() => to(CT).some(p => p.data.kind === 'message'));
  const msgs = to(CT).filter(p => p.data.kind === 'message');
  t(
    'a new message is notified, without its text',
    msgs.length >= 1 && !msgs.some(p => /1234|Hello/.test(p.body)),
    JSON.stringify(msgs)
  );

  // the timer
  t('the timer needs its secret', (await call('POST', '/api/cron', {})).s === 401);
  const cron = () => call('POST', '/api/cron', { headers: { authorization: 'Bearer test-cron-secret' } });
  sql(`update tasks set starts_at = '${soon(0.5)}' where id = '${id}'`);
  const c1 = await cron();
  t('timer runs', c1.j?.ok === true, JSON.stringify(c1.j));
  await cron();
  const rem = to(WT).filter(p => p.data.kind === 'reminder' && p.data.task_id === id);
  t(
    'reminder about an hour before the start, only once',
    rem.length === 1 && /starts at/.test(rem[0].title),
    JSON.stringify(rem)
  );
  sql(`update tasks set starts_at = '${ago(4)}' where id = '${id}'`);
  await cron(); // nobody opens the app: the timer moves the job on and tells the customer
  t(
    'job time over: the timer tells the customer to confirm',
    to(CT).some(p => p.data.kind === 'please_confirm' && p.data.task_id === id),
    JSON.stringify(to(CT))
  );
  t(
    'the task moved on without anyone opening it',
    (await call('GET', `/api/v1/tasks/${id}`, { token: n.token })).j.task.status === 'awaiting_confirm'
  );
  await call('POST', `/api/v1/tasks/${id}/confirm`, { token: n.token });
  t(
    'customer confirms: the worker is told what was added',
    await wait(() => to(WT).some(p => p.data.kind === 'earned' && /HK\$ 270/.test(p.title))),
    JSON.stringify(to(WT))
  );
  t('the customer is not told about their own confirmation', !to(CT).some(p => p.data.kind === 'auto_confirmed'));
  await call('POST', '/api/admin/payouts', { token: ADMIN, body: { task_id: id } });
  t(
    'owner marks paid: the worker is told',
    to(WT).some(p => p.data.kind === 'paid' && /HK\$ 270/.test(p.title))
  );
  t('Google was asked for a sign-in only once (it is kept)', fcmLog.filter(l => l === 'POST /token').length === 1);

  // signing out of a phone stops its notifications
  t(
    'phone unregistered',
    (await call('POST', '/api/v1/push/unregister', { token: n.token, body: { token: CT } })).j?.ok
  );
  const before = to(CT).length;
  const r2 = await call('POST', '/api/v1/tasks', {
    token: n.token,
    body: task({ title: 'Second', district: 'Tai Po', starts_at: soon(30) })
  });
  await payNow(r2.j.pay_url);
  await call('POST', `/api/v1/tasks/${r2.j.task.id}/pay`, { token: n.token });
  await call('POST', `/api/v1/tasks/${r2.j.task.id}/accept`, { token: w.token });
  await wait(() => to(WT).some(p => p.data.task_id === r2.j.task.id));
  await cron();
  t('after unregistering, that phone gets nothing', to(CT).length === before, JSON.stringify(to(CT).slice(before)));
}

/* ---- version 19: cash or digital, several helpers, bank details (above), photos, applying in the app, Popular ideas ---- */
{
  const cfg = await call('GET', '/api/v1/config');
  t(
    'config can be read without signing in',
    cfg.j?.ok && cfg.j.max_helpers === 5 && cfg.j.worker_form === true,
    JSON.stringify(cfg.j)
  );
  const PCT = cfg.j.cash_fee_pct;
  const tp = await call('GET', '/api/v1/templates?lang=en');
  t(
    'Popular ideas need no sign-in: 6 ideas with title, category and price',
    tp.j?.templates?.length === 6 &&
      tp.j.templates.every(x => x.title && x.category && x.price_hkd >= 50 && x.hours >= 1),
    JSON.stringify(tp.j)
  );
  const sets = new Set();
  for (let i = 0; i < 6; i++) sets.add((await call('GET', '/api/v1/templates')).j.templates.map(x => x.key).join());
  t('the Popular ideas change between visits', sets.size > 1, [...sets].join(' | '));
  t(
    'Popular ideas come in Chinese too',
    (await call('GET', '/api/v1/templates?lang=zh')).j.templates.every(x => /[一-鿿]/.test(x.title)) &&
      (await call('GET', '/api/v1/templates?lang=cn')).j.templates.every(x => /[一-鿿]/.test(x.title))
  );
  t(
    'guests cannot post or ask the assistant',
    (await call('POST', '/api/v1/tasks', { body: task() })).s === 401 && (await ask(null, 'hi')).s === 401
  );

  const vc = await login('v19c@example.com');
  await call('PATCH', '/api/v1/me', {
    token: vc.token,
    body: { name: 'Vera Cheung', phone: '6333 0001', c_pics: true, pics_version: '2026-11-v3' }
  });
  const post = (o, tok = vc.token) => call('POST', '/api/v1/tasks', { token: tok, body: task(o) });
  const getT = async (id, tok = vc.token) => (await call('GET', `/api/v1/tasks/${id}`, { token: tok })).j?.task;
  t('unknown payment type refused', (await post({ pay_mode: 'bitcoin' })).j?.error === 'invalid');
  t(
    '0 or 6 helpers refused',
    (await post({ helpers: 0 })).j?.error === 'invalid' && (await post({ helpers: 6 })).j?.error === 'invalid'
  );

  // ---- cash ----
  const cash = await post({ pay_mode: 'cash', title: 'Cash job' });
  const ct = cash.j?.task?.id;
  t(
    'cash job: open at once, no payment page, nothing held',
    cash.j?.task?.status === 'open' &&
      cash.j.task.pay_mode === 'cash' &&
      cash.j.pay_url === null &&
      cash.j.task.pay_status === 'unpaid',
    JSON.stringify(cash.j)
  );
  t(
    'a cash job shows in a matching worker feed',
    (await call('GET', '/api/v1/worker/feed', { token: w.token })).j.tasks.some(
      x => x.id === ct && x.pay_mode === 'cash'
    )
  );
  // an old-style call (no pay_mode) is still digital
  const dig = await post({ title: 'Default is digital' });
  t(
    'no pay_mode means digital (card)',
    dig.j?.task?.pay_mode === 'digital' && dig.j.task.status === 'awaiting_payment' && !!dig.j.pay_url
  );
  await call('POST', `/api/v1/tasks/${dig.j.task.id}/cancel`, { token: vc.token });

  if (PCT === 0) {
    const acc = await call('POST', `/api/v1/tasks/${ct}/accept`, { token: w.token });
    t(
      'while the cash share is 0, a worker needs no balance to take a cash job',
      acc.j?.task?.status === 'accepted' && acc.j.task.earning_cents === 30000,
      JSON.stringify(acc.j)
    );
    sql(`update tasks set starts_at = '${ago(4)}' where id = '${ct}'`);
    const cf = await call('POST', `/api/v1/tasks/${ct}/confirm`, { token: vc.token });
    t(
      'cash job confirmed: completed, no card, no fee',
      cf.j?.task?.status === 'completed' && cf.j.task.pay_status === 'unpaid',
      JSON.stringify(cf.j)
    );
    const po2 = await call('GET', '/api/admin/payouts', { token: ADMIN });
    t(
      'a cash job creates no payout to the worker (they were paid in cash)',
      !po2.j.payouts.some(x => x.task_id === ct)
    );
    t(
      'the worker can rate after a cash job',
      (await call('POST', `/api/v1/tasks/${ct}/rate`, { token: vc.token, body: { stars: 5 } })).j?.ok === true
    );
  }

  // ---- several helpers, digital: one payment for all ----
  const g = await post({ helpers: 3, price_hkd: 200, title: 'Three helpers' });
  const gids = g.j?.tasks?.map(x => x.id) || [];
  t(
    'three helpers: three tasks of one group, numbered 1 to 3, one payment page',
    gids.length === 3 &&
      new Set(g.j.tasks.map(x => x.group_id)).size === 1 &&
      g.j.tasks.map(x => x.helper_no).join() === '1,2,3' &&
      g.j.tasks.every(x => x.helpers_total === 3 && x.price_cents === 20000) &&
      !!g.j.pay_url,
    JSON.stringify(g.j)
  );
  t(
    'the one payment is for all three (3 x HK$ 200)',
    decodeURIComponent(sess[g.j.pay_url.split('/').pop()].body).includes('[unit_amount]=60000')
  );
  await payNow(g.j.pay_url);
  await call('POST', `/api/v1/tasks/${gids[0]}/pay`, { token: vc.token });
  const gs = await Promise.all(gids.map(id => getT(id)));
  t(
    'after paying, all three are open and held',
    gs.every(x => x.status === 'open' && x.pay_status === 'authorized'),
    JSON.stringify(gs.map(x => [x.status, x.pay_status]))
  );
  t(
    'one job counts once toward the limit of 5 unfinished jobs',
    (await post({ title: 'Another', helpers: 2, pay_mode: 'cash' })).j?.ok === true
  );
  const a1 = await call('POST', `/api/v1/tasks/${gids[0]}/accept`, { token: w.token });
  t('a worker takes helper place 1', a1.j?.task?.status === 'accepted');
  t(
    'the same worker cannot take a second place of that job',
    (await call('POST', `/api/v1/tasks/${gids[1]}/accept`, { token: w.token })).j?.error === 'already_in_group'
  );
  t(
    'and the other places are not in their feed',
    !(await call('GET', '/api/v1/worker/feed', { token: w.token })).j.tasks.some(x => gids.includes(x.id))
  );
  const kit = await login('kit@example.com');
  t(
    'a second worker takes place 2',
    (await call('POST', `/api/v1/tasks/${gids[1]}/accept`, { token: kit.token })).j?.task?.status === 'accepted'
  );
  sql(`update tasks set starts_at = '${ago(4)}' where id in ('${gids.join("','")}')`);
  const capsBefore = caps.length;
  t(
    'confirm place 1',
    (await call('POST', `/api/v1/tasks/${gids[0]}/confirm`, { token: vc.token })).j?.task?.status === 'completed'
  );
  t('the money is not taken while another place is still pending', caps.length === capsBefore);
  t(
    'confirm place 2',
    (await call('POST', `/api/v1/tasks/${gids[1]}/confirm`, { token: vc.token })).j?.task?.status === 'completed'
  );
  const third = await getT(gids[2]); // nobody took place 3 and its start passed: it expires, and the group is settled
  t('the place nobody took expires', third.status === 'expired', JSON.stringify(third));
  const capNow = caps.slice(capsBefore);
  t(
    'the card is charged once, for the two done places only (HK$ 400)',
    capNow.length === 1 && decodeURIComponent(capNow[0].body).includes('amount_to_capture=40000'),
    JSON.stringify(capNow)
  );
  const gf = await Promise.all(gids.map(id => getT(id)));
  t(
    'done places captured, the expired one released',
    gf[0].pay_status === 'captured' && gf[1].pay_status === 'captured' && gf[2].pay_status === 'canceled',
    JSON.stringify(gf.map(x => x.pay_status))
  );
  const po3 = await call('GET', '/api/admin/payouts', { token: ADMIN });
  t(
    'each worker is owed HK$ 180 for their place',
    [gids[0], gids[1]].every(id => po3.j.payouts.find(x => x.task_id === id)?.amount_cents === 18000)
  );

  // ---- several helpers: everyone cancels -> the hold is given back once ----
  const g2 = await post({ helpers: 2, title: 'Cancel all' });
  const g2ids = g2.j.tasks.map(x => x.id);
  await payNow(g2.j.pay_url);
  await call('POST', `/api/v1/tasks/${g2ids[0]}/pay`, { token: vc.token });
  const cn0 = cancels.length;
  await call('POST', `/api/v1/tasks/${g2ids[0]}/cancel`, { token: vc.token });
  t(
    'cancelling one place keeps the hold for the other',
    cancels.length === cn0 && (await getT(g2ids[1])).status === 'open'
  );
  await call('POST', `/api/v1/tasks/${g2ids[1]}/cancel`, { token: vc.token });
  t(
    'cancelling the last place gives the whole hold back, once',
    cancels.length === cn0 + 1 && (await getT(g2ids[1])).pay_status === 'canceled'
  );
  // ---- an unpaid group is cancelled as a whole ----
  const g3 = await post({ helpers: 2, title: 'Unpaid group' });
  await call('POST', `/api/v1/tasks/${g3.j.tasks[1].id}/cancel`, { token: vc.token });
  t(
    'cancelling an unpaid group cancels every place and closes the payment page',
    (await Promise.all(g3.j.tasks.map(x => getT(x.id)))).every(x => x.status === 'cancelled') &&
      sess[g3.j.pay_url.split('/').pop()].status === 'expired'
  );

  // ---- cash with several helpers ----
  const cg = await post({ helpers: 2, pay_mode: 'cash', title: 'Cash x2' });
  t(
    'cash for two helpers: two open tasks, no payment',
    cg.j?.tasks?.length === 2 &&
      cg.j.tasks.every(x => x.status === 'open' && x.pay_mode === 'cash') &&
      cg.j.pay_url === null,
    JSON.stringify(cg.j)
  );

  // ---- reposting ----
  const rp = await post({ repost_of: ct, pay_mode: 'cash', title: 'Cash job again' });
  t('a reposted job remembers the original', rp.j?.task?.repost_of === ct, JSON.stringify(rp.j));
  t(
    "someone else's job cannot be named as the original",
    (await call('POST', '/api/v1/tasks', { token: c.token, body: task({ repost_of: ct }) })).j?.error === 'invalid'
  );

  // ---- photos ----
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    Buffer.alloc(300, 7)
  ]).toString('base64');
  const up = (tok, body) => call('POST', '/api/v1/photos', { token: tok, body });
  t('a photo needs sign-in', (await up(null, { kind: 'avatar', data: png })).s === 401);
  t(
    'text is not a photo',
    (await up(vc.token, { kind: 'avatar', data: Buffer.from('hello'.repeat(60)).toString('base64') })).j?.error ===
      'invalid_photo'
  );
  const av = (await up(vc.token, { kind: 'avatar', data: png })).j;
  t(
    'profile photo saved and shown in /me',
    !!av?.photo_id && (await call('GET', '/api/v1/me', { token: vc.token })).j.photo_id === av.photo_id,
    JSON.stringify(av)
  );
  {
    const r = await fetch(BASE + '/api/v1/photos/' + av.photo_id, { headers: { authorization: 'Bearer ' + vc.token } });
    const b = Buffer.from(await r.arrayBuffer());
    t(
      'the photo comes back as an image, byte for byte',
      r.status === 200 && r.headers.get('content-type') === 'image/png' && b.equals(Buffer.from(png, 'base64'))
    );
    t('a photo needs sign-in to view', (await fetch(BASE + '/api/v1/photos/' + av.photo_id)).status === 401);
  }
  const png2 = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    Buffer.alloc(301, 9)
  ]).toString('base64');
  const av2 = (await up(vc.token, { kind: 'avatar', data: png2 })).j;
  t(
    'a new profile photo replaces the old one',
    (await fetch(BASE + '/api/v1/photos/' + av.photo_id, { headers: { authorization: 'Bearer ' + vc.token } }))
      .status === 404 && !!av2.photo_id
  );
  const tph = [];
  for (let i = 0; i < 3; i++)
    tph.push((await up(vc.token, { kind: 'task', task_id: rp.j.task.id, data: png })).j?.photo_id);
  t('up to 3 photos on a task', tph.every(Boolean));
  t(
    'a 4th is refused',
    (await up(vc.token, { kind: 'task', task_id: rp.j.task.id, data: png })).j?.error === 'too_many_photos'
  );
  t(
    "only the task's customer can add photos",
    (await up(c.token, { kind: 'task', task_id: rp.j.task.id, data: png })).s === 403
  );
  t('task photos are listed on the task', (await getT(rp.j.task.id)).photos.length === 3);
  t(
    'a matching worker can see them while the job is open',
    (await fetch(BASE + '/api/v1/photos/' + tph[0], { headers: { authorization: 'Bearer ' + w.token } })).status === 200
  );
  t(
    'someone unrelated cannot',
    (await fetch(BASE + '/api/v1/photos/' + tph[0], { headers: { authorization: 'Bearer ' + c.token } })).status === 403
  );
  t(
    'the owner of a photo can delete it',
    (await call('DELETE', '/api/v1/photos/' + tph[2], { token: vc.token })).j?.ok === true &&
      (await getT(rp.j.task.id)).photos.length === 2
  );

  // ---- applying to be a worker inside the app ----
  const ap = await login('applicant@example.com');
  const fm = await call('GET', '/api/v1/worker/form', { token: ap.token });
  t(
    'the application form link has the applicant email filled in',
    fm.j?.url?.startsWith('https://docs.google.com/forms/') && fm.j.url.includes('entry.111=applicant%40example.com'),
    JSON.stringify(fm.j)
  );
  t(
    'before applying there is no worker record',
    (await call('GET', '/api/v1/me', { token: ap.token })).j.worker === null
  );
  const apply = body => call('POST', '/api/v1/worker/apply', { token: ap.token, body });
  const good = {
    name: 'Rahim Uddin',
    phone: '6444 0001',
    skills: ['cleaning', 'moving'],
    areas: ['Sha Tin'],
    anywhere: false,
    non_local: true,
    form_sent: true
  };
  t('apply: a skill is needed', (await apply({ ...good, skills: [] })).j?.error === 'invalid');
  t('apply: a district or anywhere is needed', (await apply({ ...good, areas: [] })).j?.error === 'invalid');
  t(
    'apply: a Hong Kong mobile number is needed',
    (await apply({ ...good, phone: '12345' })).j?.error === 'invalid_phone'
  );
  t('apply: the privacy consent is needed', (await apply(good)).j?.error === 'consent_required');
  const ok1 = await apply({ ...good, c_pics: true, pics_version: '2026-11-v3' });
  t(
    'applied: status new, from the app, mobile saved',
    ok1.j?.worker?.status === 'new' &&
      ok1.j.worker.from_app === true &&
      ok1.j.user.phone === '+85264440001' &&
      ok1.j.worker.skills.join() === 'cleaning,moving',
    JSON.stringify(ok1.j)
  );
  t(
    'ID documents are not stored: nothing like an HKID is in the answer',
    !/hkid|passport|selfie/i.test(JSON.stringify(ok1.j))
  );
  t(
    'not approved yet: no jobs',
    (await call('GET', '/api/v1/worker/feed', { token: ap.token })).j?.error === 'worker_not_active'
  );
  t(
    'bank details can be added before approval',
    (
      await call('PATCH', '/api/v1/worker/bank', {
        token: ap.token,
        body: { bank: 'BOC', holder: 'Rahim Uddin', account: '0123456789' }
      })
    ).j?.bank?.last4 === '6789'
  );
  t(
    'someone registered on the website cannot apply again',
    (await call('POST', '/api/v1/worker/apply', { token: w.token, body: { ...good, c_pics: true } })).j?.error ===
      'already_registered'
  );
  const al = await call('GET', '/api/admin/apps', { token: ADMIN });
  const mine = al.j?.apps?.find(x => x.email === 'applicant@example.com');
  t(
    'the owner sees the applicant (no documents, only the email to match the form)',
    !!mine && mine.status === 'new' && mine.non_local === true && mine.form_at,
    JSON.stringify(al.j)
  );
  t('admin apps needs the token', (await call('GET', '/api/admin/apps', { token: 'nope' })).s === 401);
  t(
    'admin apps refuses a bad reference',
    (await call('POST', '/api/admin/apps', { token: ADMIN, body: { ref: 'RB-123456', status: 'verified' } })).s === 400
  );
  t(
    'the owner approves the applicant',
    (await call('POST', '/api/admin/apps', { token: ADMIN, body: { ref: mine.ref, status: 'verified' } })).j
      ?.changed === 1
  );
  const cash2 = await post({
    pay_mode: 'cash',
    title: 'For the new worker',
    district: 'Sha Tin',
    category: 'cleaning'
  });
  t(
    'an approved applicant sees matching jobs',
    (await call('GET', '/api/v1/worker/feed', { token: ap.token })).j?.tasks?.some(x => x.id === cash2.j.task.id)
  );
  const accAp = await call('POST', `/api/v1/tasks/${cash2.j.task.id}/accept`, { token: ap.token });
  if (PCT === 0) t('and takes a cash job', accAp.j?.task?.status === 'accepted', JSON.stringify(accAp.j));
  else
    t(
      'cash share above 0: no balance, cannot take a cash job',
      accAp.j?.error === 'need_balance',
      JSON.stringify(accAp.j)
    );
}

/* ---- sign out ---- */
await call('POST', '/api/v1/auth/logout', { token: c.token });
t('token stops working after logout', (await call('GET', '/api/v1/me', { token: c.token })).s === 401);
t('unknown route -> 404', (await call('GET', '/api/v1/nothing', { token: w.token })).s === 404);
console.log(`\n${pass} passed, ${fail} failed`);
mock.close();
ai.close();
fcm.close();
turnstile.close();
process.exit(fail ? 1 : 0);
