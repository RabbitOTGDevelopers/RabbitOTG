/* Data layer. Three modes, chosen automatically:
   - Cloudflare: when the site is hosted with the /api functions from this project (the site asks /api/health).
   - Supabase:   when supabaseUrl and supabaseAnonKey are set in config.js (the alternative backend).
   - Preview:    otherwise. Only a registration COUNT is kept, in this browser, so the form can be demonstrated. */
const Store = (() => {
  const sb = !!(CONFIG.supabaseUrl && CONFIG.supabaseAnonKey);
  let mode = sb ? 'live' : 'probing',
    api = sb ? 'supabase' : null;
  const base = (CONFIG.supabaseUrl || '').replace(/\/$/, '');
  const headers = { apikey: CONFIG.supabaseAnonKey, 'Content-Type': 'application/json' };
  // The older "anon" key is a JWT and is also sent as a bearer token. The newer "publishable" key (sb_publishable_...) goes in apikey only.
  if (/^eyJ/.test(CONFIG.supabaseAnonKey || '')) headers['Authorization'] = 'Bearer ' + CONFIG.supabaseAnonKey;
  // Calls a Supabase database function (alternative backend only).
  async function rpc(fn, body) {
    const r = await fetch(base + '/rest/v1/rpc/' + fn, { method: 'POST', headers, body: JSON.stringify(body || {}) });
    if (!r.ok) throw new Error('http ' + r.status);
    return r.json();
  }
  // Cloudflare mode when /api/health on this site answers ok:true; otherwise preview.
  async function probe() {
    try {
      const r = await fetch('/api/health', { cache: 'no-store' }),
        j = await r.json();
      if (j && j.ok === true) {
        mode = 'live';
        api = 'cf';
        if (typeof Captcha !== 'undefined') Captcha.setKey(j.turnstile); // CAPTCHA on the code buttons (js/captcha.js)
        return;
      }
    } catch (e) {}
    mode = 'preview';
  }
  // Every method waits for this, so callers never see the 'probing' mode.
  const ready = sb ? Promise.resolve() : probe();
  const KEY = 'rabbitotg-preview-count';
  // Preview mode keeps a pretend count in this browser only.
  const read = () => {
    try {
      return +localStorage.getItem(KEY) || 0;
    } catch (e) {
      return 0;
    }
  };
  // POSTs JSON to the site's own /api and returns the JSON answer; a network failure becomes {ok:false, error:'network'}.
  const post = async (path, body) => {
    try {
      const r = await fetch(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      return await r.json();
    } catch (e) {
      return { ok: false, error: 'network' };
    }
  };
  return {
    get mode() {
      return mode;
    },
    ready,
    /* Number of registered workers, or null when it cannot be read. */
    async count() {
      await ready;
      if (api === 'cf') {
        try {
          const r = await fetch('/api/count', { cache: 'no-store' });
          if (!r.ok) return null;
          const n = await r.json();
          return typeof n === 'number' ? n : null;
        } catch (e) {
          return null;
        }
      }
      if (api === 'supabase') {
        try {
          const n = await rpc('worker_count');
          return typeof n === 'number' ? n : null;
        } catch (e) {
          return null;
        }
      }
      return read();
    },
    /* Email codes on the forms (kind: 'worker' or 'customer'). Resolve {ok:true} or {ok:false,error}. Preview: nothing is sent and the code is 123456.
       The Supabase backend has no codes (codes is false), so the form skips the step there. */
    get codes() {
      return api !== 'supabase';
    },
    async sendCode(email, lang, kind, captcha) {
      await ready;
      if (api === 'cf') return post('/api/email/send', { email, lang, for: kind, captcha });
      await new Promise(r => setTimeout(r, 500));
      return { ok: true };
    },
    async checkCode(email, code, kind) {
      await ready;
      if (api === 'cf') return post('/api/email/check', { email, code, for: kind });
      await new Promise(r => setTimeout(r, 400));
      return code === '123456' ? { ok: true } : { ok: false, error: 'bad_code' };
    },
    /* Customer sign-up (#signup): creates the account the customer app signs in to. Not available on the Supabase backend. */
    async signup(p) {
      await ready;
      if (api === 'cf') return post('/api/signup', p);
      if (api === 'supabase') return { ok: false, error: 'unavailable' };
      await new Promise(r => setTimeout(r, 600));
      return { ok: true, preview: true };
    },
    /* Send one registration. Resolves {ok:true,ref,count} or {ok:false,error:'duplicate'|'invalid'|'email_unconfirmed'|'rate'|'server'|'network'}. */
    async register(p) {
      await ready;
      if (api === 'cf') return post('/api/register', p);
      if (api === 'supabase') {
        try {
          return await rpc('register_worker', { p });
        } catch (e) {
          return { ok: false, error: 'network' };
        }
      }
      await new Promise(r => setTimeout(r, 700));
      let n = read() + 1;
      try {
        localStorage.setItem(KEY, n);
      } catch (e) {}
      return { ok: true, ref: 'RB-' + Math.random().toString(36).slice(2, 8).toUpperCase(), count: n, preview: true };
    }
  };
})();
