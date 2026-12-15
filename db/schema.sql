-- RabbitOTG worker registrations on Cloudflare D1 (SQLite). Applied by the setup script; safe to run again.
CREATE TABLE IF NOT EXISTS workers (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  ref               TEXT NOT NULL UNIQUE,
  created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  status            TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','contacted','verified','active','rejected')),
  name_en           TEXT NOT NULL,
  name_zh           TEXT,
  hkid_hash         TEXT UNIQUE,            -- keyed hash: blocks the same HKID twice (empty when the worker left the HKID blank)
  hkid_enc          TEXT,                   -- the HKID, AES-256-GCM encrypted
  hkid_masked       TEXT,
  dob               TEXT NOT NULL,
  phone             TEXT NOT NULL UNIQUE,
  whatsapp          INTEGER NOT NULL DEFAULT 0,
  email             TEXT NOT NULL,
  district          TEXT NOT NULL,
  skills            TEXT NOT NULL,          -- JSON lists below
  experience        TEXT NOT NULL,
  languages         TEXT NOT NULL,
  bio               TEXT,
  days              TEXT NOT NULL,
  slots             TEXT NOT NULL,
  hours_per_week    TEXT NOT NULL,
  available_from    TEXT NOT NULL,
  anywhere          INTEGER NOT NULL DEFAULT 0,
  areas             TEXT NOT NULL DEFAULT '[]',
  rate              INTEGER,
  em_name           TEXT NOT NULL,
  em_phone          TEXT NOT NULL,
  consent_marketing INTEGER NOT NULL DEFAULT 0,
  pics_version      TEXT,
  ui_lang           TEXT,
  ip                TEXT
);
CREATE INDEX IF NOT EXISTS workers_status_idx ON workers (status);
CREATE INDEX IF NOT EXISTS workers_ip_idx ON workers (ip, created_at);
CREATE UNIQUE INDEX IF NOT EXISTS workers_email_idx ON workers (email);   -- the email is confirmed by a code and links the worker app
CREATE TABLE IF NOT EXISTS admin_attempts (ip TEXT NOT NULL, at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS admin_attempts_idx ON admin_attempts (ip, at);
-- Email codes (lib/otp.js): app sign-in ('app') and the registration form ('join'). Only a hash of the code is stored.
CREATE TABLE IF NOT EXISTS email_codes (
  email TEXT NOT NULL, purpose TEXT NOT NULL, code_hash TEXT, expires_at INTEGER NOT NULL, tries INTEGER NOT NULL DEFAULT 0,
  verified_until INTEGER,                      -- website forms only ('join', 'signup'): the form may be sent until this time
  PRIMARY KEY (email, purpose)
);
CREATE TABLE IF NOT EXISTS email_log (email TEXT NOT NULL, ip TEXT, at INTEGER NOT NULL);   -- rate limiting for code emails
CREATE INDEX IF NOT EXISTS email_log_email_idx ON email_log (email, at);
CREATE INDEX IF NOT EXISTS email_log_ip_idx ON email_log (ip, at);
-- How to pay a worker by hand (FPS ID, mobile or email). A separate table so the existing workers table needs no change. Key: workers.ref.
CREATE TABLE IF NOT EXISTS worker_payout (ref TEXT PRIMARY KEY, fps TEXT NOT NULL, updated_at TEXT NOT NULL);
-- 2026-11-25: "active" and "verified" were merged; "verified" now means approved to work. Converts old rows (safe to re-run).
UPDATE workers SET status = 'verified' WHERE status = 'active';
