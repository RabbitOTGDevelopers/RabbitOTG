# RabbitOTG project guide

The complete explanation of this codebase, written so that an AI assistant (or a developer) starting with no memory of
earlier work can understand it and change it safely. Read this first, then the files a task touches.
`CLAUDE.md` holds the standing rules and the owner's open reminders; `docs/CHANGELOG.md` holds the dated history and
the reasons behind past decisions.

Contents: 1 What it is · 2 Architecture · 3 File map · 4 Database · 5 HTTP API · 6 Main flows · 7 Website internals ·
8 App internals · 9 Settings and secrets · 10 Deploying and operating · 11 Testing · 12 Conventions ·
13 How to make common changes · 14 Known limits and decisions · 15 Glossary

---

## 1. What it is

RabbitOTG (Rabbit On The Go) is an on-demand helper marketplace for Hong Kong, pre-launch. Customers post short paid
tasks (event help, cleaning, moving, tutoring, elderly care...) and registered workers ("partners") nearby take them.

- **Website** (`public/`, rabbitotg.com): marketing home page, **worker registration** (`#join`, the launch feature
  toward a 1,000-worker goal), **customer sign-up** (`#signup`), privacy statement (`#privacy`), owner admin page
  (`/admin.html`). The website's AI chat and manual-hiring form are **labelled demos**: they send nothing.
- **Two Flutter apps** (`apps/`): **RabbitOTG** for customers (post a task through an AI assistant or a form, pay
  by card, chat, confirm, rate) and **RabbitOTG Partner** for workers (see matching jobs, accept, do, get rated,
  see earnings). Neither is in an app store yet; never built for a real phone yet.
- **Backend**: Cloudflare Pages Functions + a D1 (SQLite) database, all on Cloudflare's free plan. Outside services:
  **Resend** (emails the 6-digit codes), **Stripe** (card payments, test mode), **Cloudflare Workers AI** (the AI
  assistant).
- Languages everywhere: English, Traditional Chinese (Hong Kong), Simplified Chinese.
- The owner is RabbitOTG's founder; they work through an AI assistant and run the deploy scripts on Windows.

## 2. Architecture

```
 Browser ──> rabbitotg.com (Cloudflare Pages)
             ├─ public/            static website: index.html, admin.html, pay-done.html, css/, js/, assets/
             └─ functions/api/     backend endpoints (Pages Functions = Workers), shared code in lib/
                    │
                    ├─ D1 database "rabbitotg" (binding DB): tables in db/schema.sql + db/app.sql
                    ├─ Resend API      (lib/otp.js)        code emails
                    ├─ Stripe API      (lib/app/stripe.js) Checkout with manual capture, webhook
                    ├─ Workers AI      (lib/ai.js)         binding AI, model Gemma 4
                    └─ Firebase (FCM)  (lib/app/push.js)   push notifications to the Android apps
 Phone apps ──> the same site: /api/v1/* (lib/app/api.js)
 Timer Worker "rabbitotg-timer" (cron/) ──every minute──> POST /api/cron (functions/api/cron.js)
```

- One deployable unit: `tools/setup.mjs` runs `wrangler pages deploy public` with `functions/` beside it; Cloudflare
  routes `/api/...` to the matching file in `functions/api/` and everything else to `public/`.
- No build step anywhere on the web side: plain HTML, CSS and browser JavaScript; backend files are ES modules that
  Wrangler bundles on deploy.
- The apps talk only to `https://rabbitotg.com/api/v1/*` (overridable with `--dart-define=API_BASE=...`).
- Identity: one **account** per email (`users`). A worker's **registration** (`workers`) is separate and is linked to
  the account by the **same email**. One person can be customer and worker with one account.

## 3. File map

```
CLAUDE.md                  rules, owner reminders, pointers (Claude Code reads it automatically)
README.md                  owner-facing launch and operation steps (Windows)
docs/PROJECT_GUIDE.md      this file
docs/CHANGELOG.md          dated history of changes and decisions
wrangler.toml              Cloudflare project: D1 binding DB, Workers AI binding AI (setup fills database_id)
setup.cmd, stripe-setup.cmd  double-click launchers for the two setup scripts
.prettierrc.json, .prettierignore   code formatting (see 12)

public/                    THE WEBSITE (served as is)
  index.html               every website page in one document: #v-home, #v-join, #v-signup, #v-privacy, the icon
                           sprite (<symbol id="i-...">), the privacy statement template #tpl-pics, script tags
  admin.html, css/admin.css, js/admin.js   owner admin page: tabs Workers (registrations, CSV), Tasks (reported
                                           problems to decide, all tasks), Payouts (owed / mark paid)
  pay-done.html            where Stripe sends people back after paying (tells them to return to the app)
  _headers                 security headers (CSP etc.) and caching: /assets/* cached for a year
  favicon.ico, assets/     images (logos/icons built from brand/ by tools/make_icons.py)
  css/styles.css           all website styles; the phone-only block is at the end
  js/config.js             site settings: goal, shareUrl, contactEmail, legalReviewed, picsVersion
  js/i18n.js               translation system + the Traditional Chinese dictionary ZH (English text is the key)
  js/i18n.cn.js            GENERATED Simplified Chinese (tools/make_cn.py)
  js/store.js              data layer: Cloudflare / Supabase / preview mode, all calls to /api
  js/emailcode.js          shared email-code UI for both forms
  js/main.js               home page, demos, milestone, page switching, scroll reveal
  js/join.js               worker registration form (4 steps)
  js/signup.js             customer sign-up form

functions/api/             BACKEND ENDPOINTS (file path = URL)
  register.js              POST /api/register           worker registration
  signup.js                POST /api/signup             customer account from the website
  count.js                 GET  /api/count              registered-worker count (milestone)
  health.js                GET  /api/health             is the backend set up? (website picks its mode)
  email/send.js, check.js  POST /api/email/send|check   website form email codes
  admin/[action].js        /api/admin/list|status|delete   registrations (admin token)
  admin/tasks.js           GET|POST /api/admin/tasks    latest app tasks with reports / decide a reported problem
  admin/payouts.js         GET|POST /api/admin/payouts  what is owed to workers / mark paid
  v1/[[route]].js          /api/v1/*  -> lib/app/api.js (the apps' API; passes waitUntil for notifications)
  cron.js                  POST /api/cron               the every-minute timer's work (CRON_SECRET)

lib/                       SHARED BACKEND CODE
  http.js                  json() response helper, clientIp()
  crypto.js                AES-GCM encrypt/decrypt (HKID), HMAC, random hex, constant-time compare
  validate.js              worker registration rules (DISTRICTS, SKILLS, HKID check digit, normFps)
  admin.js                 adminGuard(): ADMIN_TOKEN check + lockout
  otp.js                   6-digit email codes (send, check, confirmations), Resend; endpoint() wrapper
  ai.js                    the ONLY file that knows the AI provider (Workers AI, model, JSON mode)
  app/core.js              ApiError/fail, sessions, authUser, phone/str helpers, workerRow/activeWorker, feePct
  app/api.js               the apps' router and handlers (auth, me, tasks, worker, chat, assistant, webhook)
  app/assistant.js         AI task assistant: instructions, JSON schema, checks, readStart()
  app/stripe.js            Stripe over fetch, webhook signature check
  ../captcha.js            Cloudflare Turnstile check for code emails (on when both TURNSTILE_* are set)
  app/push.js              notifications: message texts (en/zh/cn), queue, FCM HTTP v1 sender (signed JWT), tokens

cron/                      the timer: a separate tiny Worker (wrangler.toml with a "* * * * *" trigger, index.js)

db/schema.sql              website tables (workers, worker_payout, email codes, admin lockout)
db/app.sql                 app tables (users, sessions, tasks, messages, ratings, payouts, ai_log, user_consents,
                           task_extra, task_reports, task_dropouts, push_tokens, push_queue, app_cache)
supabase/schema.sql        OLD alternative backend, unused and out of date (see 14)

apps/                      FLUTTER (Android first, iOS from the same code)
  README.md                owner-facing: what the apps do, switching on Stripe, building, money flow
  rabbit_core/lib/src/     shared package used by both apps:
    api.dart               ApiClient: every /api/v1 call; ApiException(code)
    app_state.dart         AppState (ChangeNotifier): token in secure storage, me, language, sign-in state
    models.dart            UserInfo, Me, WorkerInfo, Task, ChatMessage, Earnings, TaskDraft, AssistantTurn
    login_screen.dart      log in / sign up with email + code; new-account step with consent
    widgets.dart           errorText(), guarded(), AsyncView, TaskCard, ProfileBody, PhoneField, ...
    chat_screen.dart, rate_dialog.dart, theme.dart (Brand colours), format.dart (hkd, dates, phone, bank account)
    constants.dart         categories, districts, limits, siteUrl, picsVersion
    i18n.dart, zh_hant.dart, zh_hans.dart   tr() + GENERATED dictionaries (tools/make_app_i18n.py)
  customer/lib/            main.dart, screens/home.dart, assistant.dart (AI chat), post_task.dart (form),
                           task_detail.dart (pay, cancel, chat, confirm, rate)
  worker/lib/              main.dart, screens/gate.dart (not registered / waiting / rejected / verified = jobs),
                           welcome.dart, apply.dart (in-app application), gate.dart, home.dart (jobs with filters, my jobs, wallet, menu), job.dart, bank.dart (bank details card)
  */test/                  widget tests with a fake server; rabbit_core/test/live_api_test.dart = real client vs local server

tools/
  setup.mjs                one-command Cloudflare setup + deploy (safe to re-run)
  stripe-setup.mjs         connect Stripe test mode: key check, webhook creation, secrets, redeploy
  backup.mjs               export the D1 database to backups/
  make_cn.py               Traditional -> Simplified website dictionary (OpenCC + Mainland wording fixes)
  make_app_i18n.py         app translations: holds the Traditional dictionary, writes zh_hant/zh_hans.dart
  make_icons.py            every logo/icon/favicon/app icon from brand/

tests/
  run-local.sh             runs everything below against a fresh local server (see 11)
  api.test.mjs             website endpoints (registration, codes, sign-up, admin, FPS)
  app.test.mjs             app API (auth, consent, tasks, payments, matching, chat, assistant, payouts)
  assistant.unit.mjs       readStart() date/time reading, no server needed
  mock-stripe.mjs, mock-ai.mjs   stand-ins for Stripe and Workers AI

brand/                     official brand kit (logos, icons, guidelines PDF); source for make_icons.py
```

## 4. Database

D1 (SQLite). Times are ISO strings in UTC (`2026-11-09T02:00:00.000Z`), except the `INTEGER` columns marked as
milliseconds. JSON lists are stored as text. Money is integer **HK cents**.

**Migrations:** the schema files only use `CREATE TABLE/INDEX IF NOT EXISTS` and are re-run by every
`tools/setup.mjs`. They can add new tables and indexes but cannot change an existing table (SQLite `ALTER TABLE ADD
COLUMN` is not idempotent and would fail on the second run). New data for an existing table therefore goes in a new
table keyed by the old one (example: `worker_payout` keyed by `workers.ref`).

### db/schema.sql (website)
| Table | Purpose and key columns |
|---|---|
| `workers` | One worker registration. `ref` RB-XXXXXX (public reference), `status` new/contacted/verified/rejected (only **verified** sees jobs; rejected is not counted; the old `active` was merged into verified on 2026-11-25: db/schema.sql converts old rows, and the server still treats `active` like verified), `name_en`, `name_zh`, `hkid_hash` (HMAC, UNIQUE, blocks duplicates), `hkid_enc` (AES-GCM), `hkid_masked`, `dob`, `phone` (+852..., UNIQUE), `email` (UNIQUE index, confirmed by code; links to `users.email`), `district`, `skills`/`languages`/`days`/`slots`/`areas` (JSON lists), `anywhere` (0/1), `experience`, `hours_per_week`, `available_from`, `rate`, `bio`, `em_name`/`em_phone` (emergency contact), `consent_marketing`, `pics_version`, `ui_lang`, `ip` |
| `worker_payout` | FPS details for paying a worker by hand. `ref` (= workers.ref), `fps` ("+852XXXXXXXX", 7/9-digit FPS ID, or email) |
| `email_codes` | One pending code per (`email`, `purpose`): `code_hash` (SHA-256), `expires_at` ms, `tries`, `verified_until` ms (website forms: confirmed for 1 hour). purpose: `app` (app sign-in), `join` (worker form), `signup` (customer form) |
| `email_log` | One row per code email sent: rate limits by email and IP |
| `admin_attempts` | Wrong admin tokens per IP (lockout) |

### db/app.sql (apps)
| Table | Purpose and key columns |
|---|---|
| `users` | One account per email. `id` U-xxxxxxxxxxxxxxxx, `email` UNIQUE (the sign-in), `name`, `phone` (required before posting, NOT verified), `last_login` |
| `sessions` | `token_hash` (SHA-256 of the app's `rb_` token), `user_id`, `expires_at` ms (30 days) |
| `tasks` | `id` T-XXXXXXXX, `customer_id` (users.id), `category` (a skill id), `title`, `description`, `district`, `address` (hidden until accepted), `starts_at`, `hours`, `price_cents`, `fee_cents` (platform share, fixed at confirmation), `status`, `pay_status`, `stripe_session`, `stripe_pi`, `worker_user_id` (users.id), timestamps per step |
| `messages` | Chat per task: `task_id`, `sender_id`, `body` |
| `ratings` | One per (`task_id`, `from_user`): `to_user`, `stars` 1-5, `comment` |
| `payouts` | What RabbitOTG owes a worker per completed task: `amount_cents`, `status` owed/paid |
| `ai_log` | One row per AI assistant turn (`user_id`, `at` ms, `tokens`): rate limits and usage |
| `user_consents` | Privacy consent of an account: `kind` 'pics' or 'marketing', `version` (picsVersion), `ui_lang` |
| `task_extra` | Extra per task (added later, so a new table): `capture_before` (seconds, Stripe's deadline to charge the held card), `issue`/`issue_at` (latest report's text and time: an open report pauses the automatic confirmation), `resolved_at`/`resolution` ('confirmed', 'released', 'dismissed' by the owner, or 'worker_cancelled') |
| `task_reports` | Every problem report: `task_id`, `user_id`, `role` customer/worker, `reason`, `at`, `closed_at` (set when decided). Max 5 per person per task. Version-12 reports exist only in task_extra and are shown as one customer report |
| `push_tokens` | Phones for notifications: `token` (Firebase registration token), `user_id`, `app` customer/worker, `lang` en/zh/cn. At most 5 per user and app |
| `push_queue` | Notifications to send: `user_id`, `app`, `kind` (see `TEXT` in lib/app/push.js), `task_id`, `vars` (JSON: title, district, start, amounts, names; never addresses or chat text), `sent_at`, `tries`. Kept 2 days |
| `app_cache` | Small values kept between requests: the Google access token for FCM (`fcm_token`, about 1 h) |
| `task_dropouts` | A worker cancelled an accepted job: `task_id`, `worker_user_id`, `at`. That worker cannot see or take the task again |

Task `status`: `awaiting_payment` → `open` (card held, visible to matching workers) → `accepted` → `in_progress` →
`awaiting_confirm` → `completed`; or `cancelled` (customer, unpaid after 2 h, or the owner released a reported task) /
`expired` (nobody accepted before the start). Time moves tasks on by itself (see "Time rules" in section 6): a task
never stays "Finding a worker" after its start or "Accepted" after its end. `pay_status`: `unpaid` → `authorized` (held) → `captured` (taken) or `canceled` (hold released).

## 5. HTTP API

All answers are JSON. Errors: `{ok:false, error:'<code>'}` with an HTTP status. Success: `{ok:true, ...}` (except
`/api/count`, which returns a bare number).

### Website endpoints (no sign-in)
| Method and path | Body / answer | Notes |
|---|---|---|
| GET `/api/health` | `{ok}` | true only when DB and the 3 core secrets exist; the website then runs in live mode |
| GET `/api/count` | number | registrations not rejected; cached 10 s |
| POST `/api/email/send` | `{email, lang, for}` | `for` 'worker' (default) or 'customer'; 5 per email / 20 per IP per hour |
| POST `/api/email/check` | `{email, code, for}` | confirms for 1 hour; then `duplicate` if that kind of account already exists |
| POST `/api/register` | the form payload (see `payload()` in join.js) → `{ref, count}` | errors: invalid, email_unconfirmed, duplicate, rate (10/h/IP), server |
| POST `/api/signup` | `{name, email, phone, c_pics, c_mkt, lang, pics_version, elapsed_ms, website}` | creates `users` row + consents; errors as above plus invalid_name/invalid_phone |

### Admin endpoints (header `Authorization: Bearer <ADMIN_TOKEN>`; 10 wrong tries per 15 min locks the IP)
| Method and path | Purpose |
|---|---|
| GET `/api/admin/list` | every registration, HKID decrypted, `payout_fps` |
| POST `/api/admin/status` `{ref, status}` | change status |
| POST `/api/admin/delete` `{ref}` | delete registration (and its FPS details) |
| GET `/api/admin/tasks` | latest 200 tasks + counts per status; reported problems first (`issue`, `issue_at`, `resolved_at`) |
| POST `/api/admin/tasks` `{task_id, action}` | decide a reported problem: `confirm` (charge, worker owed; only once started), `release` (hold back to the customer, task cancelled) or `dismiss` (reports closed, the job carries on) |
| GET `/api/admin/payouts`, POST `{task_id}` | amounts owed (with bank details) / mark one paid (the worker is notified) |
| POST `/api/cron` (header `Authorization: Bearer <CRON_SECRET>`) | the timer's work: sweep, reminders, sending notifications. 404 while CRON_SECRET is not set |

### App API (`/api/v1/*`, lib/app/api.js; header `Authorization: Bearer rb_...` except auth and webhook)
| Method and path | Purpose |
|---|---|
| POST `auth/request-otp` `{email, lang}` | email a sign-in code |
| POST `auth/verify` `{email, code}` | → `{token, user, worker_status, new_account, needs_consent}`; creates the account for a new email |
| POST `auth/logout` | delete the session |
| GET `me` / PATCH `me` `{name?, phone?, c_pics?, pics_version?, lang?}` | profile; finishing a new account needs `c_pics:true` (`consent_required`) |
| POST `assistant` `{messages, lang}` | AI turn → `{reply, refused, draft, missing, problems, ready}` |
| POST `tasks` / GET `tasks` | post (→ `{task, pay_url}`) / list own |
| GET `tasks/:id`; POST `tasks/:id/pay|cancel|confirm|rate|accept` | see section 6. `cancel` by the customer (before the start) or the assigned worker (until 10 h before the start, else `too_late`). There is no start/finish: the clock moves the job on |
| POST `tasks/:id/report` `{reason}` | customer or assigned worker, 3-500 characters, accepted/in_progress/awaiting_confirm, max 5 each: stops the automatic confirmation. Task views carry `issue`, `issue_by_me`, `issue_by_other`; the worker's view `cancel_until`; the customer's open task `helper_cancelled` |
| GET/POST `tasks/:id/messages` | chat (`?after=<id>`) |
| GET `worker/feed`, `worker/jobs`, `worker/earnings`; PATCH `worker/bank` `{bank,holder,account}` | Partner app |
| POST `push/register` `{token, app, lang}`, POST `push/unregister` `{token}` | the phone's Firebase token for notifications (after sign-in / at sign-out) |
| POST `stripe/webhook` | Stripe events, signature checked |

Error codes the apps translate are listed in `errorText()` (apps/rabbit_core/lib/src/widgets.dart); add a new code
there (and its Chinese) when the server starts sending it.

## 6. Main flows

**Worker registration (website `#join`).** 4 steps in `js/join.js`: about you (name, optional HKID with check digit,
date of birth 18+, mobile, email + code, district) → work (skills, experience, languages, bio) → availability (days,
times, hours, start, areas or anywhere, rate, optional FPS) → safety (emergency contact, consents, review). The email
must be confirmed with a code first (`js/emailcode.js`, purpose `join`). `POST /api/register` checks everything again
(`lib/validate.js`), encrypts the HKID, stores, returns the reference. The owner reviews in `/admin.html` and sets the
status; **verified** unlocks jobs in the Partner app. The Partner app can open the form as `/?email=<email>#join`, which
fills the email field.

**Customer sign-up (website `#signup`).** `js/signup.js`: name, email + code (purpose `signup`), mobile, privacy
consent, optional "email me when the app is ready". `POST /api/signup` creates the `users` row the customer app will
sign in to, with consents in `user_consents`.

**App log-in / sign-up.** One step does both: email → code (`auth/request-otp`, `auth/verify`). An unknown email gets
a new account; the answer says `new_account` (and whether consent is still needed) only after the right code, so
nobody can probe which emails have accounts. The customer app then shows "Create your account" (name, mobile, consent;
`PATCH me`) or goes straight in ("Welcome back"). A website sign-up or a worker registration already counts as consent.
A new account whose email has a worker registration starts with that name and mobile. Session token: 30 days, in the
phone's secure storage; the server keeps only its hash.

**Posting a task.** Customer app "Post a task" → AI assistant chat (`assistant.dart` → `POST assistant`) fills a
draft; "Review and post" (or "Use the form") → `post_task.dart` pre-filled; the customer checks everything and adds
the address (never sent to the AI) → `POST tasks` validates (price HK$50-5000, start 30 min to 6 days ahead, hours
1-12, at most 5 unfinished tasks) and opens a **Stripe Checkout** page with **manual capture** (the card is only held)
→ the app opens it in the browser → Stripe's webhook (or the app's `pay` check on return) marks the task `open`.
One task books one helper.

**Matching.** `worker/feed` (lib/app/api.js `feed`): open (paid) tasks that start in the future, not the worker's
own, whose category is one of the worker's skills (or the task is 'other') and whose district is one of the worker's
areas (or the worker chose 'anywhere'). Only `verified` workers (`APPROVED` in lib/app/core.js). Availability days/times are not used yet. Never gender.

**Job lifecycle.** Worker `accept` (first come, first served; address revealed) → at the start time `in_progress` → at
the end time `awaiting_confirm` (no check-in or check-out: the clock does it) → customer `confirm` (card captured,
platform share fixed, payout row 'owed') or automatic confirmation → both rate each other. The customer may `cancel`
until the start (hold released). The worker may `cancel` until 10 h before the start (`WORKER_CANCEL_MS`): the task
goes back to `open` for other workers with the hold kept, the customer sees "had to cancel", the worker cannot take it
again (`task_dropouts`), and a new worker sees only chat messages sent since they accepted. Either side may `report`
a problem from acceptance until the job is decided; the owner decides in /admin.html.

**Time rules (no scheduler on the free plan).** `catchUp(env, task)` in lib/app/api.js brings one task up to date and
runs on **every** task read (`loadTask`: detail screen, pay check, every action); `sweep()` runs it for up to 5 tasks
of each kind when a list loads. Rules: unpaid for 2 h → `cancelled`; still `open` at its start → `expired` (hold
released); `accepted` at its start → `in_progress` (`started_at` = the start); `accepted`/`in_progress` at start +
hours → `awaiting_confirm` (`finished_at` = the end time); `awaiting_confirm` → `completed` at `autoConfirmAt()`: 48 h after the end, but
earlier if Stripe's hold would run out first (`task_extra.capture_before`, read from the Charge when the payment is
held, minus 6 h; fallback created + 6.5 days − 6 h). A reported, undecided problem means no automatic confirmation:
the owner decides with POST `/api/admin/tasks`. Task views carry `end_at`, `auto_confirm_at` and `issue`.

**Notifications (Android only for now).** lib/app/push.js. Events call `notify()` / `notifyNewJob()`, which only
queue rows in `push_queue` for users who have the right app on a phone. `deliver()` sends them with FCM HTTP v1
(`message.token`): right after an app API request that queued something (`waitUntil`, up to 8 calls), after the
owner's decisions in the admin page, and every minute from the timer (up to 30). Why a queue: the free plan allows
50 outside calls per request and each notification is one call. A failed send is retried (5 tries); a token Google
no longer knows is deleted. The Google access token is a JWT signed with the service account key
(`FCM_SERVICE_ACCOUNT`), exchanged once an hour and kept in `app_cache`. Kinds and who gets them:
- worker: `new_job` (paid task, or one another worker gave back, matching skill and area like the feed; not the
  customer, not a worker who cancelled it), `customer_cancelled`, `message`, `reported_by_customer`, `reminder`
  (timer, about 1 h before the start, once), `earned` (job completed), `paid` (owner marked the payout paid),
  `released_worker`, `dismissed`;
- customer: `accepted`, `helper_cancelled`, `message`, `reported_by_worker`, `please_confirm` (job time over),
  `expired`, `auto_confirmed` (confirmed by the clock or the owner), `released_customer`, `dismissed`.
Chat: at most one waiting notification per chat, without the message text. Texts are in the phone's language.
Transitions notify only when this call made the change (`meta.changes`), so nothing is sent twice.

**Timer.** `cron/` is a separate Worker ("rabbitotg-timer", 1 of the 5 timers the free plan allows) that POSTs to
`/api/cron` every minute with `CRON_SECRET`. It runs `sweep()` (so time rules happen even when nobody opens an app),
queues reminders, forgets old queue rows and sends notifications. setup.mjs deploys it with `SITE_URL`.

**Money.** Customer → Stripe (held, then captured) → RabbitOTG's Stripe balance → Stripe pays the owner's bank.
Workers are paid **by hand** by bank transfer: `/api/admin/payouts` lists what is owed with each worker's bank details (account number decrypted server-side); the owner
transfers and POSTs `{task_id}` to mark paid; the worker sees it in Earnings. `PLATFORM_FEE_PCT` is RabbitOTG's share;
Stripe's own fee comes out of that share. Stripe Connect (automatic payouts) is not built.

**Email codes (lib/otp.js).** We make the code (6 digits), store only its SHA-256 (with purpose and email), email it
through Resend in the user's language. 10 minutes, 5 tries, then `code_expired`. Limits: 5 emails per address and 20
per IP per hour. App codes are deleted when used; website form codes leave the email "confirmed" for 1 hour.
`OTP_DEV=1` (local only, ignored when a Resend key exists) sends nothing and the code is always 123456. Email instead
of SMS is temporary (cost); `lib/otp.js` is kept self-contained so SMS can replace it.

**AI assistant (lib/app/assistant.js + lib/ai.js).** Stateless: the app sends the whole conversation (alternating
user/assistant, starting and ending with the user, max 29 turns). The server adds instructions (rules, categories,
districts with common place names, today in Hong Kong and the next 7 dates) and asks the model for strict JSON
(`SCHEMA`: reply, refused, category, title, details, district, date, time, hours, budget_hkd, helpers). Every field
is checked again (`shapeDraft`, `readStart` for dates/times in many formats); phone numbers and emails are removed
from details. Limits: 40 turns per user per hour, `AI_DAILY_LIMIT` (default 400) for everyone per day. Model:
`@cf/google/gemma-4-26b-a4b-it` on Workers AI, thinking off. Unreadable start times are logged as
"assistant: unreadable start".

**Admin page.** `/admin.html` + `js/admin.js`: token kept for the tab only (sessionStorage), search, status changes,
details with HKID reveal button, delete, CSV export (formula-safe). Tasks tab: a red badge, banner and red cards for
tasks that need a decision (open report), with each report (who, when, text), both sides' contacts, the card hold
deadline and the buttons Charge customer & pay worker / Release money to customer / Dismiss report; then all tasks.
Payouts tab: owed first, FPS details, Mark paid. The last tab is remembered for the browser tab.

## 7. Website internals

- **Script order** (end of index.html): config.js, i18n.js, i18n.cn.js, store.js, emailcode.js, main.js, join.js,
  signup.js. They share globals (no modules): `$`, `$$`, `esc`, `tt`, `X` (main.js), `T`, `LANG`, `onLang`,
  `applyStatic` (i18n.js), `Store`, `CONFIG`, `view`, `fillPics`, `emailCode`.
- **Pages** switch on the URL hash (main.js `route`/`show`): `#join`, `#signup`, `#privacy` are pages; any other hash
  scrolls the home page to that section (`#find`, `#how`, `#worker`, `#jobs`, `#about`, `#ai`). Each page's script
  exposes `joinOpen()` / `signupOpen()`.
- **Translation:** English in index.html is the source and the key. `js/i18n.js` translates static text nodes and
  attributes (`applyStatic`) and anything built in JS through `T('English', {vars})`; `tt(el, 'English', vars)` and
  `X('English')` mark elements with `data-t` so a language switch re-translates them. Add a string: write it in
  English, add its Traditional Chinese to `ZH` in i18n.js, run `python3 tools/make_cn.py`. `window.__missing` lists
  untranslated strings (debug). Brand names are not translated.
- **Store modes** (store.js): Cloudflare (live, when `/api/health` says ok), Supabase (only if configured; old),
  otherwise **preview** (yellow banner; counts in the visitor's browser; code 123456; nothing is sent).
- **Email-code UI** (emailcode.js) needs, per form prefix p: `#{p}email`, `#{p}email-send`, `#{p}code-box`,
  `#{p}email_code`, `#{p}email-check`, `#{p}code-hint`, `#{p}email-ok`. Worker form p = `f-`, customer form p = `c-`.
  Form buttons keep focus on mousedown (otherwise a disappearing error message moves the button under the click).
- **Design:** see CLAUDE.md "Brand". Sections from "Help for every kind of task" down use the navy stage
  (`section.stage`), alternating `.flip`; cards and forms inside stay light. **Phone layout** lives in one block at the
  end of styles.css (plus two `matchMedia('(max-width:600px)')` checks in main.js); desktop and tablet must not change
  when fixing phones. Scroll reveal: `.rv` + `reveal()` groups in main.js (off for reduced motion). Icons: inline SVG
  sprite in index.html, no emojis.
- **Assets** are cached for a year (`_headers`): a changed image needs a **new file name**.
- **Privacy statement**: `#tpl-pics` in index.html, a Draft note until `CONFIG.legalReviewed`. When its meaning
  changes, bump `picsVersion` in `public/js/config.js` **and** `picsVersion` in `apps/rabbit_core/lib/src/constants.dart`.

## 8. App internals

- `AppState` (rabbit_core) owns sign-in: status loading / signedOut / signedIn / offline, `me` (GET /me), language.
  `ApiClient` adds the token, turns `{ok:false}` into `ApiException(code)`, and signs out on 401.
- Customer app: `CustomerApp` → `LoginScreen(askProfile: true)` or `HomeScreen` (tasks list + profile). Worker app:
  `WorkerApp` → `LoginScreen` → `WorkerGate` (no registration → explanation + website link; new/contacted/verified →
  "checking"; rejected; verified → `WorkerHome`).
- Screens poll while open: customer tasks 20 s, task / job details 6 s, worker feed 15 s, my jobs 20 s, chat 4 s,
  worker gate 30 s.
- Notifications: `Push` (rabbit_core/lib/src/push.dart), Android only. Firebase starts from the app's resources
  `android/app/src/main/res/values/firebase.xml`, written by `node tools/firebase-android.mjs google-services.json`
  (what Google's google-services Gradle plugin would do; the Gradle files are unchanged on purpose because the plugin's
  compatibility with AGP 9 could not be checked). Without that file the apps run without notifications. `AppState`
  (created with `pushApp: 'customer'|'worker'`) registers the token after sign-in and on language change, and
  unregisters at sign-out. `main.dart` of each app: a tapped notification opens the task (`TaskDetailScreen` /
  `JobScreen`) via a navigator key, after sign-in if needed; while the app is open a SnackBar with "Open" is shown.
  Uses the classic FCM registration token (getToken, marked deprecated in firebase_messaging 17 in favour of the
  FID-based register(); switch app and server together). Status bar icon `ic_stat_rabbit` (tools/make_icons.py) and
  colour `notification_blue`, set in AndroidManifest.xml. firebase_messaging needs Android 7.0+ (minSdk 24, Flutter's
  default).
- Translations: `tr('English')`; dictionaries generated by `python3 tools/make_app_i18n.py` from the `ZH` dict inside
  that script (it fails on any English `tr()` text without Chinese, and lists unused entries).
- `constants.dart` mirrors server limits and lists (categories = skills, districts, prices, days ahead, siteUrl,
  picsVersion): change both sides together.
- Builds: `flutter run`, `flutter build apk|appbundle --release` (release signing still uses the debug key), iOS needs
  a Mac. Android adaptive icons and splash images come from `tools/make_icons.py`.

## 9. Settings and secrets

Set as Cloudflare Pages secrets (`npx wrangler pages secret put NAME --project-name rabbitotg`) unless noted.

| Name | Used by | Meaning |
|---|---|---|
| `DB` (binding) | everything | D1 database (wrangler.toml) |
| `AI` (binding) | lib/ai.js | Workers AI (wrangler.toml `[ai]`) |
| `HKID_KEY` | register, admin list | AES key for HKIDs. **Never change or lose it**: stored HKIDs become unreadable |
| `HKID_PEPPER` | register | HMAC key for HKID duplicates |
| `ADMIN_TOKEN` | lib/admin.js | owner's admin token (created by setup.mjs) |
| `RESEND_API_KEY` | lib/otp.js | code emails (asked by setup.mjs) |
| `EMAIL_FROM` | lib/otp.js | optional sender, default `RabbitOTG <no-reply@rabbitotg.com>` |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | lib/app | set by tools/stripe-setup.mjs (test keys only) |
| `PLATFORM_FEE_PCT` | lib/app/core.js | RabbitOTG's share 0-50, default 0 |
| `SITE_URL` | lib/app/api.js | where Stripe returns (pay-done.html), default https://rabbitotg.com |
| `AI_MODEL`, `AI_DAILY_LIMIT` | lib/ai.js, assistant.js | model override; daily turn cap (default 400) |
| `FCM_SERVICE_ACCOUNT` | lib/app/push.js | Firebase service account key (JSON) for notifications; asked by setup.mjs. Without it nothing is queued or sent |
| `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET` | lib/captcha.js, /api/health | the CAPTCHA (both or neither; asked by setup.mjs). The site key is public: /api/health gives it to browsers |
| `OTP_COOLDOWN_S` | lib/otp.js | seconds between codes to one address, default 90 (tests: 1) |
| `CRON_SECRET` | functions/api/cron.js, cron/ | the timer's key (created by setup.mjs, also set on the timer Worker) |
| `OTP_DEV`, `STRIPE_API_BASE`, `RESEND_API_BASE`, `AI_API_BASE`, `FCM_API_BASE`, `TURNSTILE_VERIFY_URL` | tests only | dev codes and stand-in servers (FCM: the service account's `token_uri` points at the stand-in too) |

Website settings without secrets: `public/js/config.js`.

## 10. Deploying and operating

- `node tools\setup.mjs` (or setup.cmd): login, create/find D1 (Asia-Pacific), apply both schema files, create the
  Pages project, create the 3 core secrets once (never overwrites), ask for the Resend key and the Firebase key file
  once, create CRON_SECRET, deploy, then deploy the timer Worker (cron/) with SITE_URL and CRON_SECRET. Re-run to
  redeploy after any change.
- `node tools\firebase-android.mjs google-services.json`: connects both Android apps to Firebase (then rebuild).
- `node tools\stripe-setup.mjs` (or stripe-setup.cmd): Stripe test key → webhook endpoint → secrets → redeploy.
  Refuses live keys.
- `node tools/backup.mjs`: database export into `backups/` (private).
- Logs: `npx wrangler pages deployment tail --project-name rabbitotg`.
- Read the live database: `npx wrangler d1 execute rabbitotg --remote --command "select ..."`.
- Icons after a brand kit change: `pip install pillow`, `python3 tools/make_icons.py` (new file names for website
  images that changed).

## 11. Testing

- **Everything backend:** create `.dev.vars` in the project folder (never committed):
  ```
  HKID_KEY=<base64 of 32 random bytes>
  HKID_PEPPER=<base64 of 32 random bytes>
  ADMIN_TOKEN=<any token>
  OTP_DEV=1
  STRIPE_SECRET_KEY=sk_test_x
  STRIPE_API_BASE=http://127.0.0.1:8799
  STRIPE_WEBHOOK_SECRET=whsec_test
  PLATFORM_FEE_PCT=10
  AI_API_BASE=http://127.0.0.1:8796
  AI_DAILY_LIMIT=60
  ```
  then `sh tests/run-local.sh <ADMIN_TOKEN>` (needs Node 22 and `npx wrangler`). It runs `assistant.unit.mjs`, then
  `app.test.mjs` and `api.test.mjs` each against a fresh local server and database. Real Workers AI needs a
  Cloudflare login, so the script runs the server from a temp folder whose wrangler.toml has no `[ai]`; the tests start
  `mock-ai.mjs` and `mock-stripe.mjs` themselves. Expected: 29 + 185 + 74 checks, 0 failed. Notifications are checked against a Google stand-in in app.test.mjs (port 8797) that verifies the signed JWT with the public key from tests/fcm-test-vars.mjs (run-local.sh appends a throwaway key and CRON_SECRET to the temp .dev.vars). It also switches the CAPTCHA on against tests/mock-turnstile.mjs (port 8794; tokens starting with "pass" pass once) and sets OTP_COOLDOWN_S=1; the test helpers add a token and retry once after a too_soon. app.test.mjs moves task times in the local database with `wrangler d1 execute` (the `WRANGLER` variable run-local.sh passes).
- **Apps:** `flutter test` in apps/rabbit_core, apps/customer, apps/worker (fake server inside the tests), and
  `flutter analyze`. The live story: start the local server, `node tests/mock-stripe.mjs`, `node tests/mock-ai.mjs`,
  then in apps/rabbit_core `flutter test test/live_api_test.dart --dart-define=LIVE=true --dart-define=ADMIN=<token>
  --dart-define=DBDIR=<folder the server runs in>` (the test moves the job's start time in that local database)
  (needs a fresh database).
- **Not tested anywhere:** real Android/iOS builds, real phones, real Stripe, real Resend, the real Gemma model's
  answers, the setup scripts against a real Cloudflare account (only against stand-ins).
- **Behaviour-preserving refactors** were checked by comparing the parsed structure of every JS file (acorn, ignoring
  positions, comments and quote style) before and after, plus pixel-identical screenshots of every page. Do the same
  for any future cleanup.

## 12. Conventions

- **Formatting:** JS/CSS with Prettier (`.prettierrc.json`: width 120, single quotes, no trailing commas,
  `npx prettier@3.3.3 --write <files>`); Dart with `dart format --line-length 120`. HTML and generated files are not
  formatted (`.prettierignore`).
- **Comments** explain why and what for, in plain English; every file starts with what it is for.
- **Copy:** plain, friendly, short sentences, no long dashes (—). Never invent statistics, reviews, testimonials or
  worker counts; never imply registration guarantees work; label demos as demos.
- **Validation on both sides:** every rule in a form is repeated on the server, which is the one that counts.
- **Privacy:** HKID only encrypted, never in the browser's storage, URL or logs; addresses never sent to the AI;
  "duplicate" answers only after the right code; consents stored with the statement version.
- **Swappable providers:** email codes only in `lib/otp.js`, AI only in `lib/ai.js`, Stripe only in
  `lib/app/stripe.js`.
- **Schema:** new tables instead of changing existing ones (see 4).

## 13. How to make common changes

- **Website text:** edit English in index.html (or the `T()`/`tt()` call), add the Chinese to `ZH` in
  `public/js/i18n.js`, run `python3 tools/make_cn.py` (needs `pip install opencc-python-reimplemented`).
- **App text:** use `tr('English')`, add the Chinese to `ZH` in `tools/make_app_i18n.py`, run it.
- **A new field on the worker form:** markup in index.html (`data-f` wrapper, `e-<name>` error), `RULES`,
  `STEP_FIELDS`, `payload()` and `review()` in join.js; the same rule in `validate()` (lib/validate.js); storage in a
  **new table** keyed by `ref` (register.js inserts it; admin list joins it; admin delete removes it); admin details
  and CSV in js/admin.js; translations; privacy statement + `picsVersion` if it is new personal data; tests in
  api.test.mjs.
- **A new skill / task category:** `SKILLS` in lib/validate.js, `SKILLS` in public/js/join.js (label + icon),
  `categories` in constants.dart, `CATEGORIES` in lib/app/assistant.js, admin labels in js/admin.js, translations.
- **A new app API endpoint:** handler in lib/app/api.js, route in `handle()`, method in `ApiClient`, model if needed,
  error texts in `errorText()`, tests in app.test.mjs.
- **AI model or provider:** `MODEL` (or the `AI_MODEL` secret) in lib/ai.js; another provider = rewrite `jsonChat()`
  only (must return `{out}` with the parsed object). Run tests/assistant.unit.mjs and the app tests.
- **Limits:** prices and days ahead in lib/app/api.js + assistant.js + constants.dart; code limits in lib/otp.js;
  AI limits in assistant.js; registration rate in register.js.
- **SMS instead of email codes:** replace `sendCode`/`checkCode` in lib/otp.js (keep their signatures), then the login
  screen's email field and texts.

## 14. Known limits and decisions

- **Hong Kong and AI:** OpenAI, Anthropic and Google's Gemini API do not serve Hong Kong companies, and calls from
  Cloudflare's Hong Kong data centre are geo-blocked, hence Cloudflare's own Workers AI. Do not use Qwen3 30B on
  Workers AI (retired 2026-11-20). Fallback idea: DeepSeek/Qwen APIs (possible mainland data routing, a PDPO question).
- **Email codes are temporary** (SMS cost); mobile numbers are required but unverified.
- **Code spam protection** (lib/otp.js sendCode, cheapest first): 90 s between codes of one kind to one address (`too_soon`, worked out from `email_codes`, so a website code does not hold up the app sign-in;
  `OTP_COOLDOWN_S`), 5 per address and 20 per IP per hour (`rate`), then Cloudflare Turnstile (lib/captcha.js,
  `captcha_required` / `captcha_failed`). The CAPTCHA is off until TURNSTILE_SITE_KEY and TURNSTILE_SECRET are both
  set (setup.mjs asks). Website: js/captcha.js (invisible unless Cloudflare is unsure; a checkbox then appears under
  the email row). Apps: on `captcha_required` the login screen opens `/captcha.html` in a web view
  (rabbit_core captcha_sheet.dart, webview_flutter), takes the token from the `RabbitCaptcha` channel and asks again.
  A token works once; a refused request (too_soon/rate) does not use it. Someone determined can still send up to 20
  codes per hour per IP address after solving CAPTCHAs; Resend's free plan is 100 emails a day.
- **Stripe test mode only**; Stripe Connect not built; a marketplace collecting and paying out may need it (legal
  check). No refunds after capture except by hand in Stripe.
- **One helper per task**; availability not used in matching; no account deletion in the apps.
- **Notifications are Android only.** iPhone needs the Apple Developer Program (US$99/year) and an APNs key uploaded
  to Firebase, then `GoogleService-Info.plist`, Push Notifications capability and `Platform.isIOS` in push.dart (owner
  reminder in CLAUDE.md). Huawei phones without Google services get no notifications. Notifications have never been
  tested on a real phone or with the real Firebase from here.
- **A report pauses the money until the owner decides.** If nobody decides before Stripe's hold ends (shown on the
  card), the money can no longer be collected.
- **Time rules** run on every task read and every minute from the timer (up to 5 tasks of each kind per run).
- **The website chat and manual hiring are demos.**
- **Supabase backend** (`supabase/`, Store's Supabase mode) is unused and out of date (requires HKID, no email codes,
  no sign-up). Do not extend it.
- **Privacy statement and HKID collection need a lawyer**; Chinese text needs native-speaker review.

## 15. Glossary

- **Registration** (workers table) vs **account** (users table): linked by email.
- **Active**: a worker approved by the owner; only they see jobs.
- **Hold / authorise, capture**: card money reserved at posting, taken at confirmation.
- **FPS**: Hong Kong's Faster Payment System; workers give an FPS ID, mobile or email.
- **PICS**: Personal Information Collection Statement (the privacy statement); `picsVersion` is its version.
- **Preview mode**: the website without a backend; nothing is saved.
- **Partner app**: the worker app (folder `apps/worker`).

## 16. Version 19 additions (in-app worker application, cash jobs, groups, photos, new design)
- **Worker application in the Partner app** (`apps/worker/lib/screens/apply.dart`). Name, mobile, skills and areas are saved by `POST /api/v1/worker/apply` into `worker_apps` (ref `A-XXXXXXXX`, status new/contacted/verified/rejected). The documents (HKID, or visa + NOL + passport if not local, and a selfie) are NOT stored by us: the app opens the owner's private Google Form (`GET worker/form`, secret `WORKER_FORM_URL`, optional `WORKER_FORM_EMAIL_ENTRY` = the form's email entry id such as `entry.123456` so the email is pre-filled). The owner matches answers to applicants by email and approves in `/admin.html` > Applicants (`/api/admin/apps`). `workerRow` falls back to `worker_apps`, so approved app applicants get jobs and push exactly like website workers. A person already registered on the website gets `already_registered`.
- **Bank details instead of FPS**: `worker_bank` (account number AES-GCM encrypted with `HKID_KEY`, last 4 shown). `PATCH worker/bank`. `worker/payout` and `worker_payout` are no longer used by the apps (old table stays).
- **Phone is required** to accept a job and to apply (`profile_required`), because OTPs will go to phones later.
- **Cash or card per job** (`task_meta.pay_mode`, chosen at posting, never changed). Cash: no Stripe, the job opens at once, the customer pays the helper. Cash share: secret `CASH_FEE_PCT` (default 0 = no charge). When above 0, `accept` needs owed earnings of at least that share (`need_balance`, 402) and confirmed cash jobs write `cash_fees`. The gate with a value above 0 is untested.
- **Several helpers** (`helpers` 1 to 5 on `POST tasks`): one task per helper in a group (`task_meta.group_id`), one Checkout for price x N, all open after payment, one worker per group, partial capture of only the completed members (`settleGroup`), cancel releases the rest.
- **Reposting**: `repost_of` on `POST tasks` (own tasks only). **Popular ideas**: `GET templates?lang=` returns 6 random of 24 from `lib/app/templates.js` (made by `tools/make_templates.py`); they are not real statistics and the app must not claim so. `GET config` gives the form flag, fee percent and limits.
- **Photos**: `photos` table, `POST photos` (base64 JPEG/PNG, up to about 300k chars after the app shrinks it), `GET photos/:id`, `DELETE photos/:id`. Avatar (one per user) and up to 3 per task.
- **Guests**: the customer app opens on the home screen without login; the assistant and posting ask to log in first (`askToSignIn`).
- **Design**: the Partner design from the prototype (Plus Jakarta Sans + Inter, light and dark, `Pal` in `rabbit_core/lib/src/theme.dart`, shared widgets in `ui.dart`) now applies to both apps.
- **Not implemented**: the HK$100 "Carrot" welcome bonus from the prototype.
- **Testing status**: backend tests pass (29 / 250 / 74). All Flutter code of this version was written without a compiler. Run `flutter pub get`, `dart format --line-length 120 .`, `flutter analyze` and `flutter test` in each app, and fix small errors.
