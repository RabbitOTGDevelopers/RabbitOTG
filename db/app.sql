-- Tables for the customer and worker apps. Applied by the setup script after schema.sql; safe to run again.
-- Sign-in codes live in email_codes and email_log (schema.sql), shared with the website form.
CREATE TABLE IF NOT EXISTS users (
  id         TEXT PRIMARY KEY,
  email      TEXT NOT NULL UNIQUE,              -- sign-in identity, confirmed by an emailed code
  phone      TEXT,                              -- +852 mobile, required before posting a task; NOT verified yet
  name       TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  last_login TEXT
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,                -- SHA-256 of the token; the token itself is never stored
  user_id    TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions (user_id);
CREATE TABLE IF NOT EXISTS tasks (
  id             TEXT PRIMARY KEY,
  customer_id    TEXT NOT NULL,
  category       TEXT NOT NULL,
  title          TEXT NOT NULL,
  description    TEXT,
  district       TEXT NOT NULL,
  address        TEXT NOT NULL,               -- shown to the worker only after they accept
  starts_at      TEXT NOT NULL,
  hours          INTEGER NOT NULL,
  price_cents    INTEGER NOT NULL,            -- total in HKD cents
  fee_cents      INTEGER NOT NULL DEFAULT 0,  -- RabbitOTG's share, fixed when the task is confirmed
  status         TEXT NOT NULL DEFAULT 'awaiting_payment'
                 CHECK (status IN ('awaiting_payment','open','accepted','in_progress','awaiting_confirm','completed','cancelled','expired')),
  pay_status     TEXT NOT NULL DEFAULT 'unpaid' CHECK (pay_status IN ('unpaid','authorized','captured','canceled')),
  stripe_session TEXT,
  stripe_pi      TEXT,
  worker_user_id TEXT,
  created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  accepted_at    TEXT, started_at TEXT, finished_at TEXT, confirmed_at TEXT, cancelled_at TEXT
);
CREATE INDEX IF NOT EXISTS tasks_status_idx ON tasks (status, starts_at);
CREATE INDEX IF NOT EXISTS tasks_customer_idx ON tasks (customer_id, created_at);
CREATE INDEX IF NOT EXISTS tasks_worker_idx ON tasks (worker_user_id, created_at);
CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT, task_id TEXT NOT NULL, sender_id TEXT NOT NULL, body TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS messages_task_idx ON messages (task_id, id);
CREATE TABLE IF NOT EXISTS ratings (
  task_id TEXT NOT NULL, from_user TEXT NOT NULL, to_user TEXT NOT NULL, stars INTEGER NOT NULL CHECK (stars BETWEEN 1 AND 5), comment TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (task_id, from_user)
);
CREATE INDEX IF NOT EXISTS ratings_to_idx ON ratings (to_user);
CREATE TABLE IF NOT EXISTS payouts (          -- what RabbitOTG owes each worker once a task is paid for
  task_id TEXT PRIMARY KEY, worker_user_id TEXT NOT NULL, amount_cents INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'owed' CHECK (status IN ('owed','paid')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), paid_at TEXT
);
CREATE INDEX IF NOT EXISTS payouts_worker_idx ON payouts (worker_user_id, status);
CREATE TABLE IF NOT EXISTS ai_log (           -- one row per AI assistant turn: rate limits and token use (lib/app/assistant.js)
  user_id TEXT NOT NULL, at INTEGER NOT NULL, tokens INTEGER
);
CREATE INDEX IF NOT EXISTS ai_log_user_idx ON ai_log (user_id, at);
CREATE INDEX IF NOT EXISTS ai_log_at_idx ON ai_log (at);
CREATE TABLE IF NOT EXISTS user_consents (    -- what a customer agreed to at sign-up: on the website (functions/api/signup.js) or in the app (PATCH /api/v1/me)
  user_id TEXT NOT NULL, kind TEXT NOT NULL, version TEXT, ui_lang TEXT, at TEXT NOT NULL   -- kind: 'pics' or 'marketing'
);
CREATE INDEX IF NOT EXISTS user_consents_user_idx ON user_consents (user_id);
CREATE TABLE IF NOT EXISTS task_extra (       -- more about a task, kept apart so the tasks table needs no change (lib/app/api.js)
  task_id        TEXT PRIMARY KEY,
  capture_before INTEGER,                      -- unix seconds: Stripe's deadline to take the held money
  issue TEXT, issue_at TEXT,                   -- the customer's "Report a problem" (stops automatic confirmation)
  resolved_at TEXT, resolution TEXT            -- the owner's decision: 'confirmed' or 'released'
);
CREATE TABLE IF NOT EXISTS task_reports (     -- every problem report, by the customer or the worker (lib/app/api.js report())
  id INTEGER PRIMARY KEY AUTOINCREMENT, task_id TEXT NOT NULL, user_id TEXT NOT NULL,
  role TEXT NOT NULL,                          -- 'customer' or 'worker'
  reason TEXT NOT NULL, at TEXT NOT NULL,
  closed_at TEXT                               -- set when the owner decided, or the worker cancelled the job
);
CREATE INDEX IF NOT EXISTS task_reports_task_idx ON task_reports (task_id, at);
CREATE TABLE IF NOT EXISTS task_dropouts (    -- a worker cancelled an accepted job (10 h or more before the start); they cannot take it again
  task_id TEXT NOT NULL, worker_user_id TEXT NOT NULL, at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS task_dropouts_task_idx ON task_dropouts (task_id, worker_user_id);
CREATE TABLE IF NOT EXISTS push_tokens (      -- phones that get notifications (lib/app/push.js): one row per app install
  token TEXT PRIMARY KEY, user_id TEXT NOT NULL, app TEXT NOT NULL,   -- app: 'customer' or 'worker'
  lang TEXT, updated_at TEXT NOT NULL                                  -- lang: 'en', 'zh' or 'cn' (notification language)
);
CREATE INDEX IF NOT EXISTS push_tokens_user_idx ON push_tokens (user_id, app);
CREATE TABLE IF NOT EXISTS push_queue (       -- notifications waiting to be sent (and sent ones, kept 2 days)
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL, app TEXT NOT NULL, kind TEXT NOT NULL,
  task_id TEXT, vars TEXT, created_at TEXT NOT NULL, sent_at TEXT, tries INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS push_queue_todo_idx ON push_queue (sent_at, id);
CREATE INDEX IF NOT EXISTS push_queue_task_idx ON push_queue (task_id, kind, user_id);
CREATE TABLE IF NOT EXISTS app_cache (        -- small values kept between requests (the Google access token for notifications)
  key TEXT PRIMARY KEY, value TEXT, expires_at INTEGER
);
-- ---- Added with version 19 (new tables only; the old ones stay as they were) ----
CREATE TABLE IF NOT EXISTS worker_apps (      -- someone who applied to be a worker in the Partner app. The ID documents themselves go to the owner's Google Form, never to this database.
  user_id    TEXT PRIMARY KEY,
  ref        TEXT NOT NULL UNIQUE,            -- 'A-' + 8 hex digits, what the owner sees
  status     TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','contacted','verified','rejected')),
  name       TEXT NOT NULL,
  skills     TEXT NOT NULL DEFAULT '[]',      -- JSON lists, used for matching like the website registration's
  areas      TEXT NOT NULL DEFAULT '[]',
  anywhere   INTEGER NOT NULL DEFAULT 0,
  non_local  INTEGER NOT NULL DEFAULT 0,      -- 1 when the applicant said they are not a Hong Kong resident (the form then asks for visa, NOL and passport)
  form_at    TEXT,                            -- when they said they had sent the Google Form
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS worker_apps_status_idx ON worker_apps (status);
CREATE TABLE IF NOT EXISTS worker_bank (      -- where the owner sends a worker's earnings by bank transfer (replaces FPS in the app)
  user_id      TEXT PRIMARY KEY,
  bank         TEXT NOT NULL,
  holder       TEXT NOT NULL,
  account_enc  TEXT NOT NULL,                 -- the account number, AES-256-GCM encrypted with HKID_KEY (lib/crypto.js)
  account_last TEXT NOT NULL,                 -- last 4 digits, safe to show
  updated_at   TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS task_meta (        -- how a task is paid and grouped, kept apart so the tasks table needs no change. No row = a digital, single-helper task (old tasks).
  task_id    TEXT PRIMARY KEY,
  pay_mode   TEXT NOT NULL DEFAULT 'digital' CHECK (pay_mode IN ('digital','cash')),   -- chosen when posting, never changed
  group_id   TEXT,                            -- tasks posted together for several helpers share it (one card hold for all)
  seq        INTEGER NOT NULL DEFAULT 1,      -- 1..group_size
  group_size INTEGER NOT NULL DEFAULT 1,
  settled    INTEGER NOT NULL DEFAULT 0,      -- 1 once the group's card hold was taken or given back
  repost_of  TEXT
);
CREATE INDEX IF NOT EXISTS task_meta_group_idx ON task_meta (group_id);
CREATE TABLE IF NOT EXISTS cash_fees (        -- RabbitOTG's share of cash jobs (CASH_FEE_PCT). Rows exist only while the share is above 0. Not collected automatically yet.
  task_id TEXT PRIMARY KEY, worker_user_id TEXT NOT NULL, amount_cents INTEGER NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS photos (           -- optional pictures, small JPEG/PNG kept as base64 text (the apps shrink them first)
  id         TEXT PRIMARY KEY,
  owner_id   TEXT NOT NULL,
  kind       TEXT NOT NULL CHECK (kind IN ('avatar','task')),
  task_id    TEXT,
  mime       TEXT NOT NULL,
  data       TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS photos_owner_idx ON photos (owner_id, kind);
CREATE INDEX IF NOT EXISTS photos_task_idx ON photos (task_id);
