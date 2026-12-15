# RabbitOTG website

Pre-launch site for RabbitOTG (Rabbit On The Go): home page, AI assistant demo, worker registration with a live
1,000-worker milestone, privacy statement, an owner admin page, and three languages (English, 繁體中文, 简体中文).

Everything runs on **Cloudflare's free plan**: the website, the registration service and the database. The only other service is
**Resend** (free plan: 100 emails a day), which emails the 6-digit codes that confirm email addresses.

## Launch (Windows, about 15 minutes)

You need: a Windows PC, your Cloudflare account (the one with your domain), the free program Node.js, and a free Resend account.

0. **Set up Resend** (about 10 minutes, once). Sign up at resend.com. Under **Domains** add `rabbitotg.com`; Resend shows a few DNS
   records: add each one in Cloudflare (your domain > DNS > Records) and wait until Resend says **Verified**. Then under **API Keys**
   create a key with **Sending access** and keep it for step 4 (it starts with `re_`). Codes are sent from `no-reply@rabbitotg.com`;
   to use another sender, add the secret `EMAIL_FROM` (for example `RabbitOTG <hello@rabbitotg.com>`).

1. **Install Node.js.** Go to nodejs.org, download the **LTS** version, run the installer and accept the defaults.
2. **Unzip this package** (right-click > Extract All). Open the inner `rabbitotg` folder, the one containing `setup.cmd` and `wrangler.toml`.
3. **Open a Command Prompt in that folder.** Click the address bar of File Explorer, type `cmd`, press Enter.
4. **Run the setup.** Type `node tools\setup.mjs` and press Enter.
   - A browser window opens. Click **Allow** to let it use your Cloudflare account, then return to the black window.
   - It creates the database near Hong Kong, the tables, three secret keys and the website, then prints your address.
   - It asks once for the Resend key from step 0: paste it and press Enter. Without it nobody can confirm an email, so nobody can register.
   - It takes 2 to 3 minutes the first time.
5. **Save the admin token now.** The setup prints it once and also saves it with the two encryption keys in
   `RabbitOTG-SECRETS-SAVE-THEN-DELETE.txt`. Copy all three into a password manager, then delete that file.
   If the encryption key is lost, stored HKID numbers cannot be read.
6. **Add your domain.** In the Cloudflare dashboard open **Workers & Pages**, click **rabbitotg**, open **Custom domains**,
   add your domain. DNS and the padlock are set up for you.
7. **Test with yourself.** Open `https://yourdomain/#join`. There should be no yellow "Preview mode" banner, and the milestone
   should say **Live count**. Register once with your own email: press **Send code**, enter the code from the email (check spam),
   and finish the form (test HKID `A123456(3)`, mobile `6123 4567`, emergency `9123 4567`). Then open
   `https://yourdomain/admin.html`, sign in with the admin token and check the row. Delete it.
8. **Share** `https://yourdomain/#join`.

To change the site later, edit the files and run `node tools\setup.mjs` again. It only redeploys and never changes your keys.

## Sign-up pages

- Workers: `https://yourdomain/#join` (the 4-step registration). They can add FPS details for payment there or later in the Partner app.
- Customers: `https://yourdomain/#signup` (name, email confirmed by a code, mobile). It creates the account the customer app uses:
  when the app is available, they sign in with that email and can post a task straight away. If they ticked "Email me when the
  app is ready", that choice is saved in the `user_consents` table.

## AI task assistant (customer app)

Runs on **Cloudflare Workers AI**, on the same account: no key, nothing to sign up for. `wrangler.toml` connects it (`[ai]`), and
`node tools\setup.mjs` deploys it. The free plan includes 10,000 "Neurons" a day; to stay inside it the assistant stops after
`AI_DAILY_LIMIT` turns a day (default 400, a rough estimate; check Workers AI usage in the Cloudflare dashboard and adjust with
`npx wrangler pages secret put AI_DAILY_LIMIT --project-name rabbitotg`). Customers then see "busy" and can use the form.
More needs the Workers Paid plan (US$5 a month minimum). The model is set in `lib/ai.js`; that file is the only one to change to use
another AI provider. Note: OpenAI, Anthropic and Google's Gemini API do not serve Hong Kong companies.

## Stripe for the apps (test mode)

Double-click `stripe-setup.cmd` (or run `node tools\stripe-setup.mjs`) and paste your Stripe sandbox **Secret key** (`sk_test_...`).
It does the rest: checks the key, creates the Stripe webhook, saves the keys in Cloudflare and redeploys. Details in `apps/README.md`.

## Stopping code spam (CAPTCHA)

Every code email (both website forms and app sign-in) needs a short wait (90 seconds between two codes of the same kind to one address) and,
once you add the keys, Cloudflare's free CAPTCHA (Turnstile, usually invisible). To switch the CAPTCHA on: in the Cloudflare
dashboard open **Turnstile > Add widget**, name it RabbitOTG, add the hostnames `rabbitotg.com` and `rabbitotg.pages.dev`,
choose **Managed**, then run `node tools\setup.mjs` and paste the Site Key and the Secret Key when it asks. If you later use
another web address, add it to the widget's hostnames too, or the check fails there.

## Notifications (Android apps)

Optional and free (Google Firebase). Steps in `apps/README.md`, "What you need to switch on", point 4: create a Firebase project,
run `node tools\firebase-android.mjs` with its google-services.json, and give `tools\setup.mjs` the service account key file.
iPhone notifications need the paid Apple Developer Program and are not set up yet.

## Managing registrations, tasks and payouts: `/admin.html`

Three tabs. **Tasks** shows a red count, a red banner and a red card for every task where the customer or the worker reported a problem: read the report, then press **Charge customer & pay worker**, **Release money to customer** or **Dismiss report** (the job carries on). Decide before the card hold ends (shown on the card). **Payouts** lists what you owe workers with their FPS details: send the money, then press **Mark paid**.

**Workers:** sign in with the admin token. You can search, open every detail (the full HKID is shown only when you press the button; the FPS details for paying the worker are there too),
change a person's status (new, contacted, verified, rejected; **verified** means approved: they can take jobs in the Partner app), delete someone who asks, and **Download CSV**.
Rejected people do not count toward the milestone. Wrong guesses are limited: 10 per 15 minutes per address.
Back up regularly. Two ways:
- Run `node tools\backup.mjs` in the project folder. It saves a full copy of the database into a `backups` folder (private, never upload it).
- Download a CSV from the admin page. It contains full HKID numbers for anyone who gave one, so store it carefully.

Cloudflare D1 also keeps its own point-in-time history ("Time Travel") for a limited number of days on the free plan, but do not rely on it alone.
The HKID field is optional on the form. Workers who leave it blank can still register; duplicates are then caught by the mobile number only.

Contact email: `privacy@rabbitotg.com` is set in `public/js/config.js`. For it to work, in Cloudflare open your domain, then Email, then Email Routing, and forward that address to your own inbox.

## Where the data lives

In a Cloudflare D1 database called `rabbitotg` (table `workers`), in the Asia-Pacific region. The HKID is stored encrypted (AES-256-GCM)
with a key kept as a Cloudflare secret, and a keyed hash blocks the same HKID registering twice. The public website can only
add one registration and read the total. Only the admin token can read people. Check Cloudflare's current free limits and
D1's backup and restore options for your plan.

## Before real people give you their HKID number

- [ ] **Get legal advice.** Hong Kong's privacy law (PDPO) and the privacy regulator's guidance limit when an HKID number may be collected.
      You may prefer to ask for it later, at the identity-check stage. If so, make it optional or remove it
      (form in `public/index.html`, rules in `public/js/join.js` and `lib/validate.js`).
- [ ] Have a lawyer approve the privacy text in `public/index.html` (`#tpl-pics`) and its translations in `public/js/i18n.js`.
      Then set `legalReviewed:true` in `public/js/config.js` and run the setup again. Until then the privacy page shows a "Draft" note.
- [ ] Put a real contact email in `contactEmail` in `public/js/config.js`.
- [ ] Turn on two-step login for your Cloudflare account.
- [ ] Have the Chinese text read by native speakers.

## What is in this folder

| Path | What it is |
| --- | --- |
| `docs/` | `PROJECT_GUIDE.md`: the complete explanation of the code (give it to an AI assistant first); `CHANGELOG.md`: history. |
| `public/` | The website: `index.html`, `admin.html`, `css/`, `js/`, `assets/`, `_headers` (security headers). |
| `functions/api/` | The backend (Cloudflare Pages Functions): `register`, `count`, `health`, `admin/[action]`. |
| `lib/` | Shared backend code: validation, encryption, email codes (`otp.js`), the AI provider (`ai.js`), the app API (`app/`, assistant in `app/assistant.js`). |
| `db/schema.sql` | The database tables. |
| `wrangler.toml` | Cloudflare project settings (the setup fills in the database id). |
| `tools/setup.mjs`, `setup.cmd` | One-command setup and deploy. |
| `tools/stripe-setup.mjs`, `stripe-setup.cmd` | Connects Stripe in test mode (see above). |
| `brand/` | The brand kit: logos, app icons, favicons and the brand guidelines PDF. `python3 tools/make_icons.py` (needs `pip install pillow`) rebuilds every logo and icon the site and apps use from it. |
| `tools/make_cn.py` | Rebuilds the Simplified Chinese text from the Traditional Chinese text. |
| `tests/api.test.mjs` | Backend tests (see below). |
| `supabase/` | An alternative backend for Supabase. Not needed on Cloudflare. |

## Languages

English is the text in `public/index.html`. Traditional Chinese is the `ZH` list in `public/js/i18n.js`. Simplified Chinese is generated:
after editing the Traditional text run `pip install opencc-python-reimplemented` then `python3 tools/make_cn.py`.

## Tests that were run

The backend was run in Cloudflare's own local runtime (`wrangler pages dev`) with a real SQLite database: 55 checks covering email codes, valid and
invalid registrations, duplicates, bots, the rate limit, admin sign-in, decryption, status changes, deletion and lock-out after wrong tries
(`node tests/api.test.mjs http://127.0.0.1:8788 <admin token>`). The website was tested against it in a browser, in three languages, on
desktop, tablet and phone. The setup script was tested against a stand-in for Cloudflare's tool (first run, re-run, half-set-up), and every
Wrangler command was checked against the real tool's help. **It has not been run against a real Cloudflare account**, because that needs
yours: do steps 3 to 7 and send any error text you see.

## Email codes (temporary)

The registration form confirms the worker's email with a 6-digit code before it can continue, and the apps sign in with an
emailed code. This replaced SMS codes to avoid SMS costs; SMS verification of the mobile number is planned to come back later.
Until then the mobile number is required but **not verified**. Codes last 10 minutes and 5 tries; each address can ask for 5 codes an
hour and each internet address for 20. Only a hash of each code is stored (`email_codes` table). Code: `lib/otp.js`,
`functions/api/email/send.js` and `check.js`. If Resend's free 100 emails a day runs out, codes fail until the next day.

## Not built yet

SMS verification of mobile numbers, real AI matching. The AI assistant is a labelled demo.
The AI assistant is a labelled demo.


## Mobile apps
The customer and worker apps (Flutter, Android first, iOS from the same code) are in `apps/`. See `apps/README.md` for what to switch on (Stripe), how to build them, and how the money flows. Re-run `node tools\setup.mjs` after updating to create the new tables.
