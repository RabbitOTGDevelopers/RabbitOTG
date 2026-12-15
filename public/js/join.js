/* Worker registration form: four steps, checked as you go, sent once through Store.register().
   The HKID number is never written to storage, the URL or the console. It is held only until the request is sent. */
(function () {
  const form = $('#jf');
  if (!form) return;
  // The option lists. Values are what the server stores (lib/validate.js checks the same lists); the English labels
  // are translation keys (js/i18n.js). [value, label, icon] for skills, [value, label] for the rest.
  const DISTRICTS = [
    'Central and Western',
    'Wan Chai',
    'Eastern',
    'Southern',
    'Yau Tsim Mong',
    'Sham Shui Po',
    'Kowloon City',
    'Wong Tai Sin',
    'Kwun Tong',
    'Kwai Tsing',
    'Tsuen Wan',
    'Tuen Mun',
    'Yuen Long',
    'North',
    'Tai Po',
    'Sha Tin',
    'Sai Kung',
    'Islands'
  ];
  const SKILLS = [
    ['events', 'Events and parties', 'balloon'],
    ['photo', 'Photography and video', 'camera'],
    ['cleaning', 'Cleaning', 'sparkle'],
    ['moving', 'Moving and lifting', 'box'],
    ['delivery', 'Delivery and errands', 'bike'],
    ['hospitality', 'Hospitality and catering', 'utensils'],
    ['retail', 'Retail assistance', 'bag'],
    ['home', 'Home assistance', 'home'],
    ['elder', 'Elderly care', 'user'],
    ['tutor', 'Tutoring', 'list'],
    ['other', 'Other', 'plus']
  ];
  const EXP = [
    ['none', 'No experience yet'],
    ['lt1', 'Under 1 year'],
    ['1to3', '1 to 3 years'],
    ['gt3', 'More than 3 years']
  ];
  const LANGS = [
    ['yue', 'Cantonese'],
    ['en', 'English'],
    ['cmn', 'Mandarin'],
    ['other', 'Other']
  ];
  const DAYS = [
    ['mon', 'Mon'],
    ['tue', 'Tue'],
    ['wed', 'Wed'],
    ['thu', 'Thu'],
    ['fri', 'Fri'],
    ['sat', 'Sat'],
    ['sun', 'Sun']
  ];
  const SLOTS = [
    ['am', 'Morning (7am to 12pm)'],
    ['pm', 'Afternoon (12pm to 6pm)'],
    ['eve', 'Evening (6pm to 10pm)'],
    ['night', 'Late night (10pm to 7am)']
  ];
  const HOURS = [
    ['lt10', 'Under 10 hours'],
    ['10to20', '10 to 20 hours'],
    ['20to30', '20 to 30 hours'],
    ['gt30', 'More than 30 hours']
  ];
  const FROM = [
    ['now', 'Right away'],
    ['2w', 'Within 2 weeks'],
    ['1m', 'Within 1 month'],
    ['later', 'Later']
  ];
  const MONTHS = [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December'
  ];
  const STEP_TITLES = ['About you', 'Your work', 'Your availability', 'Safety and consent'];
  // value -> English label, for the review step.
  const label = {};
  [...SKILLS, ...EXP, ...LANGS, ...DAYS, ...SLOTS, ...HOURS, ...FROM].forEach(x => (label[x[0]] = x[1]));

  /* ---------- build the option lists ---------- */
  // ---------- building the form controls ----------
  const mk = (tag, cls, parent) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (parent) parent.appendChild(e);
    return e;
  };
  function option(sel, value, en) {
    const o = mk('option', '', sel);
    o.value = value;
    tt(o, en);
    return o;
  }
  function selectList(id, placeholder, items) {
    const s = $(id);
    option(s, '', placeholder);
    items.forEach(([v, t]) => option(s, v, t));
  }
  selectList(
    '#f-district',
    'Choose your district',
    DISTRICTS.map(d => [d, d])
  );
  selectList('#f-hours', 'Choose', HOURS);
  selectList('#f-from', 'Choose', FROM);
  (function dob() {
    const d = $('#f-dob_d'),
      m = $('#f-dob_m'),
      y = $('#f-dob_y'),
      now = new Date().getFullYear();
    option(d, '', 'Day');
    for (let i = 1; i <= 31; i++) {
      const o = mk('option', '', d);
      o.value = i;
      o.textContent = i;
    }
    option(m, '', 'Month');
    MONTHS.forEach((t, i) => option(m, i + 1, t));
    option(y, '', 'Year');
    for (let i = now - 16; i >= now - 90; i--) {
      const o = mk('option', '', y);
      o.value = i;
      o.textContent = i;
    }
  })();
  // One choice control: a card (skills), radio (experience) or pill (languages, days, times, areas).
  function choice(parent, kind, name, value, en, icon) {
    const l = mk('label', kind === 'card' ? 'card' : kind === 'radio' ? 'radio' : 'pill', parent),
      i = mk('input', '', l);
    i.type = kind === 'radio' ? 'radio' : 'checkbox';
    i.name = name;
    i.value = value;
    const s = mk('span', kind === 'card' ? 'card-in' : 'pill-in', l);
    if (icon) s.insertAdjacentHTML('beforeend', `<svg class="ico" aria-hidden="true"><use href="#i-${icon}"/></svg>`);
    tt(mk('span', '', s), en);
    return i;
  }
  SKILLS.forEach(([v, t, ic]) => choice($('#skills-list'), 'card', 'skills', v, t, ic));
  EXP.forEach(([v, t]) => choice($('#exp-list'), 'radio', 'experience', v, t));
  LANGS.forEach(([v, t]) => choice($('#lang-list'), 'pill', 'languages', v, t));
  DAYS.forEach(([v, t]) => choice($('#days-list'), 'pill', 'days', v, t));
  SLOTS.forEach(([v, t]) => choice($('#slots-list'), 'pill', 'slots', v, t));
  DISTRICTS.forEach(d => choice($('#areas-list'), 'pill', 'areas', d, d));
  $('#f-anywhere').addEventListener('change', e => {
    $$('#areas-list input').forEach(i => {
      i.disabled = e.target.checked;
      if (e.target.checked) i.checked = false;
    });
    $('#areas-list').classList.toggle('off', e.target.checked);
  });

  /* ---------- values and rules ---------- */
  // Reading the form: a field's trimmed value, the ticked values of a group, whether a box is ticked, digits only.
  const val = n => ((form.elements[n] && form.elements[n].value) || '').trim();
  const checked = n => [...form.querySelectorAll(`input[name="${n}"]:checked`)].map(i => i.value);
  const on = n => !!(form.elements[n] && form.elements[n].checked);
  const digits = v => v.replace(/\D/g, '');

  /* HKID: 1 or 2 letters, 6 digits, check digit (0-9 or A). Valid when the weighted sum is a multiple of 11. */
  function hkid(raw) {
    const v = raw.toUpperCase().replace(/[\s()\-]/g, ''),
      m = v.match(/^([A-Z]{1,2})(\d{6})([0-9A])$/);
    if (!m) return null;
    const L = m[1].split('').map(c => c.charCodeAt(0) - 55),
      letters = L.length === 1 ? [36, L[0]] : L;
    const nums = m[2].split('').map(Number);
    let sum = letters[0] * 9 + letters[1] * 8;
    nums.forEach((d, i) => (sum += d * (7 - i)));
    sum += m[3] === 'A' ? 10 : +m[3];
    return sum % 11 === 0 ? v : 'bad';
  }
  window.__hkid = hkid; // exposed for tests only; it holds no data
  const mobile = v => /^[5679]\d{7}$/.test(digits(v));
  /* FPS: an FPS ID (7 or 9 digits), a Hong Kong mobile number or an email. Same rules as normFps in lib/validate.js. */
  function fps(raw) {
    const v = raw.trim();
    if (v.includes('@')) return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) ? v.toLowerCase() : null;
    if (/[^\d\s()+\-]/.test(v)) return null;
    const d = digits(v),
      m = d.match(/^(?:852)?([5679]\d{7})$/);
    return m ? '+852' + m[1] : /^\d{7}$|^\d{9}$/.test(d) ? d : null;
  }
  const emailOk = v => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);
  // Date of birth from the three selects as YYYY-MM-DD, or null when incomplete or impossible (31 February).
  function dobIso() {
    const d = +val('dob_d'),
      m = +val('dob_m'),
      y = +val('dob_y');
    if (!d || !m || !y) return null;
    const t = new Date(y, m - 1, d);
    return t.getFullYear() === y && t.getMonth() === m - 1 && t.getDate() === d
      ? `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
      : null;
  }
  function age(iso) {
    const b = new Date(iso),
      n = new Date();
    let a = n.getFullYear() - b.getFullYear();
    if (n < new Date(n.getFullYear(), b.getMonth(), b.getDate())) a--;
    return a;
  }

  /* Each rule returns '' when fine, or the English message (translated when shown). */
  // One rule per field: '' when fine, otherwise the English error message (shown translated). The server repeats
  // every rule in lib/validate.js, so changing one here means changing it there too.
  const RULES = {
    name_en: () =>
      /^[A-Za-z][A-Za-z .,'\-]{1,59}$/.test(val('name_en')) ? '' : 'Enter your name in English letters, as on your ID.',
    hkid: () => {
      if (!val('hkid').trim()) return '';
      const r = hkid(val('hkid'));
      return r === null
        ? 'Enter a valid HKID number, like A123456(7).'
        : r === 'bad'
          ? 'This HKID number does not look right. Check the last digit.'
          : '';
    },
    dob: () => {
      const i = dobIso();
      return !i
        ? 'Choose your date of birth.'
        : age(i) < 18
          ? 'You must be 18 or older to register.'
          : age(i) > 90
            ? 'Choose your date of birth.'
            : '';
    },
    phone: () => (mobile(val('phone')) ? '' : 'Enter a Hong Kong mobile number with 8 digits.'),
    email: () => (emailOk(val('email')) ? '' : 'Enter a valid email address.'),
    email_code: () =>
      mail.ok() ? '' : 'Confirm your email address: tap “Send code”, then enter the code from the email.',
    district: () => (val('district') ? '' : 'Choose your district.'),
    skills: () => (checked('skills').length ? '' : 'Choose at least one type of work.'),
    experience: () => (checked('experience').length ? '' : 'Choose your experience.'),
    languages: () => (checked('languages').length ? '' : 'Choose at least one language.'),
    days: () => (checked('days').length ? '' : 'Choose at least one day.'),
    slots: () => (checked('slots').length ? '' : 'Choose at least one time of day.'),
    hours: () => (val('hours') ? '' : 'Choose your weekly hours.'),
    from: () => (val('from') ? '' : 'Choose when you can start.'),
    areas: () =>
      on('anywhere') || checked('areas').length ? '' : 'Choose at least one district, or tick “Anywhere in Hong Kong”.',
    fps: () =>
      !val('fps') || fps(val('fps'))
        ? ''
        : 'Enter an FPS ID (7 or 9 digits), a Hong Kong mobile number or an email, or leave it empty.',
    rate: () => {
      const r = val('rate');
      return !r || (/^\d+$/.test(r) && +r >= 1 && +r <= 2000)
        ? ''
        : 'Enter a rate between 1 and 2000, or leave it empty.';
    },
    em_name: () => (val('em_name').length >= 2 ? '' : 'Enter your emergency contact name.'),
    em_phone: () =>
      !mobile(val('em_phone'))
        ? 'Enter a Hong Kong mobile number with 8 digits.'
        : digits(val('em_phone')) === digits(val('phone'))
          ? 'Use a different number from your own.'
          : '',
    c_work: () => (on('c_work') ? '' : 'Please tick this box to continue.'),
    c_true: () => (on('c_true') ? '' : 'Please tick this box to continue.'),
    c_pics: () => (on('c_pics') ? '' : 'Please tick this box to continue.')
  };
  const STEP_FIELDS = [
    ['name_en', 'hkid', 'dob', 'phone', 'email', 'email_code', 'district'],
    ['skills', 'experience', 'languages'],
    ['days', 'slots', 'hours', 'from', 'areas', 'rate', 'fps'],
    ['em_name', 'em_phone', 'c_work', 'c_true', 'c_pics']
  ];

  function wrap(n) {
    return form.querySelector(`[data-f="${n}"]`);
  }
  // Shows or clears one field's error (red border, message, aria-invalid for screen readers).
  function setErr(n, msg) {
    const w = wrap(n),
      e = $('#e-' + n);
    if (!w || !e) return;
    if (msg) {
      tt(e, msg);
      e.hidden = false;
      w.classList.add('invalid');
      w.querySelectorAll('input,select,textarea').forEach(i => i.setAttribute('aria-invalid', 'true'));
    } else {
      e.hidden = true;
      delete e.dataset.t;
      w.classList.remove('invalid');
      w.querySelectorAll('input,select,textarea').forEach(i => i.removeAttribute('aria-invalid'));
    }
  }
  // Checks one field and shows the result; true when fine.
  function check(n) {
    const m = RULES[n]();
    setErr(n, m);
    return !m;
  }
  // Checks every field of step s (0-3); focuses and scrolls to the first problem.
  function checkStep(s) {
    let first = null;
    STEP_FIELDS[s].forEach(n => {
      if (!check(n) && !first) first = n;
    });
    if (first) {
      const w = wrap(first);
      const c = w.querySelector('input,select,textarea');
      (c || w).focus({ preventScroll: true });
      w.scrollIntoView({ block: 'center', behavior: 'smooth' });
      showFormErr('Please fix the highlighted fields.');
      return false;
    }
    showFormErr('');
    return true;
  }
  function showFormErr(m) {
    const e = $('#form-err');
    if (m) {
      tt(e, m);
      e.hidden = false;
    } else {
      e.hidden = true;
      delete e.dataset.t;
    }
  }

  /* ---------- inputs: tidy as people type ---------- */
  $('#f-hkid').addEventListener('input', e => {
    e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9()\s]/g, '');
  });
  // Mobile numbers are shown as 9123 4567 while typing; a +852 prefix is removed.
  const grp = v => {
    let d = digits(v);
    if (d.startsWith('852') && d.length > 8) d = d.slice(3);
    d = d.slice(0, 8);
    return d.length > 4 ? d.slice(0, 4) + ' ' + d.slice(4) : d;
  };
  ['phone', 'em_phone'].forEach(n =>
    $('#f-' + n).addEventListener('input', e => {
      e.target.value = grp(e.target.value);
    })
  );
  $('#f-bio').addEventListener('input', e => {
    $('#bio-n').textContent = e.target.value.length;
  });
  form.addEventListener('focusout', e => {
    const n = e.target.name,
      f = n && n.replace(/_[dmy]$/, '') === 'dob' ? 'dob' : n;
    if (
      f &&
      f !== 'email_code' &&
      RULES[f] &&
      wrap(f) &&
      wrap(f).dataset.touched !== '0' &&
      e.target.value !== undefined &&
      e.target.type !== 'checkbox' &&
      e.target.type !== 'radio'
    ) {
      if (e.target.value || wrap(f).classList.contains('invalid')) check(f);
    }
  });
  form.addEventListener('change', e => {
    const n = e.target.name,
      f = n && n.replace(/_[dmy]$/, '') === 'dob' ? 'dob' : n;
    if (
      f &&
      f !== 'email_code' &&
      RULES[f] &&
      (wrap(f).classList.contains('invalid') || e.target.type === 'checkbox' || e.target.type === 'radio')
    )
      check(f);
  });

  /* ---------- email code: the address must be confirmed before step 1 can continue (js/emailcode.js) ---------- */
  const mail = emailCode({ p: 'f-', kind: 'worker', setErr, checkEmail: () => check('email') });

  /* ---------- steps ---------- */
  let cur = 0,
    startedAt = Date.now(),
    busy = false;
  function maskHkid(v) {
    return v.length >= 4 ? v.slice(0, 4) + '***(*)' : '***';
  }
  const list = arr => arr.map(x => T(label[x] || x)).join(LANG === 'en' ? ', ' : '、');
  // Step 4's summary of the earlier answers, each with an Edit link back to its step. The HKID is masked.
  function review() {
    const r = $('#review');
    if (!r) return;
    const rows = [
      ['Name', val('name_en') + (val('name_zh') ? ' (' + val('name_zh') + ')' : ''), 0],
      ['HKID number', val('hkid').trim() ? maskHkid((hkid(val('hkid')) || '').toString()) : T('Not provided'), 0],
      ['Date of birth', dobIso() || '', 0],
      ['Mobile number', '+852 ' + grp(val('phone')), 0],
      ['Email address', val('email'), 0],
      ['District of residence', T(val('district')), 0],
      ['Work', list(checked('skills')), 1],
      ['Languages', list(checked('languages')), 1],
      ['Availability', list(checked('days')) + ' · ' + list(checked('slots')), 2],
      ['FPS for payment', val('fps') ? fps(val('fps')) : T('Not provided'), 2]
    ];
    r.innerHTML =
      `<h3>${X('Check your details')}</h3><dl>` +
      rows
        .map(
          ([k, v, s]) =>
            `<div><dt>${X(k)}</dt><dd>${esc(v)}</dd><button type="button" class="linkbtn" data-goto="${s}">${X('Edit')}</button></div>`
        )
        .join('') +
      '</dl>';
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-goto]');
    if (b && form.contains(b)) {
      e.preventDefault();
      go(+b.dataset.goto);
    }
  });
  // Shows step n (0-3), updates the progress bar and button text, and moves focus to the step heading.
  function go(n) {
    cur = n;
    form.querySelectorAll('.fstep').forEach((s, i) => (s.hidden = i !== n));
    $('#st-n').textContent = n + 1;
    tt($('#st-t'), STEP_TITLES[n]);
    $('#st-fill').style.width = ((n + 1) / 4) * 100 + '%';
    $('.stepper-bar').setAttribute('aria-valuenow', n + 1);
    $('#f-back').hidden = n === 0;
    tt($('#f-next'), n === 3 ? 'Submit registration' : 'Continue');
    if (n === 3) review();
    showFormErr('');
    const h = form.querySelector(`.fstep[data-step="${n + 1}"] .fstep-h`);
    if (h) h.focus({ preventScroll: true });
    $('#join-card').scrollIntoView({
      block: 'start',
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
    });
  }
  // Pressing Back or Continue must not take the focus first: leaving a field re-checks it, and an error message disappearing
  // would move the button before the click lands, so the first click was lost. The click itself checks every field.
  ['#f-back', '#f-next'].forEach(s => $(s).addEventListener('mousedown', e => e.preventDefault()));
  $('#f-back').onclick = () => {
    if (cur > 0 && !busy) go(cur - 1);
  };
  $('#f-next').onclick = () => {
    if (busy) return;
    if (!checkStep(cur)) return;
    cur < 3 ? go(cur + 1) : submit();
  };
  form.addEventListener('keydown', e => {
    if (
      e.key === 'Enter' &&
      e.target.tagName === 'INPUT' &&
      e.target.type !== 'checkbox' &&
      e.target.type !== 'radio'
    ) {
      e.preventDefault();
      $('#f-next').click();
    }
  });

  /* ---------- send ---------- */
  // The data sent to /api/register (functions/api/register.js). Field names match lib/validate.js.
  function payload() {
    return {
      name_en: val('name_en'),
      name_zh: val('name_zh'),
      hkid: val('hkid').trim() ? hkid(val('hkid')) : null,
      dob: dobIso(),
      phone: '+852' + digits(val('phone')),
      whatsapp: on('whatsapp'),
      email: val('email').toLowerCase(),
      district: val('district'),
      skills: checked('skills'),
      experience: checked('experience')[0],
      languages: checked('languages'),
      bio: val('bio'),
      days: checked('days'),
      slots: checked('slots'),
      hours_per_week: val('hours'),
      available_from: val('from'),
      anywhere: on('anywhere'),
      areas: on('anywhere') ? [] : checked('areas'),
      rate: val('rate') ? +val('rate') : null,
      em_name: val('em_name'),
      em_phone: '+852' + digits(val('em_phone')),
      fps: val('fps') ? fps(val('fps')) : null,
      c_work: on('c_work'),
      c_true: on('c_true'),
      c_pics: on('c_pics'),
      c_mkt: on('c_mkt'),
      ui_lang: LANG,
      pics_version: CONFIG.picsVersion,
      elapsed_ms: Date.now() - startedAt,
      website: val('website')
    };
  }
  const ERRORS = {
    duplicate:
      'This HKID number, mobile number or email address is already registered. If this is a mistake, please contact us.',
    email_unconfirmed: 'Please confirm your email address again: send a new code on the first step.',
    network: 'We could not reach the server. Your answers are still here. Please try again.',
    rate: 'Too many attempts. Please try again later.',
    invalid: 'Something went wrong. Please check your details and try again.'
  };
  // Checks all four steps again, sends once, and shows the thank-you screen or the error from the server.
  async function submit() {
    if (busy) return;
    // every step again, in case someone skipped ahead
    for (let s = 0; s < 4; s++)
      if (!STEP_FIELDS[s].every(n => RULES[n]() === '')) {
        go(s);
        checkStep(s);
        return;
      }
    busy = true;
    $('#f-next').disabled = true;
    $('#f-back').disabled = true;
    tt($('#f-next'), 'Submitting…');
    const p = payload();
    let res;
    if (p.website) {
      res = { ok: true, ref: 'RB-' + Math.random().toString(36).slice(2, 8).toUpperCase(), count: null, preview: true };
    } // a bot filled the hidden field: pretend, store nothing
    else res = await Store.register(p);
    p.hkid = null;
    busy = false;
    $('#f-next').disabled = false;
    $('#f-back').disabled = false;
    tt($('#f-next'), 'Submit registration');
    if (res && res.error === 'email_unconfirmed') {
      mail.forget();
      go(0);
      check('email_code');
      showFormErr(ERRORS.email_unconfirmed);
      return;
    }
    if (!res || !res.ok) {
      showFormErr(ERRORS[res && res.error] || ERRORS.invalid);
      return;
    }
    done(res);
  }
  function shareUrl() {
    return CONFIG.shareUrl || location.href.split('#')[0] + '#join';
  }
  // Thank-you screen: reference number, live count, share links. The form is cleared.
  function done(res) {
    $('#join-form-wrap').hidden = true;
    $('#join-done').hidden = false;
    $('#done-ref').textContent = res.ref;
    const lead = $('#done-lead');
    if (res.preview && Store.mode === 'preview') tt(lead, 'This is a preview, so nothing was saved or sent.');
    else if (typeof res.count === 'number')
      tt(lead, 'Thank you. You are one of {n} workers registered so far.', { n: nf(res.count) });
    else tt(lead, 'Thank you. Your registration has been received.');
    if (typeof res.count === 'number') setCount(res.count);
    $('#share-wa').href =
      'https://wa.me/?text=' + encodeURIComponent(T('Join me as a worker on RabbitOTG: {url}', { url: shareUrl() }));
    form.reset();
    mail.reset();
    $('#bio-n').textContent = '0';
    $$('#areas-list input').forEach(i => (i.disabled = false));
    $('#areas-list').classList.remove('off');
    $('#join-done').focus({ preventScroll: true });
    $('#join-card').scrollIntoView({ block: 'start', behavior: 'smooth' });
  }
  $('#share-copy').onclick = async () => {
    const m = $('#copy-msg');
    try {
      await navigator.clipboard.writeText(shareUrl());
      tt(m, 'Link copied.');
    } catch (e) {
      tt(m, 'Copy this link: {url}', { url: shareUrl() });
    }
  };

  /* ---------- statement dialog ---------- */
  $('#pics-open').onclick = () => {
    fillPics($('#pd-body'));
    const d = $('#pics-dialog');
    if (d.showModal) d.showModal();
    else d.setAttribute('open', '');
  };
  $('#pd-close').onclick = () => {
    const d = $('#pics-dialog');
    if (d.close) d.close();
    else d.removeAttribute('open');
  };

  /* ---------- opening the page ---------- */
  /* The yellow banner shows only in preview mode, once we know the backend is not live. */
  function syncMode() {
    $('#preview-banner').hidden = Store.mode !== 'preview';
  }
  Store.ready.then(syncMode);
  /* The Partner app links here as /?email=...#join, so the worker registers with the email the app knows them by.
   It only fills the field: the address is still confirmed with a code. */
  try {
    const e = new URLSearchParams(location.search).get('email');
    if (e && !val('email')) form.elements.email.value = e.trim().slice(0, 120);
  } catch (x) {}
  window.joinOpen = function () {
    startedAt = Date.now();
    syncMode();
    if (!$('#join-done').hidden) {
      /* keep the thank-you screen until the person leaves */
    } else go(cur);
  };
  onLang(() => {
    if (cur === 3) review();
  });
  go(0);
  if (view === 'join') joinOpen();
})();
