/* Confirming an email address with a 6-digit code. Used by the worker registration (field ids f-...) and the customer
   sign-up (ids c-...). Markup per form: #{p}email, #{p}email-send, #{p}code-box, #{p}email_code, #{p}email-check,
   #{p}code-hint and #{p}email-ok (see index.html). kind 'worker' or 'customer' tells the server which accounts to check
   for an existing one. setErr(name, message) shows a field error; checkEmail() validates the email field before sending. */
function emailCode({ p, kind, setErr, checkEmail }) {
  const el = id => $('#' + p + id),
    now = () => el('email').value.trim().toLowerCase(),
    digits = v => v.replace(/\D/g, '');
  let confirmed = '',
    sentTo = '', // the address confirmed with a code, and the one the last code went to
    waitUntil = 0, // no new code to sentTo before this time (the server allows one per 90 s per address)
    tick = null;
  const WAIT_MS = 90e3;
  const ERR = {
    invalid_email: 'Enter a valid email address.',
    bad_code: 'That code is not right. Check the email and try again.',
    code_expired: 'This code no longer works. Tap “Send again” for a new one.',
    duplicate:
      kind === 'customer'
        ? 'This email already has a RabbitOTG account. When the app is available, sign in with it.'
        : 'This email address is already registered. If this is a mistake, please contact us.',
    email_unavailable: 'We could not send the email right now. Please try again in a few minutes.',
    email_failed: 'We could not send the email right now. Please try again in a few minutes.',
    rate: 'Too many attempts. Please try again later.',
    too_soon: 'Please wait a moment before asking for a new code.',
    captcha_failed: 'We could not check that you are not a robot. Please try again.',
    captcha_required: 'We could not check that you are not a robot. Please try again.',
    network: 'We could not reach the server. Your answers are still here. Please try again.'
  };
  const err = e => ERR[e] || 'Something went wrong. Please check your details and try again.';
  function sync() {
    const ok = !!confirmed && confirmed === now(),
      sent = !!sentTo && sentTo === now();
    el('email-send').hidden = ok || !Store.codes;
    const left = sent ? Math.ceil((waitUntil - Date.now()) / 1000) : 0;
    el('email-send').classList.toggle('waiting', left > 0);
    el('email-send').setAttribute('aria-disabled', String(left > 0));
    if (left > 0) tt(el('email-send'), 'Send again in {n} s', { n: left });
    else tt(el('email-send'), sent ? 'Send again' : 'Send code');
    el('code-box').hidden = ok || !sent;
    el('email-ok').hidden = !ok;
    if (ok || !sent) setErr('email_code', '');
  }
  async function busy(b, f) {
    if (b.disabled) return;
    b.disabled = true;
    try {
      await f();
    } finally {
      b.disabled = false;
    }
  }
  el('email-send').onclick = e =>
    busy(e.currentTarget, async () => {
      if (!checkEmail()) return;
      const email = now();
      if (email === sentTo && Date.now() < waitUntil) return; // still counting down
      let captcha = '';
      try {
        captcha = await Captcha.token(el('email-send').parentElement);
      } catch (x) {
        setErr('email', err('captcha_failed'));
        return;
      }
      const r = await Store.sendCode(email, LANG, kind, captcha);
      if (!r || !r.ok) {
        setErr('email', err(r && r.error));
        return;
      }
      sentTo = email;
      waitUntil = Date.now() + WAIT_MS;
      clearInterval(tick);
      tick = setInterval(() => {
        if (Date.now() >= waitUntil) clearInterval(tick);
        sync();
      }, 1000);
      sync();
      el('email_code').value = '';
      tt(
        el('code-hint'),
        Store.mode === 'preview'
          ? 'Preview mode: no email is sent. Use the code 123456.'
          : 'We sent a code to {email}. It works for 10 minutes. If you cannot find it, check your spam folder.',
        { email }
      );
      el('email_code').focus();
    });
  el('email-check').onclick = e =>
    busy(e.currentTarget, async () => {
      const code = digits(el('email_code').value);
      if (code.length !== 6) {
        setErr('email_code', 'Enter the 6-digit code from the email.');
        return;
      }
      const r = await Store.checkCode(sentTo, code, kind);
      if (!r || !r.ok) {
        setErr('email_code', err(r && r.error));
        return;
      }
      confirmed = sentTo;
      sync();
    });
  el('email').addEventListener('input', sync);
  el('email_code').addEventListener('input', e => {
    e.target.value = digits(e.target.value).slice(0, 6);
  });
  el('email_code').addEventListener('keydown', e => {
    if (e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      el('email-check').click();
    }
  });
  Store.ready.then(sync);
  return {
    ok: () => !Store.codes || (!!confirmed && confirmed === now()), // the Supabase backend has no codes, so nothing to confirm there
    forget() {
      confirmed = '';
      sync();
    }, // the server said the confirmation ran out
    reset() {
      confirmed = '';
      sentTo = '';
      sync();
    } // after the form was sent
  };
}
