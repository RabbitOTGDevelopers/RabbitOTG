/* Cloudflare Turnstile CAPTCHA for the code buttons on the website forms (server side: lib/captcha.js).
   Off until the server gives a site key (/api/health "turnstile", read by store.js). It is usually invisible: Cloudflare
   checks the browser in the background and shows a checkbox under the email field only when it is unsure.
   Captcha.token(anchor) resolves a fresh one-time token ('' when the CAPTCHA is off) or rejects with 'captcha_failed'. */
const Captcha = (() => {
  let siteKey = null,
    loading = null;
  const boxes = {}; // anchor id -> {box, id (Turnstile widget id), done, fail}
  const lang = () => ({ zh: 'zh-tw', cn: 'zh-cn' })[typeof LANG === 'string' ? LANG : 'en'] || 'en';
  // Loads Cloudflare's script once, only when a code is first requested.
  function load() {
    loading =
      loading ||
      new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
        s.async = true;
        s.onload = resolve;
        s.onerror = () => {
          loading = null;
          reject('captcha_failed');
        };
        document.head.append(s);
      });
    return loading;
  }
  return {
    setKey(k) {
      siteKey = k || null;
    },
    get on() {
      return !!siteKey;
    },
    async token(anchor) {
      if (!siteKey) return '';
      await load();
      return new Promise((resolve, reject) => {
        let w = boxes[anchor.id];
        if (!w) {
          const box = document.createElement('div');
          box.className = 'captcha';
          anchor.after(box); // under the email row; empty unless Cloudflare needs a click
          w = boxes[anchor.id] = { box };
          w.id = window.turnstile.render(box, {
            sitekey: siteKey,
            execution: 'execute',
            appearance: 'interaction-only',
            language: lang(),
            callback: t => w.done && w.done(t),
            'error-callback': () => {
              if (w.fail) w.fail();
              return true; // handled here: the person sees our message
            },
            'expired-callback': () => window.turnstile.reset(w.id)
          });
        } else window.turnstile.reset(w.id); // a token works once: start a new check
        w.done = t => ((w.done = w.fail = null), resolve(t));
        w.fail = () => ((w.done = w.fail = null), reject('captcha_failed'));
        window.turnstile.execute(w.box);
      });
    }
  };
})();
