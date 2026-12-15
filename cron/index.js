// Every minute: asks the website to run its timed work (functions/api/cron.js): task time rules, job reminders and
// sending queued notifications. SITE_URL and CRON_SECRET are set by tools/setup.mjs.
export default {
  async scheduled(event, env, ctx) {
    const res = await fetch(env.SITE_URL.replace(/\/$/, '') + '/api/cron', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + env.CRON_SECRET }
    });
    if (!res.ok) console.error('timer', res.status, (await res.text()).slice(0, 200));
  }
};
