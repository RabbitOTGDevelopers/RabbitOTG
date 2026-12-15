# RabbitOTG mobile apps (Flutter)

Two apps that share one package and talk to the same backend as the website (`/api/v1/*`, Cloudflare Pages Functions + D1).

```
apps/
├─ rabbit_core/   Shared Dart package: API client, models, sign-in, theme, 3 languages, common screens (login, chat, rating, profile)
├─ customer/      "RabbitOTG": customers post a task, pay, chat, confirm, rate      (com.rabbitotg.customer)
└─ worker/        "RabbitOTG Partner": approved workers see matching jobs, accept, do, get rated   (com.rabbitotg.worker)
```

Icons and splash screens come from the brand kit in `brand/` (built by `tools/make_icons.py`): the customer app uses the light app icon, the worker app the dark one. Flutter builds Android and iOS from the same code. The `android/` and `ios/` folders in each app are the standard ones from `flutter create`, with the internet permission, the app names and the "open web links" setting added.

## What the apps do

**Customer:** log in or sign up with an email address and a 6-digit code sent by email (the same step does both; a new email gets an account and sees "Create your account", a known one sees "Welcome back") → give a name and a Hong Kong mobile number (required, not verified yet) → post a task (type, title, details, district, address, start time, hours, price) → pay by card on a Stripe page (the amount is only *held*) → a matching worker accepts → chat → the job is in progress from its start time and over at its end time (nobody checks in or out) → the customer confirms (the held amount is taken and goes to the worker; the app makes clear this is not a second payment) or, after 48 hours of silence, it is confirmed automatically and shows **Completed** → both sides rate. If something went wrong the customer (or the worker) taps **Report a problem**: nothing is charged automatically and you decide (see below). If the worker cancels, the task looks for another helper and the customer is told. The customer can cancel before the job starts and the hold is released.

**Task assistant (AI):** "Post a task" opens a chat. The customer describes the job in English, Cantonese or Mandarin; the AI asks short questions and fills in the type of work, title, district, start time, hours and price. "Review and post" opens the normal form with those filled in; the customer checks them, adds the address (never sent to the AI) and pays. "Use the form" skips the chat. The AI runs on Cloudflare Workers AI (no key; see the main README) and is limited to 40 turns per customer per hour and `AI_DAILY_LIMIT` (default 400) turns a day in total.

**Worker:** workers still register on the website (someone who logs in to the Partner app without a registration is shown why and sent there with their email filled in), where they confirm their email with a code. Signing in to the app with that same email links the app to the registration (name and mobile are copied from it). When the owner sets them to **verified** in `/admin.html`, the app shows jobs that match their skills and areas (never gender). They accept (first come, first served), see the address, chat, and see what they earn after the platform share. There is no check-in or check-out: the job starts and ends at the booked times. They can cancel until 10 hours before the start (not later; the job then goes back to other workers and they cannot take it again) and report a problem. The owner pays workers by hand, by FPS, and marks it paid (see below). Workers give their FPS details (FPS ID, mobile or email) at registration or in the app under Profile > How we pay you; the Earnings tab reminds them while it is missing.

Both apps: English, Traditional Chinese, Simplified Chinese (switch in the top bar; the first language follows the phone).

## What you need to switch on (once)

The apps need two things on the backend. Run `node tools\setup.mjs` first (it creates the tables and asks for the Resend key), then:

1. **Stripe, test mode (sandbox).** In the Stripe dashboard open your sandbox, then Developers > API keys, and copy the **Secret key** (`sk_test_...`). Then double-click `stripe-setup.cmd` in the project folder (or run `node tools\stripe-setup.mjs`) and paste it. The script checks the key with Stripe, refuses live keys, creates the webhook in your sandbox (`https://rabbitotg.com/api/v1/stripe/webhook`, events `checkout.session.completed` and `payment_intent.amount_capturable_updated`), asks for the platform share (`PLATFORM_FEE_PCT`, 0 to 50; press Enter to skip), saves `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `PLATFORM_FEE_PCT` and `SITE_URL` in Cloudflare, and redeploys. Run it again any time, for example with a new key or another address: it replaces the webhook it made before.
2. **Sign-in emails** use the same Resend key as the website (`RESEND_API_KEY`, asked for by `tools/setup.mjs`; see the main README). Without it nobody can sign in. Twilio is no longer used: SMS codes were replaced by email codes to avoid SMS costs, and SMS checks of the mobile number are planned to return later.
3. After paying, Stripe sends people to `https://rabbitotg.com/pay-done.html` (already in the site; the address comes from `SITE_URL`).
4. **Notifications (Android phones, optional, free).** Without this the apps work; people just see changes when they open them.
   1. Go to console.firebase.google.com, sign in with a Google account, **Create a project** (name it RabbitOTG; Google Analytics is not needed).
   2. In the project, **Add app > Android** twice: package name `com.rabbitotg.customer` (nickname RabbitOTG), then `com.rabbitotg.worker` (RabbitOTG Partner). Skip the "add Firebase SDK" steps.
   3. (Done 2026-11-25: project rabbitotg-e49e5, the file is kept in `apps/firebase/`.) Download **google-services.json** (Project settings > Your apps; after adding both apps, one file holds both). In the project folder run `node tools\firebase-android.mjs` followed by the path of that file (you can drag the file into the window). It should say both apps are connected. Then rebuild the apps.
   4. **Project settings > Service accounts > Generate new private key**: a second .json file downloads. Run `node tools\setup.mjs` and give it that file when it asks. **This one is secret**: keep it in your password manager, then delete the download.
   The setup script also starts a small every-minute timer in your Cloudflare account ("rabbitotg-timer"). It sends notifications and moves tasks on by time (expired, job over, reminders) even when nobody opens an app.
   **iPhone:** not yet. It needs the paid Apple Developer Program (US$99 a year).

**What people are notified about.** Workers: a new job that matches their skills and areas, the customer cancelled, a new chat message, the customer reported a problem, a reminder about 1 hour before the job, the job is completed (earnings added), you marked them paid, your decision on a report. Customers: a helper accepted, the helper cancelled, a new chat message, the helper reported a problem, the job time is over (please confirm), no helper took the task, the job was confirmed automatically, your decision on a report. Notifications never show addresses or chat text (they appear on the lock screen), and they come in the language the person chose in the app.

Test before going live: use Stripe test mode with card `4242 4242 4242 4242`. Check the whole story once with two phones (customer and worker). Moving to a live key is a separate decision (see Money flow below); the script refuses live keys for now.

## Run and build

Install Flutter (latest stable), Android Studio (for the Android SDK), and accept the licences (`flutter doctor`).

```
cd apps\customer
flutter pub get
flutter run                                          (a phone or emulator; uses https://rabbitotg.com)
flutter run --dart-define=API_BASE=http://10.0.2.2:8788     (Android emulator talking to a local server)
flutter build apk --release                          (a file you can install: build\app\outputs\flutter-apk\app-release.apk)
flutter build appbundle --release                    (the file Google Play wants)
```

Do the same in `apps\worker`. For Google Play you must sign the release with your own key (see Flutter's "Build and release an Android app"); the project currently signs releases with the debug key, which is fine for testing but not for the store.

**iOS:** the same code builds for iPhone on a Mac with Xcode and an Apple Developer account: `flutter build ios`. Set the bundle ids and signing in Xcode. Not done or tested here.

## Money flow (read this)

- The customer's card is **authorised** for the price when they pay (a hold, valid about 7 days, so tasks can start at most 6 days ahead). It is **captured** only when the customer confirms, or automatically 48 hours after the job ended (earlier if Stripe's hold would run out first). A task nobody took before its start becomes **Expired** and the hold is released.
- **Reported problems** (from the customer or the worker): decide them in `/admin.html`, Tasks tab (red cards at the top): Charge customer & pay worker, Release money to customer (task cancelled), or Dismiss report (the job carries on).
- If nobody accepts before the start time, or the customer cancels, the hold is released.
- At capture, the platform share (`PLATFORM_FEE_PCT`) is fixed and the worker's part goes into the `payouts` table as "owed". You see it at `GET /api/admin/payouts` (the workers' names, phones and FPS details), pay the worker yourself by FPS, then press Mark paid in `/admin.html`, Payouts tab.
- **Important:** taking customers' money and paying workers yourself is a *marketplace* arrangement. Stripe normally expects marketplaces to use Stripe Connect so Stripe pays workers directly. Ask Stripe (and a lawyer) whether your set-up is allowed in Hong Kong before taking live payments. Connect is the planned next step.

## How it hangs together

- Server code: `functions/api/v1/[[route]].js` → `lib/app/api.js` (all routes), `lib/otp.js` (6-digit email codes through Resend, shared with the website form), `lib/app/stripe.js` (Stripe over `fetch`, webhook signature check), `lib/app/core.js` (sessions, phone numbers). Tables: `db/app.sql` (`users`, `sessions`, `tasks`, `messages`, `ratings`, `payouts`, `task_extra`, `task_reports`, `task_dropouts`, ...); codes in `email_codes` and `email_log` (`db/schema.sql`).
- Sign-in token: 30 days, stored hashed in `sessions`, kept on the phone in secure storage (Keystore on Android, Keychain on iOS). Logging out deletes it on both sides.
- Housekeeping without a scheduler: expiring unpaid and unmatched tasks and auto-confirming run whenever someone loads their list.
- Chat and job lists refresh by polling every few seconds (no push notifications yet).
- Translations: `tools/make_app_i18n.py` holds the Traditional Chinese, builds both Chinese Dart files, and fails if the apps use English text it does not know.

## Tests

- `node tests/app.test.mjs <server> <admin token>` (with `tests/run-local.sh`): 82 checks of the server API against a local server and a stand-in for Stripe.
- `flutter test` in each app folder: shared unit tests, the customer and worker screens driven with a fake server.
- `rabbit_core/test/live_api_test.dart`: the real Dart client runs the whole customer + worker story against a local server (see the header of that file).

Not tested: building an Android APK or iOS app, real Stripe and Resend accounts (Resend was checked against a stand-in), real phones.

## Not built yet

Notifications on iPhone (needs the Apple Developer Program), card payouts to workers (Stripe Connect), worker documents and photo, maps and distance, disputes and refunds after capture, deleting an account, SMS verification of mobile numbers, an app-store listing.
