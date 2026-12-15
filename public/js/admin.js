/* Owner admin page. The token is held for this browser tab only. Everything shown from the database is inserted as text, never as HTML. */
(() => {
  const $ = s => document.querySelector(s);
  let token = '',
    all = [];
  try {
    token = sessionStorage.getItem('rb-admin') || '';
  } catch (e) {}
  // Readable labels for the stored codes (skills, experience...). The admin page is English only.
  const L = {
    skills: {
      events: 'Events and parties',
      photo: 'Photography and video',
      cleaning: 'Cleaning',
      moving: 'Moving and lifting',
      delivery: 'Delivery and errands',
      hospitality: 'Hospitality and catering',
      retail: 'Retail assistance',
      home: 'Home assistance',
      elder: 'Elderly care',
      tutor: 'Tutoring',
      other: 'Other'
    },
    experience: { none: 'No experience yet', lt1: 'Under 1 year', '1to3': '1 to 3 years', gt3: 'More than 3 years' },
    languages: { yue: 'Cantonese', en: 'English', cmn: 'Mandarin', other: 'Other' },
    days: { mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat', sun: 'Sun' },
    slots: { am: 'Morning', pm: 'Afternoon', eve: 'Evening', night: 'Late night' },
    hours: {
      lt10: 'Under 10 h/week',
      '10to20': '10 to 20 h/week',
      '20to30': '20 to 30 h/week',
      gt30: 'Over 30 h/week'
    },
    from: { now: 'Right away', '2w': 'Within 2 weeks', '1m': 'Within 1 month', later: 'Later' }
  };
  const lab = (k, v) => (L[k] && L[k][v]) || v;
  const list = (k, a) => (a || []).map(v => lab(k, v)).join(', ');
  const fmtPhone = p => (p ? p.replace(/^\+852(\d{4})(\d{4})$/, '+852 $1 $2') : '');
  const when = iso => {
    const d = new Date(iso);
    return isNaN(d)
      ? iso
      : d.toLocaleString('en-GB', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit'
        });
  };
  // Creates an element whose text is set with textContent: database text can never become markup.
  function el(tag, text, cls) {
    const e = document.createElement(tag);
    if (text !== undefined && text !== null) e.textContent = text;
    if (cls) e.className = cls;
    return e;
  }
  function toast(m) {
    const t = $('#msg');
    t.textContent = m;
    t.hidden = false;
    clearTimeout(toast.t);
    toast.t = setTimeout(() => (t.hidden = true), 2600);
  }

  // Calls /api/admin/<path> with the token: GET without a body, POST with one.
  async function call(path, body) {
    const r = await fetch('/api/admin/' + path, {
      method: body ? 'POST' : 'GET',
      headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined
    });
    return { status: r.status, json: await r.json().catch(() => null) };
  }
  // Loads every registration (this is also the sign-in check: a wrong token gets 401, too many tries 429).
  async function load() {
    const r = await call('list');
    if (r.status === 429) {
      showLogin('Too many wrong tries. Wait 15 minutes and try again.');
      return false;
    }
    if (r.status !== 200 || !r.json || !r.json.ok) {
      showLogin(
        r.status === 401 ? 'That token is not right.' : 'The admin service is not available. Check that setup finished.'
      );
      return false;
    }
    // 'active' was merged into 'verified' (2026-11-25); db/schema.sql converts old rows, this covers any left
    all = r.json.workers.map(w => (w.status === 'active' ? { ...w, status: 'verified' } : w));
    $('#login').hidden = true;
    $('#app').hidden = false;
    $('#out').hidden = false;
    render();
    await Promise.all([loadTasks(), loadPayouts(), loadApps()]);
    return true;
  }

  /* ---------- tabs ---------- */
  function showTab(name) {
    document
      .querySelectorAll('.tabs button')
      .forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === name)));
    ['workers', 'apps', 'tasks', 'payouts'].forEach(n => ($('#pane-' + n).hidden = n !== name));
    try {
      sessionStorage.setItem('rb-admin-tab', name);
    } catch (e) {}
  }
  document.querySelectorAll('.tabs button').forEach(b => (b.onclick = () => showTab(b.dataset.tab)));

  /* ---------- tasks (GET/POST /api/admin/tasks) ---------- */
  let tasks = [];
  const STATUS = {
    awaiting_payment: ['Waiting for payment', 'wait'],
    open: ['Finding a worker', ''],
    accepted: ['Accepted', ''],
    in_progress: ['In progress', ''],
    awaiting_confirm: ['Waiting for customer to confirm', 'wait'],
    completed: ['Completed', 'ok'],
    cancelled: ['Cancelled', ''],
    expired: ['Expired', '']
  };
  const RESOLUTION = {
    confirmed: 'You charged the customer and the worker is owed',
    released: 'You released the money to the customer',
    dismissed: 'You dismissed the report; the job carried on',
    worker_cancelled: 'Closed because the worker cancelled'
  };
  const hkd = c => 'HK$ ' + (c / 100).toLocaleString('en-US', { maximumFractionDigits: 2 });
  const pill = (text, cls) => el('span', text, 'pill' + (cls ? ' ' + cls : ''));
  const person = (name, phone, email) => {
    const d = el('div', name || '-');
    if (phone) d.append(el('span', fmtPhone(phone), 'sub'));
    if (email) d.append(el('span', email, 'sub'));
    return d;
  };
  async function loadTasks() {
    const r = await call('tasks');
    if (!r.json || !r.json.ok) return toast('Could not load the tasks');
    tasks = r.json.tasks;
    renderTasks();
  }
  // The decision cards (red) for tasks with an open problem report, then the table of all tasks.
  function renderTasks() {
    const hot = tasks.filter(t => t.needs_decision);
    $('#hotcount').textContent = hot.length;
    $('#hotcount').hidden = !hot.length;
    document.title = (hot.length ? '(' + hot.length + ') ' : '') + 'RabbitOTG admin';
    const ban = $('#hotbanner');
    ban.hidden = !hot.length;
    ban.textContent = '';
    if (hot.length) {
      ban.append(
        hot.length === 1 ? '1 task needs your decision' : hot.length + ' tasks need your decision',
        el(
          'span',
          "A problem was reported, so the customer's money stays held and nothing is charged automatically. Decide before the card hold ends, or the money can no longer be collected."
        )
      );
    }
    const box = $('#hotcards');
    box.textContent = '';
    hot.forEach(t => box.append(hotCard(t)));

    const fs = $('#ts').value,
      rows = tasks.filter(t => !fs || t.status === fs);
    $('#tshown').textContent = 'Showing ' + rows.length + ' of ' + tasks.length + ' (the latest 200)';
    $('#tempty').hidden = tasks.length > 0;
    const tb = $('#trows');
    tb.textContent = '';
    rows.forEach(t => {
      const tr = el('tr', null, t.needs_decision ? 'hotrow' : '');
      const task = el('td', t.title);
      task.append(
        el(
          'span',
          t.id +
            ' · ' +
            t.category +
            ' · ' +
            t.district +
            (t.pay_mode === 'cash' ? ' · CASH' : '') +
            (t.helpers_total > 1 ? ' · helper ' + t.helper_no + ' of ' + t.helpers_total : ''),
          'sub'
        )
      );
      const st = el('td');
      const [lab, cls] = STATUS[t.status] || [t.status, ''];
      st.append(t.needs_decision ? pill('Problem reported', 'red') : pill(lab, cls));
      if (t.needs_decision) st.append(el('span', lab, 'sub'));
      const start = el('td', when(t.starts_at));
      start.append(el('span', t.hours + ' h, until ' + when(t.end_at), 'sub'));
      const notes = el('td');
      if (t.reports.length) notes.append(el('span', t.reports.length + ' report(s)', t.needs_decision ? 'urgent' : ''));
      if (t.resolution && t.reports.length) notes.append(el('span', RESOLUTION[t.resolution] || t.resolution, 'sub'));
      t.dropouts.forEach(d => notes.append(el('span', (d.name || 'A worker') + ' cancelled ' + when(d.at), 'sub')));
      if (t.auto_confirm_at) notes.append(el('span', 'Confirms by itself ' + when(t.auto_confirm_at), 'sub'));
      tr.append(el('td', when(t.created_at)), task, start, st, el('td', hkd(t.price_cents)), el('td'), el('td'), notes);
      tr.children[5].append(person(t.customer_name, t.customer_phone, t.customer_email));
      tr.children[6].append(t.worker_email ? person(t.worker_name, t.worker_phone, t.worker_email) : el('span', '-'));
      if (t.needs_decision) {
        tr.style.cursor = 'pointer';
        tr.title = 'Decide this task at the top of the page';
        tr.onclick = () => document.getElementById('hot-' + t.id)?.scrollIntoView({ behavior: 'smooth' });
      }
      tb.append(tr);
    });
  }
  function hotCard(t) {
    const c = el('article', null, 'hot');
    c.id = 'hot-' + t.id;
    c.append(el('span', 'PROBLEM REPORTED: YOUR DECISION NEEDED', 'flag'), el('h3', t.title));
    c.append(el('p', t.id + ' · ' + (STATUS[t.status] || [t.status])[0] + ' · ' + hkd(t.price_cents), 'mute'));
    const f = el('div', null, 'facts'),
      fact = (k, v) => {
        const d = el('div');
        d.append(el('b', k), v instanceof Node ? v : el('span', v));
        f.append(d);
        return d;
      };
    fact('Customer', person(t.customer_name, t.customer_phone, t.customer_email));
    fact('Worker', person(t.worker_name, t.worker_phone, t.worker_email));
    fact('Job time', when(t.starts_at) + ' to ' + when(t.end_at) + ' (' + t.district + ')');
    const left = t.hold_until ? Date.parse(t.hold_until) - Date.now() : null;
    const hold = fact(
      'Card hold ends',
      t.hold_until ? when(t.hold_until) : 'About 7 days after the customer paid (' + when(t.created_at) + ')'
    );
    if (left !== null && left < 48 * 3600e3) hold.lastChild.className = 'urgent';
    c.append(f);
    t.reports.forEach(p => {
      const r = el('div', null, 'report');
      r.append(
        el(
          'b',
          (p.role === 'worker' ? 'Worker' : 'Customer') + ' reported, ' + when(p.at) + (p.closed_at ? ' (closed)' : '')
        ),
        p.reason
      );
      c.append(r);
    });
    const d = el('div', null, 'decide');
    const act = async (action, question) => {
      if (!confirm(question)) return;
      const r = await call('tasks', { task_id: t.id, action });
      if (r.json && r.json.ok) toast('Done');
      else
        toast(
          r.json && r.json.error === 'payment_failed'
            ? 'Stripe refused. The card hold may have ended. Check the payment in Stripe.'
            : 'Could not do that (' + ((r.json && r.json.error) || r.status) + '). Refresh and try again.'
        );
      await Promise.all([loadTasks(), loadPayouts()]);
    };
    if (t.status === 'in_progress' || t.status === 'awaiting_confirm') {
      const b = el('button', 'Charge customer & pay worker', 'pri');
      b.onclick = () =>
        act(
          'confirm',
          'Charge the customer ' +
            hkd(t.price_cents) +
            ' from the held money and owe the worker? This cannot be undone here.'
        );
      d.append(b);
    }
    const rel = el('button', 'Release money to customer (cancel task)', 'danger');
    rel.onclick = () =>
      act(
        'release',
        'Give the held ' + hkd(t.price_cents) + ' back to the customer and cancel the task? The worker gets nothing.'
      );
    const dis = el('button', 'Dismiss report (job carries on)', 'ghost');
    dis.onclick = () =>
      act(
        'dismiss',
        'Close the report and let the job carry on as normal? If the job is over and the customer has not confirmed, it may be charged automatically right away.'
      );
    d.append(rel, dis);
    if (t.status === 'accepted')
      c.append(
        el('p', 'The job has not started yet, so it cannot be charged. Release it, or dismiss the report.', 'mute')
      );
    c.append(d);
    return c;
  }
  $('#ts').onchange = renderTasks;
  $('#trefresh').onclick = async () => {
    await loadTasks();
    toast('Refreshed');
  };

  /* ---------- applicants from the Partner app (GET/POST /api/admin/apps) ---------- */
  let apps = [];
  async function loadApps() {
    const r = await call('apps');
    if (!r.json || !r.json.ok) return toast('Could not load the applicants');
    apps = r.json.apps;
    const waiting = apps.filter(a => a.status === 'new' || a.status === 'contacted').length;
    $('#appcount').textContent = waiting;
    $('#appcount').hidden = !waiting;
    $('#aempty').hidden = apps.length > 0;
    const tb = $('#arows');
    tb.textContent = '';
    apps.forEach(a => {
      const tr = el('tr');
      const act = el('td');
      [
        ['Approve', 'verified', 'pri'],
        ['Contacted', 'contacted', 'ghost'],
        ['Reject', 'rejected', 'ghost']
      ].forEach(([label, status, cls]) => {
        if (a.status === status) return;
        const b = el('button', label, cls);
        b.onclick = async () => {
          if (status === 'verified' && !confirm('Approve ' + a.name + '? They will see and take jobs.')) return;
          const r2 = await call('apps', { ref: a.ref, status });
          toast(r2.json && r2.json.ok ? 'Saved' : 'Could not save');
          await loadApps();
        };
        act.append(b);
      });
      const work = (a.skills.join(', ') || '-') + ' / ' + (a.anywhere ? 'anywhere' : a.areas.join(', ') || '-');
      tr.append(
        el('td', when(a.created_at)),
        el('td', a.ref),
        el('td', a.name + (a.non_local ? ' (non-local)' : '')),
        el('td', a.phone || ''),
        el('td', a.email),
        el('td', work),
        el('td', a.form_at ? when(a.form_at) : 'Not yet'),
        el('td', a.status),
        act
      );
      tb.append(tr);
    });
  }
  $('#arefresh').onclick = async () => {
    await loadApps();
    toast('Refreshed');
  };

  /* ---------- payouts (GET/POST /api/admin/payouts) ---------- */
  let payouts = [];
  async function loadPayouts() {
    const r = await call('payouts');
    if (!r.json || !r.json.ok) return toast('Could not load the payouts');
    payouts = r.json.payouts;
    const owed = r.json.owed_cents;
    $('#owedcount').textContent = hkd(owed);
    $('#owedcount').hidden = !owed;
    const tiles = $('#ptiles');
    tiles.textContent = '';
    [
      [hkd(owed), 'Owed now'],
      [payouts.filter(p => p.status === 'owed').length, 'Jobs to pay'],
      [hkd(payouts.filter(p => p.status === 'paid').reduce((s, p) => s + p.amount_cents, 0)), 'Paid so far']
    ].forEach(([v, n]) => {
      const t = el('div', null, 'tile');
      t.append(el('b', v), el('span', n));
      tiles.append(t);
    });
    $('#pempty').hidden = payouts.length > 0;
    const tb = $('#prows');
    tb.textContent = '';
    // owed first, oldest first among them, then paid
    [...payouts]
      .sort((a, b) =>
        a.status === b.status
          ? a.status === 'owed'
            ? a.created_at.localeCompare(b.created_at)
            : 0
          : a.status === 'owed'
            ? -1
            : 1
      )
      .forEach(p => {
        const tr = el('tr');
        const w = person(p.name, p.phone, p.email);
        if (p.ref) w.append(el('span', p.ref, 'sub'));
        const st = el('td');
        st.append(p.status === 'paid' ? pill('Paid', 'ok') : pill('Owed', 'wait'));
        if (p.paid_at) st.append(el('span', when(p.paid_at), 'sub'));
        const a = el('td'); // not .row-actions: a flex cell would break the table's row lines
        if (p.status === 'owed') {
          const b = el('button', 'Mark paid', 'pri');
          b.onclick = async () => {
            if (!p.fps && !confirm('This worker has no bank details yet. Mark as paid anyway?')) return;
            if (
              !confirm(
                'Have you sent ' +
                  hkd(p.amount_cents) +
                  ' to ' +
                  (p.name || 'the worker') +
                  (p.fps ? ' (' + p.fps + ')' : '') +
                  '?'
              )
            )
              return;
            const r = await call('payouts', { task_id: p.task_id });
            toast(r.json && r.json.ok ? 'Marked paid' : 'Could not mark it paid');
            await loadPayouts();
          };
          a.append(b);
        }
        tr.append(
          el('td', when(p.created_at)),
          el('td', p.task_id),
          el('td'),
          el('td', p.fps || 'Not given yet'),
          el('td', hkd(p.amount_cents)),
          st,
          a
        );
        tr.children[2].append(w);
        tb.append(tr);
      });
  }
  $('#prefresh').onclick = async () => {
    await loadPayouts();
    toast('Refreshed');
  };
  function showLogin(msg) {
    $('#app').hidden = true;
    $('#login').hidden = false;
    $('#out').hidden = true;
    const e = $('#lerr');
    if (msg) {
      e.textContent = msg;
      e.hidden = false;
    } else e.hidden = true;
    token = '';
    try {
      sessionStorage.removeItem('rb-admin');
    } catch (x) {}
  }
  // Draws the count tiles, the goal bar and the table, filtered by the search box and status.
  function render() {
    const counted = all.filter(w => w.status !== 'rejected').length,
      goal = 1000;
    const tiles = $('#tiles');
    tiles.textContent = '';
    [
      ['Registered', counted],
      ['New', 0],
      ['Contacted', 0],
      ['Verified', 0],
      ['Rejected', 0]
    ].forEach(([n]) => {
      const v = n === 'Registered' ? counted : all.filter(w => w.status === n.toLowerCase()).length;
      const t = el('div', null, 'tile');
      t.append(el('b', v), el('span', n));
      tiles.append(t);
    });
    $('#goaltxt').textContent =
      counted.toLocaleString('en-US') + ' of ' + goal.toLocaleString('en-US') + ' workers registered';
    $('#goalpct').textContent = Math.min(100, Math.floor((counted / goal) * 100)) + '%';
    $('#goalfill').style.width = Math.min(100, (counted / goal) * 100) + '%';
    const q = $('#q').value.trim().toLowerCase(),
      fs = $('#fs').value;
    const rows = all.filter(
      w =>
        (!fs || w.status === fs) &&
        (!q || [w.ref, w.name_en, w.name_zh, w.phone, w.email, w.district].join(' ').toLowerCase().includes(q))
    );
    $('#shown').textContent = 'Showing ' + rows.length + ' of ' + all.length;
    $('#empty').hidden = all.length > 0;
    const tb = $('#rows');
    tb.textContent = '';
    rows.forEach(w => {
      const tr = el('tr');
      tr.append(el('td', when(w.created_at)), el('td', w.ref));
      const n = el('td', w.name_en);
      if (w.name_zh) n.append(el('span', w.name_zh, 'sub'));
      tr.append(n);
      const p = el('td', fmtPhone(w.phone));
      if (w.whatsapp) p.append(el('span', 'WhatsApp', 'sub'));
      tr.append(p);
      tr.append(el('td', w.email), el('td', w.district), el('td', list('skills', w.skills)));
      const s = el('td'),
        sel = el('select', null, 'st');
      sel.setAttribute('aria-label', 'Status of ' + w.ref);
      ['new', 'contacted', 'verified', 'rejected'].forEach(v => {
        const o = el('option', v === 'verified' ? 'verified (can work)' : v);
        o.value = v;
        if (v === w.status) o.selected = true;
        sel.append(o);
      });
      sel.onchange = async () => {
        const old = w.status,
          r = await call('status', { ref: w.ref, status: sel.value });
        if (r.json && r.json.ok) {
          w.status = sel.value;
          toast(w.ref + ' is now ' + w.status);
          render();
        } else {
          sel.value = old;
          toast('Could not change the status');
        }
      };
      s.append(sel);
      tr.append(s);
      const a = el('td', null, 'row-actions'),
        d = el('button', 'Details', 'ghost');
      d.onclick = () => details(w);
      const x = el('button', 'Delete', 'danger');
      x.onclick = async () => {
        if (!confirm('Delete ' + w.ref + ' (' + w.name_en + ') for good? This cannot be undone.')) return;
        const r = await call('delete', { ref: w.ref });
        if (r.json && r.json.ok) {
          all = all.filter(v => v.ref !== w.ref);
          toast(w.ref + ' deleted');
          render();
        } else toast('Could not delete');
      };
      a.append(d, x);
      tr.append(a);
      tb.append(tr);
    });
  }
  // The details dialog for one registration. The full HKID appears only after pressing the button.
  function details(w) {
    $('#dt').textContent = w.name_en + ' · ' + w.ref;
    const dl = el('dl');
    const row = (k, v) => {
      const d = el('div');
      d.append(el('dt', k), el('dd', v === null || v === undefined || v === '' ? '-' : String(v)));
      dl.append(d);
      return d;
    };
    row('Registered', when(w.created_at));
    row('Status', w.status);
    row('Name (English)', w.name_en);
    row('Name (Chinese)', w.name_zh);
    const h = row('HKID number', w.hkid_masked || 'Not provided'),
      btn = el('button', 'Show full number', 'ghost');
    btn.style.marginLeft = '10px';
    btn.style.minHeight = '30px';
    btn.onclick = () => {
      h.querySelector('dd').textContent = w.hkid || '(could not be decrypted)';
      btn.remove();
    };
    if (w.hkid_masked) h.querySelector('dd').append(btn);
    row('Date of birth', w.dob);
    row('Mobile', fmtPhone(w.phone) + (w.whatsapp ? ' (WhatsApp)' : ''));
    row('Email', w.email);
    row('District', w.district);
    row('Work', list('skills', w.skills));
    row('Experience', lab('experience', w.experience));
    row('Languages', list('languages', w.languages));
    row('About', w.bio);
    row('Days', list('days', w.days));
    row('Times', list('slots', w.slots));
    row('Hours', lab('hours', w.hours_per_week));
    row('Can start', lab('from', w.available_from));
    row('FPS for payment', w.payout_fps || 'Not provided yet');
    row('Where', w.anywhere ? 'Anywhere in Hong Kong' : (w.areas || []).join(', '));
    row('Expected rate', w.rate ? 'HK$' + w.rate + '/hour' : '');
    row('Emergency contact', w.em_name + ' ' + fmtPhone(w.em_phone));
    row('Marketing updates', w.consent_marketing ? 'Yes' : 'No');
    row('Statement version', w.pics_version);
    row('Form language', w.ui_lang);
    const b = $('#dbody');
    b.textContent = '';
    b.append(dl);
    $('#dlg').showModal();
  }
  // Downloads every registration as CSV (Excel-friendly). Cells starting with = + - @ get a ' so a spreadsheet
  // cannot run them as formulas. The file holds full HKID numbers: keep it safe.
  function csv() {
    const cols = [
      'ref',
      'created_at',
      'status',
      'name_en',
      'name_zh',
      'hkid',
      'dob',
      'phone',
      'whatsapp',
      'email',
      'district',
      'skills',
      'experience',
      'languages',
      'bio',
      'days',
      'slots',
      'hours_per_week',
      'available_from',
      'anywhere',
      'areas',
      'rate',
      'em_name',
      'em_phone',
      'payout_fps',
      'consent_marketing',
      'pics_version',
      'ui_lang'
    ];
    const cell = v => {
      let s = Array.isArray(v) ? v.join('; ') : v === null || v === undefined ? '' : String(v);
      if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
      return '"' + s.replace(/"/g, '""') + '"';
    };
    const text = '﻿' + cols.join(',') + '\r\n' + all.map(w => cols.map(c => cell(w[c])).join(',')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
    a.download = 'rabbitotg-workers-' + new Date().toISOString().slice(0, 10) + '.csv';
    document.body.append(a);
    a.click();
    a.remove();
    toast('CSV downloaded. It contains full HKID numbers: keep it safe.');
  }
  $('#lf').onsubmit = async e => {
    e.preventDefault();
    token = $('#tok').value.trim();
    $('#tok').value = '';
    if (await load()) {
      try {
        sessionStorage.setItem('rb-admin', token);
      } catch (x) {}
    }
  };
  $('#out').onclick = () => showLogin('');
  $('#q').oninput = render;
  $('#fs').onchange = render;
  try {
    showTab(sessionStorage.getItem('rb-admin-tab') || 'workers');
  } catch (e) {}
  $('#refresh').onclick = async () => {
    await load();
    toast('Refreshed');
  };
  $('#csv').onclick = csv;
  $('#dclose').onclick = () => $('#dlg').close();
  if (token) load();
})();
