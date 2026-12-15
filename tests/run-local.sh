#!/bin/sh
# Runs both test files against a fresh local database. Needs .dev.vars (see tests/app.test.mjs) and wrangler on the PATH (npx wrangler works).
# Usage: sh tests/run-local.sh <ADMIN_TOKEN that is in .dev.vars>
# Real Workers AI needs a Cloudflare login, so the server runs from a temporary folder whose wrangler.toml has no [ai] section;
# tests/mock-ai.mjs plays the AI instead (AI_API_BASE in .dev.vars). The project's own wrangler.toml is never changed.
set -e
node tests/assistant.unit.mjs | grep -v '^PASS'   # no server needed
TOKEN="$1"; W="${WRANGLER:-npx wrangler}"; ROOT="$(pwd)"
WD="$(mktemp -d)"
for d in public functions lib db; do ln -s "$ROOT/$d" "$WD/$d"; done
cp "$ROOT/.dev.vars" "$WD/"; sed '/^\[ai\]/,/^binding/d' "$ROOT/wrangler.toml" > "$WD/wrangler.toml"
node "$ROOT/tests/fcm-test-vars.mjs" "$WD/fcm-pub.pem" >> "$WD/.dev.vars"   # notifications: fake Firebase key + CRON_SECRET
# CAPTCHA on (stand-in tests/mock-turnstile.mjs) and 1 s instead of 90 s between codes to one address
printf 'TURNSTILE_SITE_KEY=1x00000000000000000000AA\nTURNSTILE_SECRET=test-turnstile-secret\nTURNSTILE_VERIFY_URL=http://127.0.0.1:8794/verify\nOTP_COOLDOWN_S=1\n' >> "$WD/.dev.vars"
cd "$WD"
for T in app api; do
  kill $(pgrep -f "[p]ages dev") 2>/dev/null || true; sleep 2
  rm -rf .wrangler
  for f in db/schema.sql db/app.sql; do $W d1 execute rabbitotg --local --file=$f --yes >/dev/null 2>&1; done
  $W pages dev public --port 8788 >/tmp/pagesdev.log 2>&1 &
  sleep 18
  FCM_PUB="$WD/fcm-pub.pem" WRANGLER="$W" node "$ROOT/tests/$T.test.mjs" http://127.0.0.1:8788 "$TOKEN" | grep -v '^PASS'   # WRANGLER: app tests move task times in the local database
done
kill $(pgrep -f "[p]ages dev") 2>/dev/null || true
cd "$ROOT"; rm -rf "$WD"
