// RabbitOTG website: the home page and the page switcher. Plain browser JavaScript, no build step; the scripts load
// in this order (see the end of index.html): config.js, i18n.js, i18n.cn.js, store.js, emailcode.js, main.js, join.js,
// signup.js. They share globals: $ / $$ (query helpers), esc, tt, X (translation-aware text), T and LANG (i18n.js),
// Store (store.js), CONFIG (config.js), view and fillPics (below).
// Sections: platform numbers, navigation, hero widget, AI assistant DEMO (scripted, nothing is sent), manual hiring
// DEMO, service cards, updates carousel, worker milestone, page switching (#home, #join, #signup, #privacy),
// language switch, scroll reveal.
//
// $ = first element matching a CSS selector, $$ = all of them as an array.
const $ = s => document.querySelector(s),
  $$ = s => [...document.querySelectorAll(s)];
// Escapes text before it goes into innerHTML, so typed text can never become markup.
const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
/* Text that can be translated later: tt() sets an element, X() builds markup. Both keep the English key in data-t. */
const tt = (el, en, vars) => {
  el.dataset.t = en;
  if (vars) el.dataset.tv = JSON.stringify(vars);
  el.textContent = T(en, vars);
  return el;
};
const X = (en, vars, tag = 'span') =>
  `<${tag} data-t="${esc(en)}"${vars ? ` data-tv="${esc(JSON.stringify(vars))}"` : ''}>${esc(T(en, vars))}</${tag}>`;

/* Platform numbers. Registered workers is read from the database (Store.count). Everything else stays null,
   which reads "Pre-launch", until real data exists. Never fill these with guesses. */
const STATS = { workers: null, tasks: null, categories: 9, cities: null, goal: CONFIG.goal };
function renderStats() {
  const fmt = (v, key) => (v == null ? T('Pre-launch') : key ? T(key, { n: v.toLocaleString() }) : v.toLocaleString());
  $('#stats').innerHTML = [
    [fmt(STATS.workers), 'Registered workers'],
    [fmt(STATS.tasks), 'Tasks completed'],
    [fmt(STATS.categories, '{n} planned'), 'Service categories'],
    [fmt(STATS.cities), 'Cities covered']
  ]
    .map(([v, l]) => `<div class="stat"><b>${v}</b><span>${T(l)}</span></div>`)
    .join('');
}
renderStats();

/* Navigation */
$('#burger').onclick = () => {
  const o = $('#links').classList.toggle('open');
  $('#burger').setAttribute('aria-expanded', o);
};
$('#links').onclick = e => {
  if (e.target.tagName === 'A') {
    $('#links').classList.remove('open');
    $('#burger').setAttribute('aria-expanded', 'false');
  }
};
(function highlightNav() {
  const links = $$('#links a:not(.btn):not([data-nohl])'),
    secs = ['find', 'how', 'worker', 'jobs', 'about'].map(id => document.getElementById(id));
  const io = new IntersectionObserver(
    es =>
      es.forEach(e => {
        if (!e.isIntersecting || document.body.dataset.view !== 'home') return;
        links.forEach(a => a.removeAttribute('aria-current'));
        const a = links.find(a => a.getAttribute('href') === '#' + (e.target.id === 'worker' ? 'join' : e.target.id));
        if (a) a.setAttribute('aria-current', 'true');
      }),
    { rootMargin: '-45% 0px -50% 0px' }
  );
  secs.forEach(s => io.observe(s));
})();

/* Hero widget: example prompts fill the input */
$$('#ex .chip').forEach(
  c =>
    (c.onclick = () => {
      $('#hw').value = c.textContent;
      $('#hw').focus();
    })
);

/* AI assistant demo: scripted flow that runs in this page. No AI, no matching, nobody is notified.
   Answers are stored in English labels (S) and shown through T(), so the language can change mid-chat. */
const msgs = $('#msgs'),
  S = {};
let waiting = null;
const ROLES = [
  'Photographer',
  'Party setup and decoration',
  'Serving food and drinks',
  'General event helper',
  'Moving and lifting',
  'Cleaning',
  'Delivery and errands',
  'Other'
];
const bad =
  /weapon|drugs?|illegal|\bgun\b|steal|fake id|assault|launder|smuggl|武器|毒品|違法|非法|偷|假身份證|襲擊|洗錢|走私|违法|枪|假身份证|袭击|洗钱/i;
const NUM = {
  a: 1,
  an: 1,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  一: 1,
  兩: 2,
  两: 2,
  二: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  七: 7,
  八: 8,
  九: 9,
  十: 10
};
const KEYS = ['svc', 'cnt', 'loc', 'date', 'time', 'hrs', 'bud', 'phys', 'resp', 'notes'];
const needsPhys = () =>
  /moving|lifting|setup|decorat|deliver|搬|佈置|裝飾|送貨|布置|装饰|送货/i.test((S.svc || '') + ' ' + (S.raw || ''));
const pending = () => KEYS.filter(k => S[k] === undefined && (k !== 'phys' || needsPhys()));
// Adds one chat bubble: cls 'bot' (translated, re-translates on a language switch) or 'me' (the visitor's own words).
function add(text, cls, html, vars) {
  const d = document.createElement('div');
  d.className = 'm ' + cls;
  if (html) d.innerHTML = text;
  else if (cls === 'bot') tt(d, text, vars);
  else d.textContent = text;
  msgs.appendChild(d);
  msgs.scrollTop = msgs.scrollHeight;
  return d;
}
// Answer chips under a question. Single choice answers at once; multi shows a Done button.
function opts(list, cb, multi) {
  const w = document.createElement('div');
  w.className = 'chips';
  const sel = new Set();
  list.forEach(o => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip';
    tt(b, o);
    b.onclick = () => {
      if (multi) {
        sel.has(o) ? sel.delete(o) : sel.add(o);
        b.classList.toggle('on');
      } else {
        w.remove();
        cb(o);
      }
    };
    w.appendChild(b);
  });
  if (multi) {
    const d = document.createElement('button');
    d.type = 'button';
    d.className = 'btn pri';
    tt(d, 'Done');
    d.style.cssText = 'padding:6px 16px;min-height:44px';
    d.onclick = () => {
      if (sel.size) {
        w.remove();
        cb([...sel].join(', '));
      }
    };
    w.appendChild(d);
  }
  msgs.appendChild(w);
  msgs.scrollTop = msgs.scrollHeight;
}
/* The message box placeholder depends on whether a chat is open and on the screen size */
function syncPh() {
  const closed = $('#aibox').dataset.open !== 'true' && waiting === 'start';
  $('#ci').placeholder = T(
    closed
      ? matchMedia('(max-width:600px)').matches
        ? 'What do you need help with?'
        : 'Write a request, like “I need two helpers for a birthday party”'
      : 'Type your answer here'
  );
}
// Waits for a typed answer to question k (the next send() stores it).
function wait(k) {
  waiting = k;
  const i = $('#ci');
  i.type = 'text';
  i.focus({ preventScroll: true });
}
// A question answered with chips; the chosen label is stored in S[k] and the chat moves on.
const pick = (k, list, fmt) =>
  opts(list, v => {
    S[k] = k === 'bud' && v === 'Skip' ? '' : v;
    add(fmt ? fmt(v) : T(v), 'me');
    next();
  });

/* Date question: quick picks plus a native date picker; typing stays free text */
function dateOpts() {
  const loc = { en: 'en-GB', zh: 'zh-HK', cn: 'zh-CN' }[LANG],
    fmt = d => d.toLocaleDateString(loc, { weekday: 'short', day: 'numeric', month: 'short' }),
    w = document.createElement('div');
  w.className = 'chips';
  const day = n => {
    const d = new Date();
    d.setDate(d.getDate() + n);
    return d;
  };
  const sat = (() => {
    const d = new Date(),
      n = (6 - d.getDay() + 7) % 7 || 7;
    return day(n);
  })();
  const done = t => {
    w.remove();
    S.date = t;
    add(t, 'me');
    next();
  };
  [
    ['Today', day(0)],
    ['Tomorrow', day(1)],
    ['This Saturday', sat]
  ].forEach(([l, d]) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip';
    b.textContent = T(l) + ' (' + fmt(d) + ')';
    b.onclick = () => done(fmt(d));
    w.appendChild(b);
  });
  const p = document.createElement('input');
  p.type = 'date';
  p.setAttribute('aria-label', T('Pick a date'));
  p.className = 'datepick';
  p.onchange = () => {
    if (p.value) done(fmt(new Date(p.value + 'T00:00')));
  };
  w.appendChild(p);
  msgs.appendChild(w);
  msgs.scrollTop = msgs.scrollHeight;
}
// The questions, by answer key, in the order KEYS asks them. Each shows its question and its way to answer.
const Q = {
  svc: () => {
    add('What kind of help do you need? Pick all that apply, then tap Done.', 'bot');
    opts(
      ROLES,
      v => {
        S.svc = v;
        add(tl(v), 'me');
        next();
      },
      true
    );
  },
  cnt: () => {
    add('How many workers in total?', 'bot');
    pick('cnt', ['1', '2', '3', '4', '5+']);
  },
  loc: () => {
    add('Where will the work take place?', 'bot');
    wait('loc');
  },
  date: () => {
    add('Which day do you need them? Type it (for example “this Saturday” or “12 Dec”) or pick one.', 'bot');
    dateOpts();
    wait('date');
  },
  time: () => {
    add('What time should they arrive, and when do you expect to finish? (for example 2pm to 6pm)', 'bot');
    wait('time');
  },
  hrs: () => {
    add('How many hours will each person work?', 'bot');
    pick('hrs', ['1', '2', '3', '4', '6', '8'], v => T('{n} hours', { n: v }));
  },
  bud: () => {
    add('What is your total budget in HK$? Type a number, or skip if unsure.', 'bot');
    pick('bud', ['Skip']);
    wait('bud');
  },
  phys: () => {
    add('Will the job involve lifting heavy objects or other physical work?', 'bot');
    pick('phys', ['No heavy lifting', 'Light lifting', 'Heavy lifting']);
  },
  resp: () => {
    add('What exactly should the workers do?', 'bot');
    wait('resp');
  },
  notes: () => {
    add('Anything else workers should know? Equipment, dress code or experience needed.', 'bot');
    pick('notes', ['Nothing else']);
    wait('notes');
  }
};
// Asks the next unanswered question, or shows the summary when everything is known.
function next() {
  waiting = null;
  $$('#msgs .chips').forEach(c => c.remove());
  $('#ci').type = 'text';
  const p = pending(),
    total = KEYS.length - (needsPhys() ? 0 : 1);
  $('#pg').style.width = Math.round(((total - p.length) / total) * 100) + '%';
  p.length ? Q[p[0]]() : summary();
  syncPh();
}
/* Read what the request already tells us so we do not ask twice. English and Chinese requests both work. */
function understand(t) {
  const found = [];
  if (/photo|video|攝影|影相|拍攝|錄影|攝錄|摄影|拍摄|录像|摄像/i.test(t)) found.push('Photographer');
  if (/decorat|set ?up|balloon|佈置|裝飾|氣球|搭建|布置|装饰|气球/i.test(t)) found.push('Party setup and decoration');
  if (/waiter|waitress|serv(e|ing)|catering|food|drinks?|侍應|上菜|餐飲|飲品|食物|外燴|服务员|餐饮|饮品|外烩/i.test(t))
    found.push('Serving food and drinks');
  if (
    /birthday|party|event|wedding|gathering|生日|派對|活動|婚禮|聚會|派对|活动|婚礼|聚会/i.test(t) &&
    /help|people|staff|worker|幫手|人手|員工|工作人員|人|帮手|员工|工作人员/i.test(t)
  )
    found.push('General event helper');
  if (/\bmov(e|ing|ers?)\b|lift|pack|搬|打包|重物/i.test(t)) found.push('Moving and lifting');
  if (/clean|清潔|打掃|洗地|大掃除|清洁|打扫|大扫除|保洁/i.test(t)) found.push('Cleaning');
  if (/deliver|errand|送貨|跑腿|代辦|派遞|送货|代办|派送/i.test(t)) found.push('Delivery and errands');
  if (found.length && S.svc === undefined) S.svc = found.join(', ');
  const c =
    t.match(
      /\b(\d+|a|an|one|two|three|four|five|six|seven|eight)\s+(?:\w+\s)?(?:helpers?|workers?|people|persons?|cleaners?|photographers?|movers?|waiters?|staff)\b/i
    ) || t.match(/(\d+|[一兩两二三四五六七八九十])\s*(?:個|个|位|名)(?!\s*(?:小時|小时|鐘|钟))/);
  if (c && S.cnt === undefined) {
    const n = NUM[c[1].toLowerCase()] || +c[1];
    if (n) S.cnt = String(n);
  }
  const h =
    t.match(/\b(\d+|one|two|three|four|five|six|eight)\s*(?:-\s*)?hours?\b/i) ||
    t.match(/(\d+|[一兩两二三四五六八])\s*[個个]?\s*(?:小時|小时|鐘頭|钟头|鐘|钟)/);
  if (h && S.hrs === undefined) {
    const n = NUM[h[1].toLowerCase()] || +h[1];
    if (n) S.hrs = String(n);
  }
}
// The first message: refuse unlawful requests, read what we can from it, then start asking.
function start(text) {
  S.raw = text;
  if (bad.test(text)) {
    add(
      'I can’t help set up that task. RabbitOTG only supports lawful, safe work. You can describe a different task or hire manually.',
      'bot'
    );
    waiting = 'start';
    return;
  }
  understand(text);
  const got = ['svc', 'cnt', 'hrs', 'loc', 'date', 'time'].filter(k => S[k] !== undefined);
  add(
    got.length
      ? 'Got it. I picked up some details from your request. I’ll ask only about what is missing, one question at a time, and you can change any answer at the end.'
      : 'Thanks. I’ll turn this into a job post, one question at a time. You can change any answer at the end.',
    'bot'
  );
  next();
}
// Clears the demo chat back to the greeting (Start over).
function reset() {
  msgs.innerHTML = '';
  for (const k in S) delete S[k];
  waiting = 'start';
  $('#ci').type = 'text';
  $('#pg').style.width = '0';
  add(
    'Hi! I’m the RabbitOTG demo assistant. What do you need help with? You can type a request like “two helpers for my son’s birthday party”.',
    'bot'
  );
  syncPh();
}
// The prompt bar grows into the full chat box on the first message.
function openChat() {
  const b = $('#aibox');
  if (b.dataset.open === 'true') return;
  b.dataset.open = 'true';
  $('#ai').classList.add('is-open');
  syncPh();
  setTimeout(() => b.scrollIntoView({ behavior: 'smooth', block: 'center' }), 120);
}
function closeChat() {
  $('#aibox').dataset.open = 'false';
  $('#ai').classList.remove('is-open');
  syncPh();
}
// Send button / Enter: the first message starts the demo, later ones answer the open question.
function send() {
  const i = $('#ci'),
    v = i.value.trim();
  if (!v) {
    openChat();
    return;
  }
  openChat();
  if (waiting === 'bud' && !/\d/.test(v)) {
    add(v, 'me');
    add('Please enter a number, like 800, or tap Skip.', 'bot');
    i.value = '';
    return;
  }
  i.value = '';
  add(v, 'me');
  if (waiting === 'start') {
    start(v);
    return;
  }
  if (waiting) {
    S[waiting] = v;
    next();
  }
}
$('#cs').onclick = send;
$('#ci').onkeydown = e => {
  if (e.key === 'Enter') {
    e.preventDefault();
    send();
  }
};
$('#rs').onclick = () => {
  reset();
  $('#ci').focus({ preventScroll: true });
};
$('#aiclose').onclick = closeChat;
$('#aibox').onkeydown = e => {
  if (e.key === 'Escape' && $('#aibox').dataset.open === 'true') closeChat();
};
$$('#aiex .chip').forEach(
  c =>
    (c.onclick = () => {
      $('#ci').value = c.textContent;
      send();
    })
);

// Labels for the editable summary fields.
const L = {
  svc: 'Roles',
  cnt: 'Workers',
  loc: 'Location',
  date: 'Date',
  time: 'Time',
  hrs: 'Hours each',
  bud: 'Total budget (HK$)',
  phys: 'Physical demands',
  resp: 'Responsibilities',
  notes: 'Notes'
};
// The demo's result: an editable task summary with a rough price check. Labelled as a demo: nothing is posted.
function summary() {
  $('#pg').style.width = '100%';
  let h = `<b>${X('Your task summary')}</b><div class="note">${X('Editable. Estimates are not quotes.')}</div>`;
  for (const k of KEYS) {
    if (S[k] === undefined) continue;
    const v = k === 'svc' || k === 'phys' || S[k] === 'Nothing else' ? tl(S[k]) : S[k];
    h += `<div class="f"><label for="s-${k}">${X(L[k])}</label><input id="s-${k}" data-k="${k}" value="${esc(v)}"></div>`;
  }
  const hrs = +S.hrs || 0,
    n = parseInt(S.cnt) || 1,
    b = parseFloat(String(S.bud).replace(/[^\d.]/g, ''));
  if (b && hrs) {
    const r = (b / (hrs * n)).toFixed(0);
    h +=
      b / (hrs * n) < 60
        ? `<div class="warn">${X('That works out to about HK${r} per worker per hour. Low rates can be hard to fill. Consider a higher budget or fewer hours.', { r })}</div>`
        : `<div class="note">${X('About HK${r} per worker per hour. We can’t promise availability until workers respond.', { r })}</div>`;
  } else h += `<div class="note">${X('No price estimate yet: we need more pricing data.')}</div>`;
  h += `<div class="row"><button type="button" class="btn sec" data-a="e">${X('Edit Details')}</button><button type="button" class="btn pri" data-a="f">${X('Find Workers')}</button><button type="button" class="chip" data-a="d">${X('Save as Draft')}</button></div><div data-o></div>`;
  const d = add(h, 'sum', 1);
  d.onclick = e => {
    const a = (e.target.closest('[data-a]') || { dataset: {} }).dataset.a;
    if (!a) return;
    const o = d.querySelector('[data-o]');
    d.querySelectorAll('[data-k]').forEach(x => (S[x.dataset.k] = x.value));
    if (a === 'e') d.querySelector('[data-k]').focus();
    if (a === 'd') o.innerHTML = `<p class="ok">${X('Draft saved in this page only (demo).')}</p>`;
    if (a === 'f') {
      const vars = {
        cnt: S.cnt || 1,
        svc: S.svc,
        loc: S.loc,
        date: S.date,
        time: S.time,
        hrs: S.hrs,
        bud: S.bud ? 'HK$' + S.bud : T('to be agreed'),
        phys: S.phys || '',
        resp: S.resp,
        notes: S.notes === 'Nothing else' ? T('Nothing else') : S.notes || ''
      };
      o.innerHTML = `<div class="panel" style="margin:10px 0 0;box-shadow:none"><b>${X('Full job description')}</b><p>${X('{cnt} worker(s) for: {svc}. {loc}, {date}, {time} ({hrs}h each). Budget: {bud}. {phys} Tasks: {resp}. {notes}', vars)}</p><label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="cf" style="width:auto;min-height:0"> ${X('I confirm these details are correct')}</label><div class="row"><button type="button" class="btn pri" data-a="p">${X('Confirm and publish')}</button></div></div>`;
    }
    if (a === 'p') {
      if (!d.querySelector('#cf').checked) {
        o.insertAdjacentHTML('beforeend', `<p class="warn">${X('Tick the box to confirm first.')}</p>`);
        return;
      }
      o.innerHTML = `<p class="ok">${X('Demo only: nothing was published and no workers were notified.')}</p>`;
    }
  };
}
/* Hero widget hands its answers to the assistant */
$('#hf').onsubmit = e => {
  e.preventDefault();
  const t = $('#hw').value.trim(),
    l = $('#hl').value.trim(),
    dt = $('#hd').value;
  reset();
  openChat();
  if (l) S.loc = l;
  if (dt) {
    const [d, tm] = dt.split('T');
    S.date = d;
    if (tm) S.time = T('from {t}', { t: tm });
  }
  if (t) {
    $('#ci').value = t;
    send();
  }
};
reset();

/* Manual hiring */
const ICON = n => `<svg class="ico" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const cats = [
  ['Events and Parties', 'balloon', 'Setup, hosting, helpers'],
  ['Photography', 'camera', 'Photo and video'],
  ['Cleaning', 'sparkle', 'Homes and venues'],
  ['Moving and Lifting', 'box', 'Packing and carrying'],
  ['Delivery and Errands', 'bike', 'Pick-ups and drop-offs'],
  ['Hospitality', 'utensils', 'Waiters, catering help'],
  ['Retail Assistance', 'bag', 'Shop cover'],
  ['Home Assistance', 'home', 'Odd jobs, tutoring, elder care'],
  ['Other Services', 'plus', 'Anything lawful and short-term']
];
// The chosen manual-hiring category (label and index).
let cur = '',
  curI = -1;
// Draws the category buttons (again on a language switch).
function renderCats() {
  $('#cats').innerHTML = cats
    .map(
      (c, i) =>
        `<button type="button" class="cat${i === curI ? ' on' : ''}" data-i="${i}" aria-pressed="${i === curI}"><span class="ill">${ICON(c[1])}</span><b>${T(c[0])}</b><small>${T(c[2])}</small></button>`
    )
    .join('');
}
renderCats();
$('#cats').onclick = e => {
  const b = e.target.closest('.cat');
  if (!b) return;
  $$('.cat').forEach(x => {
    x.classList.remove('on');
    x.setAttribute('aria-pressed', 'false');
  });
  b.classList.add('on');
  b.setAttribute('aria-pressed', 'true');
  curI = +b.dataset.i;
  cur = cats[curI][0];
  $('#mf').hidden = false;
  tt($('#mt'), 'Create a task: {cat}', { cat: cur });
  $('#mo').innerHTML = '';
  $('#mf').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
};
$('#mp').onclick = () => {
  const g = i => $('#m' + i).value,
    r = g(5),
    n = +g(1) || 1,
    h = +g(4) || 1;
  const est = r
    ? X('Estimated total: HK${n} (an estimate, not a confirmed quote).', { n: (r * n * h).toLocaleString() })
    : X('No price estimate: add an hourly budget to see one.');
  $('#mo').innerHTML =
    `<div class="panel" style="box-shadow:none;margin:0"><b>${X('{cat}: {n} worker(s), {h}h each', { cat: cur, n, h })}</b><p>${g(2) ? esc(g(2)) : X('Location not set')}, ${g(3) ? esc(g(3)) : X('date not set')}.<br>${g(6) ? esc(g(6)) : X('No description yet.')}</p><p class="note">${est}</p><p class="ok">${X('Demo preview: not published.')}</p></div>`;
};
$$('[data-cat]').forEach(
  b =>
    (b.onclick = () => {
      $$('.cat')[+b.dataset.cat].click();
      document.getElementById('find').scrollIntoView({ behavior: 'smooth' });
    })
);

/* Whole service card opens its category; the button inside stays the keyboard target */
$$('.sc').forEach(
  c =>
    (c.onclick = e => {
      if (!e.target.closest('.lm')) c.querySelector('.lm').click();
    })
);

/* Featured updates carousel */
const trk = $('#trk'),
  dots = $$('.dots i');
trk.onscroll = () => {
  const i = Math.round(trk.scrollLeft / (trk.firstElementChild.offsetWidth + 16));
  dots.forEach((d, j) => d.classList.toggle('on', j === i));
};
$('#nx').onclick = () => trk.scrollBy({ left: trk.clientWidth * 0.8, behavior: 'smooth' });
$('#pv').onclick = () => trk.scrollBy({ left: -trk.clientWidth * 0.8, behavior: 'smooth' });

/* ---- Worker milestone: one number, shown in three places, read from the database ---- */
const MS = { shown: 0, raf: 0, n: null };
const nf = n => n.toLocaleString('en-US');
const MARKS = [100, 250, 500, 750, CONFIG.goal];
// Draws the registered-worker count in every [data-milestone] block: number, progress bar toward CONFIG.goal,
// 'N to go' text and the Live/Preview label. The number counts up smoothly unless reduced motion is on.
function paintMilestone(n) {
  const goal = CONFIG.goal,
    known = typeof n === 'number';
  const pct = known ? Math.min(100, (n / goal) * 100) : 0;
  $$('[data-milestone]').forEach(el => {
    el.querySelector('[data-ms-goal]').textContent = nf(goal);
    el.querySelector('[data-ms-fill]').style.width = pct + '%';
    const pb = el.querySelector('[role=progressbar]');
    pb.setAttribute('aria-valuemax', goal);
    pb.setAttribute('aria-valuenow', known ? n : 0);
    el.querySelector('[data-ms-pct]').textContent = known ? (n > 0 && pct < 1 ? '<1%' : Math.floor(pct) + '%') : '…';
    el.querySelectorAll('.ms-tick').forEach((t, i) => t.classList.toggle('on', known && n >= MARKS[i]));
    el.querySelectorAll('.ms-marks li').forEach((t, i) => t.classList.toggle('on', known && n >= MARKS[i]));
    const left = el.querySelector('[data-ms-left]');
    if (!known) {
      left.textContent = '';
      delete left.dataset.t;
      delete left.dataset.tv;
    } else if (n >= goal) tt(left, 'We reached {goal} workers. Thank you!', { goal: nf(goal) });
    else if (n === 0) tt(left, 'Be the first to register.');
    else tt(left, '{left} more workers to reach our goal.', { left: nf(goal - n) });
    const mode = el.querySelector('[data-ms-mode]');
    if (Store.mode === 'probing') {
      mode.textContent = '';
      delete mode.dataset.t;
      mode.classList.remove('preview');
    } else {
      tt(mode, Store.mode === 'live' ? 'Live count' : 'Preview mode: counted in this browser only');
      mode.classList.toggle('preview', Store.mode !== 'live');
    }
  });
  // count up to the new number
  cancelAnimationFrame(MS.raf);
  const from = MS.shown,
    to = known ? n : 0,
    reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const set = v => $$('[data-ms-count]').forEach(e => (e.textContent = nf(Math.round(v))));
  if (reduce || from === to) {
    MS.shown = to;
    set(to);
    return;
  }
  const t0 = performance.now(),
    dur = Math.min(1400, 500 + Math.abs(to - from) * 3);
  const step = t => {
    const k = Math.min(1, (t - t0) / dur),
      e = 1 - Math.pow(1 - k, 3);
    MS.shown = from + (to - from) * e;
    set(MS.shown);
    if (k < 1) MS.raf = requestAnimationFrame(step);
    else MS.shown = to;
  };
  MS.raf = requestAnimationFrame(step);
}
// Reads the count from the backend (Store.count); every 30 s while the page is visible.
async function refreshCount() {
  const n = await Store.count();
  if (n !== null) {
    STATS.workers = n;
    MS.n = n;
    renderStats();
    paintMilestone(n);
  }
}
// A registration just returned a new total: show it now.
function setCount(n) {
  STATS.workers = n;
  MS.n = n;
  renderStats();
  paintMilestone(n);
}
paintMilestone(null);
refreshCount();
Store.ready.then(() => paintMilestone(MS.n)); // once we know whether the backend is live, show the right label
setInterval(() => {
  if (!document.hidden) refreshCount();
}, 30000);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) refreshCount();
});
onLang(() => paintMilestone(MS.n));

/* ---- Pages: home, registration form and privacy statement share one document and switch on the #hash ---- */
const VIEWS = { home: '#v-home', join: '#v-join', signup: '#v-signup', privacy: '#v-privacy' };
let view = '';
// Puts the privacy statement (template #tpl-pics) into a box once, with the contact email from CONFIG.
function fillPics(box) {
  if (box.firstChild) return;
  box.appendChild($('#tpl-pics').content.cloneNode(true));
  const c = box.querySelector('.pics-contact');
  if (CONFIG.contactEmail) tt(c, 'Contact us at {email}.', { email: CONFIG.contactEmail });
  applyStatic();
}
// Shows one page (home, join, signup or privacy), marks its nav link, and tells the form scripts it opened.
function show(v) {
  view = v;
  document.body.dataset.view = v;
  for (const k in VIEWS) $(VIEWS[k]).hidden = k !== v;
  if (v === 'privacy') {
    fillPics($('#pics-page'));
    $('#pics-draft').hidden = CONFIG.legalReviewed;
  }
  $$('#links a').forEach(a => a.removeAttribute('aria-current'));
  if (v === 'join' || v === 'signup') $(`#links a[href="#${v}"]:not([data-nohl])`).setAttribute('aria-current', 'true');
  if (v === 'join' && window.joinOpen) joinOpen();
  if (v === 'signup' && window.signupOpen) signupOpen();
}
// Reads the #hash: #join, #signup and #privacy are pages; any other hash is a section of the home page to scroll to.
function route() {
  const id = location.hash.slice(1),
    v = ['join', 'signup', 'privacy'].includes(id) ? id : 'home',
    changed = v !== view;
  show(v);
  if (v !== 'home') {
    if (changed) scrollTo(0, 0);
    return;
  }
  const t = id && id !== 'home' ? document.getElementById(id) : null;
  if (t) requestAnimationFrame(() => t.scrollIntoView({ behavior: changed ? 'auto' : 'smooth' }));
  else if (changed || id === 'home') scrollTo(0, 0);
}
addEventListener('hashchange', route);
// In-page links: page links switch pages through the hash, so the browser Back button works.
document.addEventListener('click', e => {
  const a = e.target.closest('a[href^="#"]');
  if (!a) return;
  const id = a.getAttribute('href').slice(1);
  if (!id) return;
  if (id === 'join' || id === 'signup' || id === 'privacy' || view !== 'home') {
    e.preventDefault();
    if (location.hash !== '#' + id) location.hash = id;
    else route();
  }
});
route();

/* Language: re-render generated parts when the language changes, then translate the page once now */
onLang(() => {
  renderStats();
  renderCats();
  syncPh();
});
paintSwitch();
applyStatic();
syncPh();

/* Scroll reveal. Skipped for reduced motion and browsers without IntersectionObserver. */
(function reveal() {
  if (!('IntersectionObserver' in window) || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const groups = [
    '.stage .eyebrow-l,.stage h2,.stage>.wrap>.sub',
    '.trust .milestone,.trust .stat',
    matchMedia('(max-width:600px)').matches ? '.cg' : '.cg .sc',
    '.vg .vc',
    '.rg>div',
    '.track,.ctl',
    '.ex2>div',
    '.ai',
    '.ai-ex',
    '.cats .cat',
    '.step',
    '.two>div,.two>.cta-card',
    '#jobs .chips',
    'footer .wrap'
  ];
  const io = new IntersectionObserver(
    es =>
      es.forEach(e => {
        if (!e.isIntersecting) return;
        const el = e.target;
        io.unobserve(el);
        el.classList.add('in');
        setTimeout(() => el.classList.remove('rv', 'in'), 1300 + parseFloat(el.style.getPropertyValue('--d') || 0));
      }),
    { threshold: 0.12, rootMargin: '0px 0px -6% 0px' }
  );
  groups.forEach(sel => {
    const all = [...document.querySelectorAll(sel)];
    all.forEach(el => {
      const r = el.getBoundingClientRect();
      if (r.top < innerHeight * 0.9) return; // already on screen: leave visible
      const sib = [...el.parentElement.children].filter(x => all.includes(x)).indexOf(el);
      el.style.setProperty('--d', Math.min(sib, 5) * 90 + 'ms');
      el.classList.add('rv');
      io.observe(el);
    });
  });
})();
