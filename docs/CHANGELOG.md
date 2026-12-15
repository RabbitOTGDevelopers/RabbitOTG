# RabbitOTG changelog

Dated history of what was built and why, oldest first. The current state of the code is described in
`docs/PROJECT_GUIDE.md`; where the two disagree, the guide and the code win. Earlier history (the website build in
October 2026) is summarised in the first section, copied from the project notes as they stood on 2026-11-18.

## Website as built in October 2026 (notes from the original CLAUDE.md)
- Layout: `public/` is the website (`index.html`, `admin.html`, `css/`, `js/`, `assets/`, `_headers`); `functions/api/` + `lib/` + `db/schema.sql` + `wrangler.toml` are the Cloudflare backend; `tools/setup.mjs` deploys it. No build step: open `public/index.html` in a browser (preview mode). See `README.md` for launch steps.
- Layout follows the GoGoX website: white sticky nav, full-width hero, dark service cards, Featured Updates carousel, light-blue "worker network" band, dark "reliable partner" band with pixel headings, Explore more, floating chat button.
- Hero uses `assets/hero-clean.webp`: the supplied landing photo with its baked-in logo and text painted out on the left, so live HTML text sits there. The untouched original is `assets/hero-photo.webp`. Phones use `hero-clean-mobile.webp`.
- Logos and icons come from the official brand kit in `brand/` (`logo/`, `icons/`, `RabbitOTG_Brand_Guidelines.pdf`; fonts, social and print files were not copied). `python3 tools/make_icons.py` builds everything from it: website `favicon.ico`, `assets/favicon-32.png`, `favicon-192.png`, `apple-touch-icon.png`, `rabbit-icon.png` (chat button), `rabbit-icon-card.png` (service-card headings), `rabbitotg-logo.webp` (nav, footer on its white plate, admin); app `assets/rabbit-mark.png`, Android launcher (classic + adaptive) and splash logo, iOS app icons and launch image. `/assets/*` is cached for a year, so a changed image needs a NEW file name. Guidelines: use the files as supplied, never redraw; no full logo directly on dark blue (white plate or the dark app icon).
- "Helpers for every task" is a dark navy section with six cards (Event Helpers, Photography, Cleaning, Moving & Lifting, Elderly Caregiver, Home Tutor). Illustrations are `assets/svc-*.webp`; the background layers are `services-bg-top/bottom.webp` (rabbit watermark and corner curves). Learn more opens the matching manual hiring category. Elderly care and tutoring both map to Home Assistance. Elderly care involves vulnerable people, so plan extra vetting before launch.
- Every band from "Help for every kind of task" down to About uses the navy stage (`section.stage`). `.flip` mirrors the watermark and corner curves (`services-bg-*-flip.webp`) and alternates section by section. Cards and forms inside stay light. When adding a section, add `stage` and alternate `flip`.
- "Help for every kind of task" has four tall cards with muted gold titles (`sc-*.webp`: Event Helpers, Elderly Caregiver, Cleaning, Moving & Lifting; Photography was removed on request). Learn more opens the matching manual hiring category.
- "Explore more" cards use photos (`explore-*.webp`).
- Scroll reveal: items below the fold fade and rise in with a short stagger (`.rv` in CSS, `reveal()` at the end of `js/main.js`). It is my own default, not a copy of whatsapp.com, which the sandbox could not open. Off for reduced motion. New sections: add their selectors to the `groups` list.
- Phone layout (max-width 600px): everything phone-specific lives in one block at the end of `css/styles.css`, plus two `matchMedia('(max-width:600px)')` checks in `js/main.js` (shorter assistant placeholder, carousel reveal). Desktop and tablet were pixel-compared before and after and must stay unchanged: add phone fixes only inside that block. Service cards are a swipe row on phones, categories are two per row.
- Languages: English, Traditional Chinese (Hong Kong) and Simplified Chinese (Mandarin). `EN | 繁 | 简` switch in the nav, choice saved in localStorage, first visit follows the browser language. Simplified is generated: edit the Traditional `ZH` list, then run `python3 tools/make_cn.py` (needs `opencc-python-reimplemented`); Mainland wording fixes live in that script. `js/i18n.js` holds the `ZH` dictionary keyed by the English text; the English in `index.html` is the source. Text built in JS uses `T('English',{vars})`, `tt()` and `X()` (they tag `data-t` so it re-translates live). To add text: write it in English, then add its Chinese to `ZH`. Brand names are not translated. The Chinese was written by Claude and should be reviewed by native speakers before launch. `window.__missing` lists any text still lacking a translation (debug aid). The assistant also understands Chinese requests.
- Icons are an inline SVG sprite in `index.html` (no emojis left).
- Hero widget hands location, date and request to the AI demo, which skips questions it already has answers for.
- THE launch feature: worker registration (`#join`, `js/join.js`, markup in `index.html` `#v-join`). Four steps: About you (name, optional HKID with check-digit validation when given, date of birth, +852 mobile, email confirmed with an emailed 6-digit code before step 1 can continue, district), Your work, Availability, Safety and consent (emergency contact, consents, review with masked HKID). The HKID is never stored in the browser. Pages (`#v-home`, `#v-join`, `#v-signup`, `#v-privacy`) switch on the URL hash; the link to share is `https://<site>/#join`.
- Milestone: goal and settings in `public/js/config.js`. One component (`[data-milestone]`) shows the registered-worker count in three places (home strip, join page, home worker section) and updates after each registration and every 30 seconds. `public/js/store.js` picks a mode automatically: CLOUDFLARE (when `/api/health` answers ok on the same site), SUPABASE (when `supabaseUrl` and `supabaseAnonKey` are set in config.js), otherwise PREVIEW (counts only in the visitor's browser, yellow banner). The Claude Artifact preview is always preview mode: its database needs signed-in Claude users and the page cannot call outside servers.
- Backend (Cloudflare, free plan): `functions/api/register.js` (validates every field again, AES-256-GCM encrypts the HKID with secret `HKID_KEY`, HMAC hash with `HKID_PEPPER` blocks duplicates, 10 per hour per IP, honeypot, minimum fill time 5 s), `count.js`, `health.js`, `admin/[action].js` (list, status, delete; needs secret `ADMIN_TOKEN`; 10 wrong tries per 15 minutes locks the address). `functions/api/email/send.js` and `check.js` (form email codes; `register.js` refuses an email that was not confirmed in the last hour). D1 database `rabbitotg`, binding `DB`, schema in `db/schema.sql`. NEVER change or lose `HKID_KEY`: stored HKIDs become unreadable. `tools/setup.mjs` creates everything, never overwrites existing secrets, and is safe to re-run to redeploy. Tested with `wrangler pages dev` and `tests/api.test.mjs` (55 checks, including email codes); the setup script itself has only been tested against a stand-in, not a real account.
- Admin page `public/admin.html` (`js/admin.js`): token sign-in, search, details with HKID reveal, status, delete, CSV (CSV cells starting with = + - @ are escaped). It inserts database text as text only.
- Alternative backend: `supabase/schema.sql` (tested on PostgreSQL 16); the same rules in SQL. It still REQUIRES the HKID (not updated when the field became optional) and has no email codes (the form skips that step in Supabase mode). Not needed on Cloudflare.
- Privacy statement: `#tpl-pics` template in `index.html`, shown on `#privacy` and in a dialog from the form. It shows a Draft note until `legalReviewed:true` in `public/js/config.js`. Needs a lawyer. Collecting HKID numbers at sign-up needs legal advice.
- Other numbers (`STATS` in `js/main.js`) stay `null`, which reads "Pre-launch", until real data exists.
- The AI assistant (`#ai`) opens as a single prompt bar on a glowing background with example chips. Sending a request, clicking an example, or using the hero widget opens a larger chat box (720px to 980px wide). Close and Start over live in its header. It is a scripted demo and is labelled as one, both beside the bar and in the box header. No backend exists yet.
- The manual hiring form is a demo. Nothing is saved or sent. The old fake worker waitlist form was replaced by the real registration page. "Log In" was removed from the nav because no accounts exist yet.
- Reviewed with the apple-design skill: contrast checked (text on primary buttons 4.82:1, blue text 5.75:1), font sizes in rem, 44px touch targets, reduced motion, dark mode.


## Update 2026-10-30
- Domain is rabbitotg.com (`shareUrl` and `contactEmail` set in config.js). HKID is optional on the form and in the API (NULL hash/enc/masked). `legalReviewed` stays false until a lawyer approves. `node tools/backup.mjs` exports the D1 database to `backups/`.

## Mobile apps (2026-10-30)
- `apps/` holds three Flutter projects: `rabbit_core` (shared package: API client, session in secure storage, 3 languages, theme, login/chat/rating/profile screens), `customer` ("RabbitOTG", com.rabbitotg.customer) and `worker` ("RabbitOTG Partner", renamed from "RabbitOTG Work" on 2026-11-07; the folder and the id com.rabbitotg.worker were kept). Read `apps/README.md` first.
- Backend for the apps: `functions/api/v1/[[route]].js` -> `lib/app/api.js` (routes), `lib/otp.js` (email codes, see the 2026-11-03 update), `stripe.js` (fetch, no SDK; `STRIPE_API_BASE` points tests at a stand-in), `core.js`. Tables in `db/app.sql` (users keyed by email, sessions, tasks, messages, ratings, payouts). Admin additions: `functions/api/admin/tasks.js`, `payouts.js`, shared guard `lib/admin.js`. Static page `public/pay-done.html` is where Stripe returns to.
- Money: Stripe Checkout with manual capture (hold at payment, capture when the customer confirms or 48 h after the worker finishes, release on cancel/expiry). Worker earnings go to the `payouts` table as "owed"; the owner pays by hand and marks paid. Stripe Connect is NOT built and Stripe may require it for a marketplace: check with Stripe and a lawyer before live payments.
- Workers register on the website; the app links by email (both sides confirmed it with a code); only `workers.status = 'active'` (set in /admin.html) can see jobs. Matching is skills (+ "other") and areas, never gender. Address is hidden until accept. No push notifications (polling).
- Translations for the apps: edit `tools/make_app_i18n.py` (Traditional), run it, it writes `zh_hant.dart` and `zh_hans.dart` and fails on untranslated `tr('...')` text.
- Tests: `sh tests/run-local.sh <token>` (needs `.dev.vars` as described in `tests/app.test.mjs`; 29 start-time + 108 app + 71 website checks), `flutter test` per app, and `apps/rabbit_core/test/live_api_test.dart` against a local server. NOT tested: an Android/iOS build (no Android SDK here), real Stripe/Twilio, real phones.
- Supabase files are unused; the customer/worker apps only know the Cloudflare backend.

## Update 2026-11-03: email codes instead of SMS (temporary)
- To avoid SMS costs, all codes go by email through Resend (free plan: 100 emails a day). The owner plans to switch back to phone (SMS) verification later, so keep the code easy to swap: everything lives in `lib/otp.js` (`sendCode`, `checkCode`, `isConfirmed`, `forgetConfirmed`). Twilio code was removed; the old version is in the owner's zip `rabbitotg-website_3`.
- We make the codes ourselves: 6 digits, only a SHA-256 hash stored in `email_codes` (key: email + purpose `app` or `join`), 10 minutes, 5 tries, then `code_expired`. Limits in `email_log`: 5 code emails per address and 20 per IP per hour. Emails in en/zh/cn (`lang`). Secrets: `RESEND_API_KEY` (asked once by `tools/setup.mjs`), optional `EMAIL_FROM` (default `RabbitOTG <no-reply@rabbitotg.com>`), `RESEND_API_BASE` for tests. `OTP_DEV=1` sends nothing and accepts 123456 (local only; ignored when a Resend key is set).
- Website form: Send code / Confirm beside the email field (`js/join.js`, `Store.sendCode/checkCode`). Preview mode accepts 123456. The duplicate-email answer comes only after the right code, so nobody can test whose email is registered. `workers.email` is now unique.
- Apps: sign in with email + code; `users.email` is the identity and cannot be changed in the app. The mobile number is REQUIRED (customer profile step, `profile_required` before posting) but NOT verified. Workers get name and mobile copied from their registration on first sign-in.
- `db/app.sql` changed `users` (email instead of phone as the unique key). `CREATE TABLE IF NOT EXISTS` will not alter an existing table: if app tables were ever created on the real database, drop `users` and `sessions` (no real app users exist yet) before running setup.

## Update 2026-11-04
- `tools/stripe-setup.mjs` (+ `stripe-setup.cmd`): paste a `sk_test_` key; it checks it with Stripe, creates the webhook endpoint through the Stripe API (removing endpoints it made before, found by URL or its description), asks for `PLATFORM_FEE_PCT`, stores `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `PLATFORM_FEE_PCT`, `SITE_URL` and redeploys. All questions come before any change. Tested against stand-ins for Stripe and Wrangler only. `STRIPE_API_BASE` and `WRANGLER_CMD` point it at stand-ins.
- Brand kit images now used everywhere (see Current state). The customer app has the light app icon, the worker app the dark one.

## Update 2026-11-08: AI task assistant (customer app)
- The customer app's "Post a task" opens `apps/customer/lib/screens/assistant.dart`: the customer describes the task, the AI asks short questions and fills a draft (live "Your task so far" card). "Review and post" (or "Use the form" at any time) opens `post_task.dart` pre-filled; the customer checks everything, adds the address and pays as before. Nothing is posted by the AI. Matching to workers is unchanged (skills + areas of active workers).
- Backend: `POST /api/v1/assistant` (signed-in customers) -> `lib/app/assistant.js` (instructions, JSON schema, server checks of every field: categories = website skills, the 18 districts, start 30 min to 6 days ahead in Hong Kong time UTC+8, hours 1-12, price HK$50-5000; phone numbers and emails scrubbed from details; turns must alternate user/assistant and start/end with the user, max 29) -> `lib/ai.js` (the ONLY file that knows the AI provider). Limits: 40 turns per customer per hour; `AI_DAILY_LIMIT` (default 400) turns per day for everyone, rough estimate of the free 10,000 Neurons a day; table `ai_log` in `db/app.sql`.
- Provider: Cloudflare Workers AI, binding `AI` (`[ai]` in `wrangler.toml`, no key), model `@cf/google/gemma-4-26b-a4b-it` (cheapest capable model with JSON-schema output; `AI_MODEL` overrides). Chosen because RabbitOTG is a Hong Kong company: OpenAI, Anthropic and the Gemini API do not serve Hong Kong, and calls from Cloudflare's Hong Kong data centre get geo-blocked. Fallback idea: DeepSeek/Qwen APIs (reported available in HK; data may go to mainland servers, a PDPO question). Qwen3 30B on Workers AI is retired 2026-11-20, do not use it.
- Start time (fixed 2026-11-08 after the owner's first real test: the chat named the time but the field stayed empty): the prompt now lists the next 7 days with weekdays ("copy the date from this list"), and `readStart()` in `lib/app/assistant.js` accepts the formats small models actually write (10am, 10:00:00, 2026-11-9, 9/11/2026 day first, 下午3點, a timestamp in the date field) and fixes a stale year when day and month fall inside the window. Anything still unreadable is logged as "assistant: unreadable start" (see it with `npx wrangler pages deployment tail --project-name rabbitotg`); add the new format to `readStart()` and to `tests/assistant.unit.mjs` (29 checks, no server needed).
- Workers AI needs a Cloudflare login even in local dev, so `tests/run-local.sh` runs from a temp folder with `[ai]` stripped and `tests/mock-ai.mjs` (`AI_API_BASE`) plays the AI. Each post books ONE helper; when the customer wants more, the form says to post again (multi-helper tasks are not built).

## Update 2026-11-10: FPS payout details, customer sign-up
- Workers can give FPS details for the owner's manual payouts: optional field in registration step 3 (`fps`; an FPS ID of 7 or 9 digits, an HK mobile stored as `+852...`, or an email; `normFps` in `lib/validate.js`, copies in `js/join.js` and `rabbit_core/lib/src/format.dart`), editable later in the Partner app (Profile > "How we pay you", `apps/worker/lib/screens/payout.dart`; `PATCH /api/v1/worker/payout`, any registered worker, empty removes; reminder card on Earnings). Stored in table `worker_payout` (key `workers.ref`, own table so `workers` needs no ALTER). Shown in the admin details and CSV (`payout_fps`) and in `GET /api/admin/payouts` (`fps`). Deleting a worker deletes it too.
- Customer sign-up on the website: `#signup` (nav "Sign Up", footer, and cross-links on the worker page). Name, email confirmed by code, +852 mobile (required, not verified), consent, optional "email me when the app is ready". `functions/api/signup.js` creates the `users` row the customer app signs in to (so the app skips its profile step) and records consents in `user_consents` (`db/app.sql`). Email codes now take `for: 'worker'|'customer'` (purposes `join` / `signup`, `purposeFor` in `lib/otp.js`); a code for one does not confirm the other; "duplicate" is checked against `workers` or `users` only after the right code. The same email can still be both a customer and a worker (one app account).
- `js/emailcode.js` holds the email-code UI for both forms (ids `f-...` and `c-...`). The Continue/Back/submit buttons keep focus on mousedown: leaving a field re-checks it, a disappearing error used to move the button under the click, and the first click was lost.
- Privacy statement now covers customers and FPS details; `picsVersion` is `2026-11-v3`. Still a draft for a lawyer.

## Update 2026-11-18: app log-in vs sign-up, Partner app route to registration
- One email + code step both logs in and signs up. The app says so before the code ("Log in or create an account"; it never reveals whether an email has an account before the right code). `POST /api/v1/auth/verify` now returns `new_account` and `needs_consent`; the customer app then shows "Create your account" (name, mobile, privacy consent box, "Create my account") or goes straight in with "Welcome back, {name}!". An existing account missing name/mobile sees "Finish setting up your account".
- Consent: finishing a new account (`PATCH /api/v1/me` while name or mobile is empty) returns `consent_required` unless `c_pics: true` is sent (stored in `user_consents` with `pics_version`, the app's `picsVersion` constant in `rabbit_core/lib/src/constants.dart`; keep it equal to `public/js/config.js`). A website sign-up consent or a worker registration counts, so those are not asked again. Editing a finished profile needs no consent.
- Partner app without a worker registration: "One more step: register as a worker" explains why (skills, areas, times, emergency contact, checked before any job; about 4 minutes), the 3 steps, and opens `https://rabbitotg.com/?email=<their email>#join`; `js/join.js` fills the email field from `?email=` (still confirmed by code). `siteUrl` is in `constants.dart`.

## Update 2026-11-18: readable code and the project guide
- All hand-written JavaScript and CSS reformatted with Prettier (`.prettierrc.json`), Dart with `dart format
  --line-length 120`, and explanatory comments added throughout. Verified as behaviour-preserving: the parsed
  structure of all 36 JS files is identical before and after (acorn, ignoring layout, comments and quote style),
  all 20 website screenshots (desktop/phone, English/Chinese, every page) are pixel-identical, and every test suite
  passes (29 + 108 + 71 backend checks, Flutter tests, browser flows, the live app story).
- `apps/rabbit_core/test/live_api_test.dart` updated for the sign-up consent rule of 2026-11-18 (it had not been
  re-run after that change).
- New `docs/PROJECT_GUIDE.md` (complete explanation for an AI or developer), this changelog, and a shorter CLAUDE.md.

## Update 2026-11-19: tasks follow the clock (expired, job time over, completed)
- Problem: the task screen showed "Finding a worker" after the start time and "Accepted" forever. Cause: the
  housekeeping only ran when a list loaded, and nothing ended a job unless the worker pressed Start and Finish.
- Now `catchUp()` runs on every task read as well as list loads. At start + hours an accepted job becomes
  `awaiting_confirm` ("Job time over, please confirm"); it becomes **Completed** when the customer confirms or
  automatically 48 h after the end. Not straight to Completed at the end time, because completing charges the card
  and owes the worker: the customer gets a window to say something went wrong. The 48 h is `AUTO_CONFIRM_MS`.
- Stripe card holds last about 7 days, and tasks can start 6 days ahead, so 48 h after the end could be too late.
  The server now stores Stripe's own deadline (`capture_before`, new table `task_extra`) when a payment is held and
  confirms 6 h before it if that comes first.
- New "Report a problem" for the customer (`POST /api/v1/tasks/:id/report`): no automatic charge; both apps say so;
  the owner sees it first in GET `/api/admin/tasks` and decides with POST `{task_id, action: 'confirm'|'release'}`.
- Apps show the automatic confirmation date. Tests: 29 + 126 + 71 backend checks, new Flutter tests in both apps.


## Update 2026-11-19: one payment, said clearly
- The owner noticed "Your card will be charged" and "pay your helper" at confirmation sounded like a second payment.
  There is only one: the card is held when the task is posted and that same amount is taken at confirmation. The
  customer app now says "This is the only payment" when paying, "release your payment to your helper" after the
  job, "This is not a new payment" in the Confirm dialog, and "Your payment stays on hold" after a reported problem.
  Wording only; no change to how money moves.

## Update 2026-11-19: admin Tasks and Payouts tabs, worker cancel and reports, no check-in/out
- `/admin.html` has tabs Workers / Tasks / Payouts. Tasks needing a decision (open report) stand out: red count on the
  tab and in the page title, red banner, red cards at the top with every report, both sides' contacts, the card hold
  deadline and buttons Charge customer & pay worker (only once the job started), Release money to customer, Dismiss
  report (new action: the job carries on). Payouts: owed first, FPS details, Mark paid. The owner chose no email per
  report for now.
- Workers can report problems too (new table `task_reports`, who/when/text; max 5 per person per task). Either side's
  open report pauses the automatic charge. Each side is told who reported.
- Workers can cancel an accepted job until 10 h before the start, never later (server-checked, `too_late`). The task
  goes back to `open` with the card hold kept; the customer is told; that worker cannot see or take it again
  (`task_dropouts`, error `dropped`); the next worker sees only chat sent since they accepted.
- No more Start/Finish: the server moves an accepted job to in_progress at its start and awaiting_confirm at its end.
  The routes are removed. Side effect: the customer can no longer cancel once the start time has passed.
- Tests: 29 + 148 + 71 backend checks; new Flutter tests (worker cancel/report, customer messages); the live client
  test moves the start time in the local database (`--dart-define=DBDIR`). Admin page clicked through in a browser.

## Update 2026-11-21: notifications (Android) and the every-minute timer
- Push notifications through Firebase Cloud Messaging (free), Android only: iPhone needs the paid Apple Developer
  Program, so the owner chose Android for now and asked for a reminder (CLAUDE.md).
- Server: lib/app/push.js (texts in en/zh/cn, queue `push_queue`, phones `push_tokens`, FCM HTTP v1 with a signed
  service-account JWT, access token kept in `app_cache`). A queue because the Workers free plan allows 50 outside
  calls per request (Cloudflare limits page, read 2026-11-21) and each notification is one call.
- Timer: Cloudflare Pages cannot have Cron Triggers, so `cron/` is a tiny separate Worker (1 of the 5 free timers)
  calling POST /api/cron every minute with CRON_SECRET. Time rules, reminders and notifications no longer wait for
  someone to open an app.
- Apps: `Push` in rabbit_core; Firebase starts from res/values/firebase.xml written by tools/firebase-android.mjs
  instead of Google's Gradle plugin (its compatibility with this project's AGP 9.1 could not be checked without an
  Android SDK; the Gradle files are unchanged). Classic FCM registration tokens on purpose (see PROJECT_GUIDE 8).
  White status-bar rabbit from the brand mark's outline (tools/make_icons.py).
- setup.mjs: asks for the Firebase key file, creates CRON_SECRET, deploys the timer (8 steps). Input lines are queued
  so answers typed ahead are not lost. Tested against a stand-in for wrangler (first run, re-run, no input).
- Tests: 29 + 170 + 71 backend checks (22 new for notifications, with a Google stand-in that verifies the signature),
  Flutter tests, live client test. Not tested: a real phone, real Firebase, the real timer on Cloudflare, an Android build.

## Update 2026-11-25: Firebase project connected
- The owner's Firebase project `rabbitotg-e49e5` (both Android apps). `tools/firebase-android.mjs` wrote both
  `firebase.xml` files; the google-services.json is kept in `apps/firebase/` so they can be regenerated. Zips now
  include them. Still to do by the owner: give setup.mjs the service account key (secret) and rebuild the apps.

## Update 2026-11-25: CAPTCHA and a wait between codes
- Every code email now goes through, cheapest first: 90 s since the last code to that address (`too_soon`), the
  existing 5 per address / 20 per IP per hour (`rate`), then Cloudflare Turnstile (lib/captcha.js). A refused request
  does not use up the CAPTCHA token or start the wait.
- Turnstile is off until both TURNSTILE_SITE_KEY and TURNSTILE_SECRET are set (setup.mjs asks), so nothing breaks
  before the owner makes the widget. /api/health gives browsers the public site key.
- Website: js/captcha.js (loaded only when a code is asked for; invisible unless Cloudflare is unsure), "Send again in
  N s" countdown, CSP allows challenges.cloudflare.com (script and frame).
- Apps: the app API is as open as the website, so the apps get the CAPTCHA too: on captcha_required the login screen
  opens /captcha.html in a web view (webview_flutter) and retries with the token. Countdown on "Send again"; the two
  buttons wrap on narrow phones (an overflow the new test found).
- tools/make_cn.py had stopped working after the 2026-11-18 reformat (it looked for "const ZH="); fixed, output
  checked identical apart from the new lines. Mainland fix 机械人 -> 机器人 in both Chinese generators.

## Update 2026-11-25: "verified" means approved to work
- The only difference between "verified" and "active" was that only active workers saw jobs, so the owner asked to keep
  one: verified now unlocks jobs; "active" is gone from the admin page and refused by /api/admin/status.
- db/schema.sql ends with an idempotent UPDATE converting old active rows to verified on the next deploy (a data change,
  not a table change, so it is safe to re-run); the server (APPROVED in lib/app/core.js), the job alerts, the admin
  page and the Partner app still treat a leftover "active" like verified.
- Found by the live client test: the 90 s wait counted per address, so a worker who confirmed their email on the
  website could not sign in to the app for 90 s. It now counts per address and kind of code (from email_codes).

## Version 19 (2026-12)
In-app worker application with a private Google Form for documents, bank details instead of FPS, phone required, cash or card per job (cash share via `CASH_FEE_PCT`, default 0), 1 to 5 helpers per job, job reposting, Popular job ideas, optional photos, guest browsing in the customer app, new design for both apps, admin Applicants tab. New tables only: `worker_apps`, `worker_bank`, `task_meta`, `cash_fees`, `photos`. Backend tested; Flutter code NOT compiled. See PROJECT_GUIDE section 16.
