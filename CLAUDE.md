# RabbitOTG (Rabbit On The Go)

On-demand helper marketplace for Hong Kong, pre-launch: a website (worker registration, customer sign-up, privacy,
admin) and two Flutter apps (customer "RabbitOTG", worker "RabbitOTG Partner") on a Cloudflare Pages + D1 backend.

**Read `docs/PROJECT_GUIDE.md` first.** It explains the whole codebase: architecture, every file, the database, every
endpoint, the main flows, settings, testing, conventions and how to make common changes. `docs/CHANGELOG.md` has the
dated history and the reasons behind decisions. Owner-facing steps are in `README.md` and `apps/README.md`.

## Rules
- Never invent statistics, reviews, testimonials or worker counts. The registered-worker count comes only from the
  database (or the visitor's own browser in labelled preview mode). Other counters read "Pre-launch" until real data exists.
- The 1,000 worker sign-up goal is a campaign target, not an achieved result. Keep that clear. Registering does not
  guarantee jobs or income: never imply it.
- Never promise worker availability or imply AI matches are real where something is a demo (the website's AI chat and
  manual hiring are demos; the customer app's assistant is real but only drafts, the customer always checks).
- Matching uses skills, availability and job-related needs. Gender is never a criterion.
- Keep copy plain and friendly, short sentences. No long dashes.
- Every form rule is repeated on the server. HKIDs only encrypted; addresses never sent to the AI; "already
  registered" answers only after the right email code; consents stored with `picsVersion`.
- NEVER change or lose the `HKID_KEY` secret: stored HKIDs become unreadable.
- Schema files are re-run on every deploy and can only add tables: put new data for an existing table in a new table.
  (A data fix that is safe to repeat, like the UPDATE at the end of db/schema.sql, is fine.)
- Website images are cached for a year: a changed image needs a new file name.
- Desktop and tablet layouts were pixel-checked and must not change when fixing phone layout: phone-only CSS goes in
  the block at the end of `public/css/styles.css`.
- Keep the code readable: Prettier (`.prettierrc.json`) for JS/CSS, `dart format --line-length 120` for Dart, and
  comments that explain what things are for. Generated files (`public/js/i18n.cn.js`, `zh_hant.dart`, `zh_hans.dart`,
  icons) are changed through their scripts in `tools/`, never by hand.
- Before handing work back: run the tests in docs/PROJECT_GUIDE.md section 11 and say plainly what was and was not
  tested (real phones, real Stripe/Resend/AI and the real Cloudflare account have never been tested from here).

## Brand
- Name: RabbitOTG (also "Rabbitonthego"). Tagline: "On-demand help. Wherever life takes you."
- Website colours: primary #1877F2 (fills, accents), deep #0866FF (button fills), text blue #0B5FD9, navy #102A43,
  hero navy #001b3a, accent yellow #FFD60A on dark sections only. Fonts: Figtree (body), Silkscreen (pixel
  headings), Noto Sans HK for Chinese.
- Logos and icons come only from the official brand kit in `brand/` via `python3 tools/make_icons.py`; never redraw
  the logo; never put the full logo directly on dark blue (white plate or the dark app icon). The kit also defines
  colours (Navy #05326B, Royal Blue #0363EA, Brand Blue #0A98FA, Sky #1CBCFE, Ice #EEF6FF, Slate #5B6F8A) and
  Montserrat, NOT applied yet: the owner said "use this pack for media resources for now". Ask before changing
  colours or fonts.

## Working with the owner
- The owner is not a developer. Explain in plain words, say what to run and where, and keep them informed of risks
  (privacy, money, legal). They deploy from Windows with `node tools\setup.mjs` (and `stripe-setup.cmd`).
- Work has been delivered as a zip of the `rabbitotg` folder (`rabbitotg-website_<n>.zip`, latest 18), built on top of
  the previous zip so files git ignores but Android builds need (Gradle wrapper etc.) are kept.
- Firebase (Android notifications) is connected: project `rabbitotg-e49e5`. Its google-services.json (not secret) is
  kept at `apps/firebase/google-services.json`; `apps/*/android/app/src/main/res/values/firebase.xml` are generated
  from it by `node tools/firebase-android.mjs apps/firebase/google-services.json`. Keep them in every zip. The
  service account key is secret and lives only in Cloudflare (never in the project).
- RabbitOTG is a Hong Kong company: check that any outside service serves Hong Kong (OpenAI, Anthropic and the Gemini
  API do not).

## Reminders for the owner
- CAPTCHA: built 2026-11-25 (Turnstile on both website forms and app sign-in, plus 90 s between codes), but it is
  OFF until the owner creates the Turnstile widget and gives setup.mjs the two keys. Remind them until it is on.
- iPhone notifications: the owner chose Android only on 2026-11-21 because iPhone needs the paid Apple Developer
  Program (US$99/year) and asked to be reminded, like the CAPTCHA. Bring it up before an iPhone release or launch.
  Steps then: Apple Developer account, APNs key uploaded to Firebase, iOS app in Firebase + GoogleService-Info.plist,
  Push Notifications capability in Xcode, and allow iOS in apps/rabbit_core/lib/src/push.dart (Platform.isAndroid).

## Next steps
- Deploy: `node tools\setup.mjs` (README steps), custom domain in Cloudflare, one real registration as a test, delete it.
- Legal: privacy statement and HKID collection reviewed by a lawyer; then `legalReviewed: true` in `public/js/config.js`.
  Chinese text reviewed by native speakers.
- CAPTCHA keys (see Reminders), SMS verification of mobile numbers. Email to the owner when a problem is reported: the
  owner said "not for now" (2026-11-19); reports show in /admin.html, Tasks tab.
- Apps: real Android/iOS builds and phone tests (notifications never tested on a real phone or real Firebase),
  Stripe Connect for payouts (legal check first), app-store listings; availability in matching; multi-helper tasks.
- Privacy statement: mention notifications (the phone's notification token is stored to send them).
- Test the real AI (Gemma 4 on Workers AI) with real Cantonese, Mandarin and English requests; watch the logs for
  "assistant: unreadable start".
- The website's AI chat is still a demo: connecting it to the real assistant needs website sign-in or a CAPTCHA.
- Domain and Hong Kong trademark checks before launch.
