/* Customer sign-up (#signup): name, email confirmed with a code, mobile and consent. It creates the same account the
   customer app signs in to (functions/api/signup.js), so the customer later signs in with this email and can post tasks. */
(function () {
  const form = $('#cf');
  if (!form) return;
  const val = n => ((form.elements[n] && form.elements[n].value) || '').trim(),
    on = n => !!(form.elements[n] && form.elements[n].checked),
    digits = v => v.replace(/\D/g, '');
  const wrap = n => form.querySelector(`[data-f="${n}"]`);
  function setErr(n, msg) {
    const w = wrap(n),
      e = $('#ce-' + n);
    if (!w || !e) return;
    if (msg) {
      tt(e, msg);
      e.hidden = false;
      w.classList.add('invalid');
      w.querySelectorAll('input').forEach(i => i.setAttribute('aria-invalid', 'true'));
    } else {
      e.hidden = true;
      delete e.dataset.t;
      w.classList.remove('invalid');
      w.querySelectorAll('input').forEach(i => i.removeAttribute('aria-invalid'));
    }
  }
  const RULES = {
    name: () => (val('name') ? '' : 'Enter your name.'),
    email: () => (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(val('email')) ? '' : 'Enter a valid email address.'),
    email_code: () =>
      mail.ok() ? '' : 'Confirm your email address: tap “Send code”, then enter the code from the email.',
    phone: () => (/^[5679]\d{7}$/.test(digits(val('phone'))) ? '' : 'Enter a Hong Kong mobile number with 8 digits.'),
    c_pics: () => (on('c_pics') ? '' : 'Please tick this box to continue.')
  };
  const check = n => {
    const m = RULES[n]();
    setErr(n, m);
    return !m;
  };
  const mail = emailCode({ p: 'c-', kind: 'customer', setErr, checkEmail: () => check('email') });
  function showFormErr(m) {
    const e = $('#c-form-err');
    if (m) {
      tt(e, m);
      e.hidden = false;
    } else {
      e.hidden = true;
      delete e.dataset.t;
    }
  }

  /* tidy as people type, and check a field when they leave it */
  $('#c-phone').addEventListener('input', e => {
    let d = digits(e.target.value);
    if (d.startsWith('852') && d.length > 8) d = d.slice(3);
    d = d.slice(0, 8);
    e.target.value = d.length > 4 ? d.slice(0, 4) + ' ' + d.slice(4) : d;
  });
  form.addEventListener('focusout', e => {
    const n = e.target.name;
    if (['name', 'email', 'phone'].includes(n) && (e.target.value || wrap(n).classList.contains('invalid'))) check(n);
  });
  form.addEventListener('change', e => {
    if (e.target.name === 'c_pics') check('c_pics');
  });
  form.addEventListener('input', () => showFormErr('')); // the summary error goes once the person starts fixing things
  $('#c-submit').addEventListener('mousedown', e => e.preventDefault()); // keep the focus so the button does not move under the click (see join.js)

  const ERRORS = {
    duplicate: 'This email already has a RabbitOTG account. When the app is available, sign in with it.',
    email_unconfirmed: 'Please confirm your email address again: send a new code.',
    unavailable: 'Sign-up is not available yet. Please try again later.',
    network: 'We could not reach the server. Your answers are still here. Please try again.',
    rate: 'Too many attempts. Please try again later.',
    invalid: 'Something went wrong. Please check your details and try again.'
  };
  let startedAt = Date.now(),
    busy = false;
  form.addEventListener('submit', async e => {
    e.preventDefault();
    if (busy) return;
    const bad = Object.keys(RULES).filter(n => !check(n));
    if (bad.length) {
      const w = wrap(bad[0]);
      (w.querySelector('input') || w).focus({ preventScroll: true });
      w.scrollIntoView({ block: 'center', behavior: 'smooth' });
      showFormErr('Please fix the highlighted fields.');
      return;
    }
    showFormErr('');
    const p = {
      name: val('name'),
      email: val('email').toLowerCase(),
      phone: '+852' + digits(val('phone')),
      c_pics: true,
      c_mkt: on('c_mkt'),
      lang: LANG,
      pics_version: CONFIG.picsVersion,
      elapsed_ms: Date.now() - startedAt,
      website: val('website')
    };
    const b = $('#c-submit');
    busy = true;
    b.disabled = true;
    tt(b, 'Creating your account…');
    const r = p.website ? { ok: true, preview: true } : await Store.signup(p); // a bot filled the hidden field: pretend, store nothing
    busy = false;
    b.disabled = false;
    tt(b, 'Create my account');
    if (r && r.error === 'email_unconfirmed') {
      mail.forget();
      check('email_code');
    }
    if (!r || !r.ok) {
      showFormErr(ERRORS[r && r.error] || ERRORS.invalid);
      return;
    }
    $('#signup-form-wrap').hidden = true;
    $('#signup-done').hidden = false;
    if (r.preview && Store.mode === 'preview')
      tt($('#c-done-lead'), 'This is a preview, so nothing was saved or sent.');
    else
      tt(
        $('#c-done-lead'),
        'When the RabbitOTG app is available, sign in with {email}. You will not need to fill this in again.',
        { email: p.email }
      );
    form.reset();
    mail.reset();
    $('#signup-done').focus({ preventScroll: true });
    $('#signup-card').scrollIntoView({ block: 'start', behavior: 'smooth' });
  });
  $('#c-pics-open').onclick = () => {
    fillPics($('#pd-body'));
    const d = $('#pics-dialog');
    if (d.showModal) d.showModal();
    else d.setAttribute('open', '');
  };

  /* The yellow banner shows only in preview mode, once we know the backend is not live. */
  function syncMode() {
    $('#c-preview-banner').hidden = Store.mode !== 'preview';
  }
  Store.ready.then(syncMode);
  window.signupOpen = () => {
    startedAt = Date.now();
    syncMode();
  };
  if (view === 'signup') signupOpen();
})();
