/* captcha.html: shows Cloudflare Turnstile and hands the one-time token to the app (Flutter web view channel
   "RabbitCaptcha"). Sends "error" when the check cannot run. ?lang=en|zh|cn picks the language. */
(() => {
  const send = m => window.RabbitCaptcha && window.RabbitCaptcha.postMessage(m);
  const lang = new URLSearchParams(location.search).get('lang');
  const TEXT = {
    en: ['Checking that you are not a robot…', 'This could not be checked. Close this and try again.'],
    zh: ['正在確認你不是機械人…', '未能完成確認。請關閉後再試一次。'],
    cn: ['正在确认你不是机器人…', '未能完成确认。请关闭后再试一次。']
  }[lang] || ['Checking that you are not a robot…', 'This could not be checked. Close this and try again.'];
  const msg = document.getElementById('msg');
  msg.textContent = TEXT[0];
  document.documentElement.lang = lang === 'zh' ? 'zh-HK' : lang === 'cn' ? 'zh-CN' : 'en';
  const fail = () => {
    msg.textContent = TEXT[1];
    send('error');
  };
  fetch('/api/health', { cache: 'no-store' })
    .then(r => r.json())
    .then(j => {
      if (!j.turnstile) return send('off'); // the CAPTCHA is not switched on: the app goes ahead without it
      const s = document.createElement('script');
      s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      s.onerror = fail;
      s.onload = () =>
        window.turnstile.render('#box', {
          sitekey: j.turnstile,
          language: { zh: 'zh-tw', cn: 'zh-cn' }[lang] || 'en',
          callback: token => send(token),
          'error-callback': () => {
            fail();
            return true;
          }
        });
      document.head.append(s);
    })
    .catch(fail);
})();
