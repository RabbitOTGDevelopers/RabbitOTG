// Checks one registration. Mirrors the form rules in public/js/join.js, so the server never trusts the browser.
export const DISTRICTS = [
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
// Skill ids; also the task categories, so a task matches workers with that skill (lib/app/api.js feed).
export const SKILLS = [
  'events',
  'photo',
  'cleaning',
  'moving',
  'delivery',
  'hospitality',
  'retail',
  'home',
  'elder',
  'tutor',
  'other'
];
// The allowed codes of the other choice fields (labels live in public/js/join.js).
const EXPERIENCE = ['none', 'lt1', '1to3', 'gt3'],
  LANGS = ['yue', 'en', 'cmn', 'other'],
  DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const SLOTS = ['am', 'pm', 'eve', 'night'],
  HOURS = ['lt10', '10to20', '20to30', 'gt30'],
  FROM = ['now', '2w', '1m', 'later'],
  UI = ['en', 'zh', 'cn'];

/* HKID: 1 or 2 letters, 6 digits, check digit (0-9 or A). Returns e.g. "A1234563", or null when the format or check digit is wrong. */
export function hkidNormalise(raw) {
  const v = String(raw || '')
    .toUpperCase()
    .replace(/[\s()\-]/g, '');
  const m = v.match(/^([A-Z]{1,2})([0-9]{6})([0-9A])$/);
  if (!m) return null;
  const L = [...m[1]].map(c => c.charCodeAt(0) - 55),
    letters = L.length === 1 ? [36, L[0]] : L;
  let sum = letters[0] * 9 + letters[1] * 8;
  [...m[2]].forEach((d, i) => {
    sum += Number(d) * (7 - i);
  });
  sum += m[3] === 'A' ? 10 : Number(m[3]);
  return sum % 11 === 0 ? v : null;
}
/* FPS details for paying the worker by hand: an FPS ID (7 or 9 digits), a Hong Kong mobile number or an email address.
   Returns "+852XXXXXXXX", the digits of the FPS ID, or the lower-case email; null when it is none of these. */
export function normFps(raw) {
  const v = String(raw || '').trim();
  if (v.includes('@')) return v.length <= 120 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) ? v.toLowerCase() : null;
  if (/[^\d\s()+\-]/.test(v)) return null;
  const d = v.replace(/\D/g, '');
  const m = d.match(/^(?:852)?([5679]\d{7})$/);
  if (m) return '+852' + m[1];
  return /^\d{7}$|^\d{9}$/.test(d) ? d : null;
}
const arr = (a, allowed, { min = 1 } = {}) => {
  if (!Array.isArray(a)) return null;
  const u = [...new Set(a.map(String))].sort();
  return u.length >= min && u.every(x => allowed.includes(x)) ? u : null;
};
const bool = v => v === true;

// Checks a whole registration p (the form's payload, see payload() in public/js/join.js).
// Returns {error:'invalid'} at the first problem, or {data} with every value cleaned and normalised.
export function validate(p) {
  const bad = { error: 'invalid' };
  if (!p || typeof p !== 'object' || Array.isArray(p)) return bad;
  if (typeof p.website === 'string' && p.website !== '') return bad; // hidden field only bots fill
  if (!(Number(p.elapsed_ms) >= 5000)) return bad; // faster than a person can type
  const s = k => (typeof p[k] === 'string' ? p[k].trim() : '');
  if (!/^[A-Za-z][A-Za-z .,'\-]{1,59}$/.test(s('name_en'))) return bad;
  if (s('name_zh').length > 30) return bad;
  let hkid = null; // the HKID is optional; when given it must be valid
  if (s('hkid') !== '') {
    hkid = hkidNormalise(p.hkid);
    if (!hkid) return bad;
  }
  const dm = s('dob').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!dm) return bad;
  const y = +dm[1],
    mo = +dm[2],
    d = +dm[3],
    dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return bad;
  const now = new Date();
  let age = now.getUTCFullYear() - y;
  if (now < new Date(Date.UTC(now.getUTCFullYear(), mo - 1, d))) age--;
  if (age < 18 || age > 90) return bad;
  if (!/^\+852[5679]\d{7}$/.test(s('phone'))) return bad;
  if (!/^\+852[5679]\d{7}$/.test(s('em_phone')) || s('em_phone') === s('phone')) return bad;
  if (s('email').length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s('email'))) return bad;
  if (!DISTRICTS.includes(s('district'))) return bad;
  const skills = arr(p.skills, SKILLS);
  if (!skills) return bad;
  if (!EXPERIENCE.includes(s('experience'))) return bad;
  const languages = arr(p.languages, LANGS);
  if (!languages) return bad;
  const days = arr(p.days, DAYS);
  if (!days) return bad;
  const slots = arr(p.slots, SLOTS);
  if (!slots) return bad;
  if (!HOURS.includes(s('hours_per_week')) || !FROM.includes(s('available_from'))) return bad;
  const anywhere = p.anywhere === true;
  let areas = arr(p.areas, DISTRICTS, { min: 0 });
  if (!areas) return bad;
  if (!anywhere && areas.length === 0) return bad;
  if (anywhere) areas = [];
  let rate = null;
  if (p.rate !== null && p.rate !== undefined) {
    rate = Number(p.rate);
    if (!Number.isInteger(rate) || rate < 1 || rate > 2000) return bad;
  }
  const bio = s('bio') || null;
  if (bio && bio.length > 300) return bad;
  if (s('em_name').length < 2 || s('em_name').length > 60) return bad;
  let fps = null; // optional; the worker can add it later in the Partner app
  if (s('fps') !== '') {
    fps = normFps(p.fps);
    if (!fps) return bad;
  }
  if (!bool(p.c_work) || !bool(p.c_true) || !bool(p.c_pics)) return bad;
  return {
    data: {
      name_en: s('name_en'),
      name_zh: s('name_zh') || null,
      hkid,
      dob: s('dob'),
      phone: s('phone'),
      whatsapp: p.whatsapp === true,
      email: s('email').toLowerCase(),
      district: s('district'),
      skills,
      experience: s('experience'),
      languages,
      bio,
      days,
      slots,
      hours_per_week: s('hours_per_week'),
      available_from: s('available_from'),
      anywhere,
      areas,
      rate,
      em_name: s('em_name'),
      em_phone: s('em_phone'),
      fps,
      marketing: p.c_mkt === true,
      pics_version: s('pics_version').slice(0, 40) || null,
      ui_lang: UI.includes(s('ui_lang')) ? s('ui_lang') : null
    }
  };
}
