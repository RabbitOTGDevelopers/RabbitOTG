// Push notifications to the Android apps through Firebase Cloud Messaging (FCM HTTP v1). Android only for now:
// iPhone needs a paid Apple developer account (owner reminder in CLAUDE.md).
//
// How it works:
//  - The apps send their device token after sign-in (POST /api/v1/push/register); push_tokens keeps it per user and app.
//  - Events (a new matching job, a helper accepted, a message...) call notify(), which only QUEUES a row in push_queue.
//  - deliver() sends queued rows. It runs after app API requests that queued something (in the background) and every
//    minute from the timer (functions/api/cron.js, called by the small Worker in cron/). The queue exists because the
//    free plan allows only 50 outside calls per request, and each notification is one call to Google.
//  - Nothing is queued while the secret FCM_SERVICE_ACCOUNT (the Firebase service account JSON) is missing.
// Notification texts never contain addresses or chat text: they show on the lock screen.
import { nowIso } from './core.js';

const enabled = env => !!env.FCM_SERVICE_ACCOUNT;
const TRIES = 5; // a row is given up after this many failed sends
const PER_USER = 3; // devices notified per user and app (the most recently registered)

/* ---------- message texts: {placeholders} come from the row's vars, plus {when}/{time} from the task start ---------- */
const TEXT = {
  new_job: {
    en: ['New job: {title}', '{district}, {when}. You earn HK$ {earn}. First to accept gets it.'],
    zh: ['新工作：{title}', '{district}，{when}。你可賺 HK$ {earn}。先接先得。'],
    cn: ['新工作：{title}', '{district}，{when}。你可赚 HK$ {earn}。先接先得。']
  },
  accepted: {
    en: ['{name} accepted your task', '"{title}", {when}. You can chat with them in the app.'],
    zh: ['{name} 接了你的任務', '「{title}」，{when}。你可以在應用程式內與對方聊天。'],
    cn: ['{name} 接了你的任务', '「{title}」，{when}。你可以在应用内与对方聊天。']
  },
  helper_cancelled: {
    en: ['Your helper cancelled', '"{title}" is open again for other helpers. Your payment stays on hold.'],
    zh: ['你的幫手取消了', '「{title}」已重新開放給其他幫手。款項會繼續預留。'],
    cn: ['你的帮手取消了', '「{title}」已重新开放给其他帮手。款项会继续预留。']
  },
  customer_cancelled: {
    en: ['Job cancelled by the customer', '"{title}", {when}. You do not need to go.'],
    zh: ['客戶取消了工作', '「{title}」，{when}。你不用前往。'],
    cn: ['客户取消了工作', '「{title}」，{when}。你不用前往。']
  },
  message: {
    en: ['New message from {name}', 'About "{title}". Open the app to read it.'],
    zh: ['{name} 傳來新訊息', '關於「{title}」。打開應用程式查看。'],
    cn: ['{name} 发来新消息', '关于「{title}」。打开应用查看。']
  },
  reported_by_customer: {
    en: ['The customer reported a problem', '"{title}". RabbitOTG will look at it and contact you.'],
    zh: ['客戶報告了問題', '「{title}」。RabbitOTG 會跟進並聯絡你。'],
    cn: ['客户报告了问题', '「{title}」。RabbitOTG 会跟进并联系你。']
  },
  reported_by_worker: {
    en: ['Your helper reported a problem', '"{title}". RabbitOTG will contact you. Your payment stays on hold.'],
    zh: ['幫手報告了問題', '「{title}」。RabbitOTG 會聯絡你。款項會繼續預留。'],
    cn: ['帮手报告了问题', '「{title}」。RabbitOTG 会联系你。款项会继续预留。']
  },
  reminder: {
    en: ['Your job starts at {time}', '"{title}" in {district}. Open the app for the address.'],
    zh: ['你的工作在 {time} 開始', '「{title}」，{district}。打開應用程式查看地址。'],
    cn: ['你的工作在 {time} 开始', '「{title}」，{district}。打开应用查看地址。']
  },
  please_confirm: {
    en: ['The job time is over', 'Please confirm "{title}" is done, or report a problem.'],
    zh: ['工作時間已過', '請確認「{title}」已完成，或報告問題。'],
    cn: ['工作时间已过', '请确认「{title}」已完成，或报告问题。']
  },
  expired: {
    en: ['No helper took your task', '"{title}" has expired. The amount held on your card is released.'],
    zh: ['沒有幫手接你的任務', '「{title}」已過期。預留在你信用卡上的款項已解除。'],
    cn: ['没有帮手接你的任务', '「{title}」已过期。预留在你信用卡上的款项已解除。']
  },
  earned: {
    en: ['Job completed: HK$ {earn} added', '"{title}". RabbitOTG will pay you by FPS.'],
    zh: ['工作完成：已計入 HK$ {earn}', '「{title}」。RabbitOTG 會以轉數快付款給你。'],
    cn: ['工作完成：已计入 HK$ {earn}', '「{title}」。RabbitOTG 会以转数快付款给你。']
  },
  auto_confirmed: {
    en: ['Job confirmed', '"{title}" was confirmed and your helper was paid from the amount held.'],
    zh: ['工作已確認', '「{title}」已確認，款項已從預留金額付給幫手。'],
    cn: ['工作已确认', '「{title}」已确认，款项已从预留金额付给帮手。']
  },
  released_customer: {
    en: ['Task cancelled, money released', '"{title}": the amount held on your card is released.'],
    zh: ['任務已取消，款項已解除', '「{title}」：預留在你信用卡上的款項已解除。'],
    cn: ['任务已取消，款项已解除', '「{title}」：预留在你信用卡上的款项已解除。']
  },
  released_worker: {
    en: ['Job cancelled by RabbitOTG', '"{title}". We looked at the reported problem.'],
    zh: ['RabbitOTG 取消了工作', '「{title}」。我們已跟進所報告的問題。'],
    cn: ['RabbitOTG 取消了工作', '「{title}」。我们已跟进所报告的问题。']
  },
  dismissed: {
    en: ['The problem report was closed', '"{title}" carries on as normal.'],
    zh: ['問題報告已結束', '「{title}」會照常進行。'],
    cn: ['问题报告已结束', '「{title}」会照常进行。']
  },
  paid: {
    en: ['You were paid HK$ {amount}', 'For "{title}", by FPS.'],
    zh: ['已付款 HK$ {amount} 給你', '「{title}」，以轉數快付款。'],
    cn: ['已付款 HK$ {amount} 给你', '「{title}」，以转数快付款。']
  }
};
export const PUSH_KINDS = Object.keys(TEXT);

// District names in Chinese (the server stores the English ones; the apps translate them the same way).
const DISTRICT_ZH = {
  'Central and Western': '中西區',
  'Wan Chai': '灣仔',
  Eastern: '東區',
  Southern: '南區',
  'Yau Tsim Mong': '油尖旺',
  'Sham Shui Po': '深水埗',
  'Kowloon City': '九龍城',
  'Wong Tai Sin': '黃大仙',
  'Kwun Tong': '觀塘',
  'Kwai Tsing': '葵青',
  'Tsuen Wan': '荃灣',
  'Tuen Mun': '屯門',
  'Yuen Long': '元朗',
  North: '北區',
  'Tai Po': '大埔',
  'Sha Tin': '沙田',
  'Sai Kung': '西貢',
  Islands: '離島'
};
const DISTRICT_CN = {
  東區: '东区',
  灣仔: '湾仔',
  中西區: '中西区',
  南區: '南区',
  深水埗: '深水埗',
  九龍城: '九龙城',
  黃大仙: '黄大仙',
  觀塘: '观塘',
  葵青: '葵青',
  荃灣: '荃湾',
  屯門: '屯门',
  北區: '北区',
  西貢: '西贡',
  離島: '离岛'
};
const districtIn = (d, lang) => {
  if (lang === 'en' || !DISTRICT_ZH[d]) return d;
  const zh = DISTRICT_ZH[d];
  return lang === 'cn' ? DISTRICT_CN[zh] || zh : zh;
};
// "Sat 21 Nov, 14:00" (en) or "11月21日 (六) 14:00" (zh/cn), in Hong Kong time (UTC+8, no daylight saving).
const two = n => String(n).padStart(2, '0');
function hkTime(iso, lang, timeOnly = false) {
  const d = new Date(Date.parse(iso) + 8 * 3600e3);
  if (isNaN(d)) return '';
  const time = `${two(d.getUTCHours())}:${two(d.getUTCMinutes())}`;
  if (timeOnly) return time;
  if (lang === 'en')
    return `${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getUTCDay()]} ${d.getUTCDate()} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getUTCMonth()]}, ${time}`;
  return `${d.getUTCMonth() + 1}月${d.getUTCDate()}日 (${'日一二三四五六'[d.getUTCDay()]}) ${time}`;
}
/* The title and body of one notification in one language ('en', 'zh' or 'cn'). */
export function render(kind, vars, lang) {
  const l = ['en', 'zh', 'cn'].includes(lang) ? lang : 'en';
  const v = {
    ...vars,
    district: districtIn(vars.district || '', l),
    when: vars.starts_at ? hkTime(vars.starts_at, l) : '',
    time: vars.starts_at ? hkTime(vars.starts_at, l, true) : ''
  };
  const fill = s => s.replace(/\{(\w+)\}/g, (m, k) => (v[k] === undefined || v[k] === null ? '' : String(v[k])));
  const [title, body] = (TEXT[kind] || TEXT.dismissed)[l];
  return { title: fill(title).slice(0, 120), body: fill(body).slice(0, 240) };
}

/* ---------- queueing ---------- */
let queued = false; // set when this isolate queued something, so the request flushes the queue afterwards
export const takeQueued = () => {
  const q = queued;
  queued = false;
  return q;
};
// The facts about a task that notification texts may use (never the address or descriptions).
const taskVars = (t, extra = {}) => ({
  title: String(t.title || '').slice(0, 60),
  district: t.district,
  starts_at: t.starts_at,
  ...extra
});
/* Queues one notification of [kind] for each user in [userIds] who has the [app] ('customer' or 'worker') on a phone.
   once: queue it only if this user has not had this kind for this task yet (the reminder).
   unsent: skip it while the same notification is still waiting to be sent (chat messages). Never throws. */
export async function notify(env, userIds, app, kind, t, extra = {}, { once = false, unsent = false } = {}) {
  if (!enabled(env)) return;
  try {
    const vars = JSON.stringify(taskVars(t, extra)),
      at = nowIso();
    const stmts = [...new Set(userIds.filter(Boolean))].map(uid =>
      env.DB.prepare(
        `insert into push_queue (user_id,app,kind,task_id,vars,created_at)
         select ?,?,?,?,?,? where exists (select 1 from push_tokens where user_id = ? and app = ?)
         ${once || unsent ? `and not exists (select 1 from push_queue where user_id = ? and kind = ? and task_id = ?${unsent ? ' and sent_at is null' : ''})` : ''}`
      ).bind(uid, app, kind, t.id, vars, at, uid, app, ...(once || unsent ? [uid, kind, t.id] : []))
    );
    if (stmts.length) {
      await env.DB.batch(stmts);
      queued = true;
    }
  } catch (e) {
    console.error('push queue', kind, e && e.message);
  }
}
/* A new job (or one a worker gave back): every active worker it matches, as in the feed (lib/app/api.js feed):
   skill (or 'other') and area (or anywhere), not the customer, not a worker who cancelled it. */
export async function notifyNewJob(env, t, feePct) {
  if (!enabled(env) || Date.parse(t.starts_at) <= Date.now()) return;
  try {
    const rows =
      (
        await env.DB.prepare(
          `select distinct u.id, w.skills, w.areas, w.anywhere from workers w join users u on u.email = w.email
           join push_tokens p on p.user_id = u.id and p.app = 'worker'
           where w.status in ('verified','active') and u.id <> ? and u.id not in (select worker_user_id from task_dropouts where task_id = ?)
           union
           select distinct u.id, a.skills, a.areas, a.anywhere from worker_apps a join users u on u.id = a.user_id
           join push_tokens p on p.user_id = u.id and p.app = 'worker'
           where a.status = 'verified' and u.id <> ? and u.id not in (select worker_user_id from task_dropouts where task_id = ?)`
        )
          .bind(t.customer_id, t.id, t.customer_id, t.id)
          .all()
      ).results || [];
    const list = s => {
      try {
        return JSON.parse(s) || [];
      } catch (e) {
        return [];
      }
    };
    const fit = rows.filter(
      w =>
        (t.category === 'other' || list(w.skills).includes(t.category)) &&
        (w.anywhere || list(w.areas).includes(t.district))
    );
    const earn = Math.round((t.price_cents - Math.round((t.price_cents * feePct) / 100)) / 100);
    await notify(
      env,
      fit.map(w => w.id),
      'worker',
      'new_job',
      t,
      { earn }
    );
  } catch (e) {
    console.error('push new job', e && e.message);
  }
}

/* ---------- registering a phone ---------- */
export async function registerToken(env, userId, token, app, lang) {
  const at = nowIso();
  await env.DB.prepare(
    'insert into push_tokens (token,user_id,app,lang,updated_at) values (?,?,?,?,?) on conflict (token) do update set user_id = excluded.user_id, app = excluded.app, lang = excluded.lang, updated_at = excluded.updated_at'
  )
    .bind(token, userId, app, lang, at)
    .run();
  // keep the 5 most recent phones per user and app
  await env.DB.prepare(
    'delete from push_tokens where user_id = ? and app = ? and token not in (select token from push_tokens where user_id = ? and app = ? order by updated_at desc limit 5)'
  )
    .bind(userId, app, userId, app)
    .run();
}
export const unregisterToken = (env, userId, token) =>
  env.DB.prepare('delete from push_tokens where token = ? and user_id = ?').bind(token, userId).run();

/* ---------- sending ---------- */
// base64url of bytes or a string
const b64u = x =>
  btoa(typeof x === 'string' ? x : String.fromCharCode(...new Uint8Array(x)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
/* A Google access token for FCM: a JWT signed with the service account's private key, exchanged at its token_uri.
   Kept in app_cache (about an hour) so most requests do not ask Google again. Costs one outside call when fetched. */
async function accessToken(env, sa, budget) {
  const c = await env.DB.prepare("select value, expires_at from app_cache where key = 'fcm_token'").first();
  if (c && c.expires_at > Date.now() + 120e3) return c.value;
  budget.left--;
  const now = Math.floor(Date.now() / 1000);
  const head = b64u(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = b64u(
    JSON.stringify({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: sa.token_uri,
      iat: now,
      exp: now + 3600
    })
  );
  const pem = sa.private_key.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  const der = Uint8Array.from(atob(pem), ch => ch.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, [
    'sign'
  ]);
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(`${head}.${claims}`));
  const res = await fetch(sa.token_uri, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${head}.${claims}.${b64u(sig)}`
    }).toString()
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || !j.access_token) throw new Error('fcm auth ' + res.status + ' ' + (j.error || ''));
  await env.DB.prepare(
    "insert into app_cache (key,value,expires_at) values ('fcm_token',?,?) on conflict (key) do update set value = excluded.value, expires_at = excluded.expires_at"
  )
    .bind(j.access_token, Date.now() + (j.expires_in || 3600) * 1000)
    .run();
  return j.access_token;
}
/* Sends queued notifications, at most about [max] calls to Google. A row is claimed before sending; if Google or the
   network fails it is put back (up to TRIES times). A phone Google no longer knows (app removed) is forgotten.
   Returns how many notifications were sent. Never throws. */
export async function deliver(env, max = 8) {
  if (!enabled(env)) return 0;
  let sent = 0;
  const budget = { left: max };
  try {
    const sa = JSON.parse(env.FCM_SERVICE_ACCOUNT);
    sa.token_uri = sa.token_uri || 'https://oauth2.googleapis.com/token';
    const api = (env.FCM_API_BASE || 'https://fcm.googleapis.com') + `/v1/projects/${sa.project_id}/messages:send`;
    let token = null;
    while (budget.left > PER_USER) {
      const row = await env.DB.prepare(
        `update push_queue set sent_at = ?, tries = tries + 1 where id = (select id from push_queue where sent_at is null and tries < ${TRIES} order by id limit 1) returning *`
      )
        .bind(nowIso())
        .first();
      if (!row) break;
      const phones =
        (
          await env.DB.prepare(
            `select token, lang from push_tokens where user_id = ? and app = ? order by updated_at desc limit ${PER_USER}`
          )
            .bind(row.user_id, row.app)
            .all()
        ).results || [];
      let retry = false;
      for (const p of phones) {
        try {
          token = token || (await accessToken(env, sa, budget));
          const { title, body } = render(row.kind, JSON.parse(row.vars || '{}'), p.lang);
          budget.left--;
          const res = await fetch(api, {
            method: 'POST',
            headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
            body: JSON.stringify({
              message: {
                token: p.token,
                notification: { title, body },
                data: { task_id: row.task_id || '', kind: row.kind, app: row.app },
                android: {
                  priority: 'HIGH',
                  // one notification per chat instead of one per message
                  notification: row.kind === 'message' ? { tag: 'chat-' + row.task_id } : {}
                }
              }
            })
          });
          if (res.ok) sent++;
          else {
            const j = await res.json().catch(() => ({}));
            const code = JSON.stringify((j.error && j.error.details) || '') + ' ' + ((j.error && j.error.status) || '');
            if (
              res.status === 404 ||
              /UNREGISTERED|registration-token-not-registered/.test(code) ||
              (res.status === 400 && /INVALID_ARGUMENT/.test(code))
            )
              await env.DB.prepare('delete from push_tokens where token = ?').bind(p.token).run();
            else {
              console.error('push send', res.status, code);
              if (res.status === 401) token = null;
              if (res.status >= 500 || res.status === 429 || res.status === 401) retry = true;
            }
          }
        } catch (e) {
          console.error('push send', e && e.message);
          retry = true;
          break;
        }
      }
      if (retry) {
        await env.DB.prepare('update push_queue set sent_at = null where id = ?').bind(row.id).run();
        break; // try again on the next run
      }
    }
  } catch (e) {
    console.error('push deliver', e && e.message);
  }
  return sent;
}
/* Housekeeping for the timer: forgets queue rows older than 2 days. */
export const cleanQueue = env =>
  env.DB.prepare('delete from push_queue where created_at < ?')
    .bind(new Date(Date.now() - 2 * 864e5).toISOString())
    .run();
