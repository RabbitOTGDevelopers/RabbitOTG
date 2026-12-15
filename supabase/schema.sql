-- RabbitOTG worker registration backend for Supabase (PostgreSQL).
-- Run this whole file once in the Supabase dashboard: SQL Editor > New query > paste > Run.
--
-- What it sets up
--   * public.workers            one row per registration. Nobody on the internet can read or change it.
--   * public.register_worker()  the only way the website can add a row. It re-checks every rule on the server.
--   * public.worker_count()     the only number the website can read (the milestone). No personal data.
--   * private.admin_workers     a view for you, in the SQL editor or with the service key. Shows the decrypted HKID.
--
-- HKID numbers are stored encrypted (pgcrypto) with a key kept in Supabase Vault, and a keyed hash is used to stop
-- the same HKID registering twice. Keep the Vault secrets safe: without them the encrypted HKIDs cannot be read.

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- Secrets (created once, on first run).
do $$
begin
  if not exists (select 1 from vault.decrypted_secrets where name = 'hkid_key') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'hkid_key');
  end if;
  if not exists (select 1 from vault.decrypted_secrets where name = 'hkid_pepper') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'hkid_pepper');
  end if;
end $$;

create table if not exists public.workers (
  id                uuid primary key default gen_random_uuid(),
  ref               text not null unique,
  created_at        timestamptz not null default now(),
  status            text not null default 'new' check (status in ('new','contacted','verified','active','rejected')),
  name_en           text not null,
  name_zh           text,
  hkid_hash         text not null unique,      -- keyed hash, used only to block duplicates
  hkid_enc          bytea not null,            -- the HKID, encrypted
  hkid_masked       text not null,             -- e.g. A123***(*)
  dob               date not null,
  phone             text not null unique,      -- +852XXXXXXXX
  whatsapp          boolean not null default false,
  email             text not null,
  district          text not null,
  skills            text[] not null,
  experience        text not null,
  languages         text[] not null,
  bio               text,
  days              text[] not null,
  slots             text[] not null,
  hours_per_week    text not null,
  available_from    text not null,
  anywhere          boolean not null default false,
  areas             text[] not null default '{}',
  rate              integer,
  em_name           text not null,
  em_phone          text not null,
  consent_work      boolean not null,
  consent_true      boolean not null,
  consent_pics      boolean not null,
  consent_marketing boolean not null default false,
  pics_version      text,
  ui_lang           text,
  ip                text
);
create index if not exists workers_status_idx on public.workers (status);
create index if not exists workers_created_idx on public.workers (created_at);
create index if not exists workers_ip_idx on public.workers (ip, created_at);

-- Row Level Security on, and no policies: the public API can neither read nor write this table directly.
alter table public.workers enable row level security;
revoke all on public.workers from public, anon, authenticated;

-- ---------- helpers (not reachable from the website) ----------
create or replace function private.fail(code text) returns jsonb
language sql immutable set search_path = '' as $$ select jsonb_build_object('ok', false, 'error', code) $$;

-- Returns the HKID in plain form (A1234563) when the format and check digit are right, otherwise null.
create or replace function private.hkid_normalise(raw text) returns text
language plpgsql immutable set search_path = '' as $$
declare v text; m text[]; letters int[]; sum int := 0; i int; chk int;
begin
  v := upper(regexp_replace(coalesce(raw, ''), '[\s()\-]', '', 'g'));
  m := regexp_match(v, '^([A-Z]{1,2})([0-9]{6})([0-9A])$');
  if m is null then return null; end if;
  if length(m[1]) = 1 then letters := array[36, ascii(m[1]) - 55];
  else letters := array[ascii(substr(m[1], 1, 1)) - 55, ascii(substr(m[1], 2, 1)) - 55]; end if;
  sum := letters[1] * 9 + letters[2] * 8;
  for i in 1..6 loop sum := sum + (substr(m[2], i, 1))::int * (8 - i); end loop;
  chk := case when m[3] = 'A' then 10 else m[3]::int end;
  if (sum + chk) % 11 <> 0 then return null; end if;
  return v;
end $$;

create or replace function private.jarr(j jsonb) returns text[]
language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(j) = 'array'
              then coalesce((select array_agg(distinct x order by x) from jsonb_array_elements_text(j) x), '{}')
              else '{}' end
$$;

-- ---------- the public door: add one registration ----------
create or replace function public.register_worker(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  districts constant text[] := array['Central and Western','Wan Chai','Eastern','Southern','Yau Tsim Mong','Sham Shui Po','Kowloon City','Wong Tai Sin','Kwun Tong','Kwai Tsing','Tsuen Wan','Tuen Mun','Yuen Long','North','Tai Po','Sha Tin','Sai Kung','Islands'];
  v_hkid text; v_dob date; v_age int; v_ip text; v_ref text; v_key text; v_pepper text; v_con text;
  v_skills text[]; v_langs text[]; v_days text[]; v_slots text[]; v_areas text[]; v_rate int; v_bio text;
  v_anywhere boolean; v_tries int := 0;
begin
  if jsonb_typeof(p) is distinct from 'object' then return private.fail('invalid'); end if;

  -- bots: a hidden field that people never fill, and forms sent faster than a person can type
  if coalesce(p->>'website', '') <> '' then return private.fail('invalid'); end if;
  begin
    if coalesce((p->>'elapsed_ms')::numeric, 0) < 5000 then return private.fail('invalid'); end if;
  exception when others then return private.fail('invalid'); end;

  -- rate limit by caller address (when the API passes it): 10 registrations per hour
  begin v_ip := split_part(coalesce((current_setting('request.headers', true))::jsonb ->> 'x-forwarded-for', ''), ',', 1);
  exception when others then v_ip := ''; end;
  v_ip := nullif(trim(v_ip), '');
  if v_ip is not null and (select count(*) from public.workers where ip = v_ip and created_at > now() - interval '1 hour') >= 10 then
    return private.fail('rate');
  end if;

  -- every field, again, on the server
  if coalesce(p->>'name_en', '') !~ '^[A-Za-z][A-Za-z .,''\-]{1,59}$' then return private.fail('invalid'); end if;
  if length(coalesce(p->>'name_zh', '')) > 30 then return private.fail('invalid'); end if;
  v_hkid := private.hkid_normalise(p->>'hkid');
  if v_hkid is null then return private.fail('invalid'); end if;
  begin v_dob := (p->>'dob')::date; exception when others then return private.fail('invalid'); end;
  v_age := extract(year from age(current_date, v_dob));
  if v_age < 18 or v_age > 90 then return private.fail('invalid'); end if;
  if coalesce(p->>'phone', '') !~ '^\+852[5679][0-9]{7}$' then return private.fail('invalid'); end if;
  if coalesce(p->>'em_phone', '') !~ '^\+852[5679][0-9]{7}$' or p->>'em_phone' = p->>'phone' then return private.fail('invalid'); end if;
  if length(coalesce(p->>'email', '')) > 120 or coalesce(p->>'email', '') !~ '^[^\s@]+@[^\s@]+\.[^\s@]{2,}$' then return private.fail('invalid'); end if;
  if not (coalesce(p->>'district', '') = any(districts)) then return private.fail('invalid'); end if;
  v_skills := private.jarr(p->'skills');
  if cardinality(v_skills) = 0 or not (v_skills <@ array['events','photo','cleaning','moving','delivery','hospitality','retail','home','elder','tutor','other']) then return private.fail('invalid'); end if;
  if not (coalesce(p->>'experience', '') = any(array['none','lt1','1to3','gt3'])) then return private.fail('invalid'); end if;
  v_langs := private.jarr(p->'languages');
  if cardinality(v_langs) = 0 or not (v_langs <@ array['yue','en','cmn','other']) then return private.fail('invalid'); end if;
  v_days := private.jarr(p->'days');
  if cardinality(v_days) = 0 or not (v_days <@ array['mon','tue','wed','thu','fri','sat','sun']) then return private.fail('invalid'); end if;
  v_slots := private.jarr(p->'slots');
  if cardinality(v_slots) = 0 or not (v_slots <@ array['am','pm','eve','night']) then return private.fail('invalid'); end if;
  if not (coalesce(p->>'hours_per_week', '') = any(array['lt10','10to20','20to30','gt30'])) then return private.fail('invalid'); end if;
  if not (coalesce(p->>'available_from', '') = any(array['now','2w','1m','later'])) then return private.fail('invalid'); end if;
  v_anywhere := coalesce((p->>'anywhere')::boolean, false);
  v_areas := private.jarr(p->'areas');
  if not (v_areas <@ districts) or (not v_anywhere and cardinality(v_areas) = 0) then return private.fail('invalid'); end if;
  if v_anywhere then v_areas := '{}'; end if;
  if p->'rate' is not null and jsonb_typeof(p->'rate') <> 'null' then
    begin v_rate := (p->>'rate')::int; exception when others then return private.fail('invalid'); end;
    if v_rate < 1 or v_rate > 2000 then return private.fail('invalid'); end if;
  end if;
  v_bio := nullif(trim(coalesce(p->>'bio', '')), '');
  if length(coalesce(v_bio, '')) > 300 then return private.fail('invalid'); end if;
  if length(trim(coalesce(p->>'em_name', ''))) not between 2 and 60 then return private.fail('invalid'); end if;
  if coalesce((p->>'c_work')::boolean, false) is not true or coalesce((p->>'c_true')::boolean, false) is not true
     or coalesce((p->>'c_pics')::boolean, false) is not true then return private.fail('invalid'); end if;

  select decrypted_secret into v_key    from vault.decrypted_secrets where name = 'hkid_key';
  select decrypted_secret into v_pepper from vault.decrypted_secrets where name = 'hkid_pepper';
  if v_key is null or v_pepper is null then return private.fail('server'); end if;

  loop
    v_tries := v_tries + 1;
    v_ref := 'RB-' || upper(encode(extensions.gen_random_bytes(3), 'hex'));
    begin
      insert into public.workers (ref, name_en, name_zh, hkid_hash, hkid_enc, hkid_masked, dob, phone, whatsapp, email, district,
        skills, experience, languages, bio, days, slots, hours_per_week, available_from, anywhere, areas, rate,
        em_name, em_phone, consent_work, consent_true, consent_pics, consent_marketing, pics_version, ui_lang, ip)
      values (v_ref, trim(p->>'name_en'), nullif(trim(coalesce(p->>'name_zh', '')), ''),
        encode(extensions.hmac(v_hkid, v_pepper, 'sha256'), 'hex'),
        extensions.pgp_sym_encrypt(v_hkid, v_key), substr(v_hkid, 1, 4) || '***(*)',
        v_dob, p->>'phone', coalesce((p->>'whatsapp')::boolean, false), lower(p->>'email'), p->>'district',
        v_skills, p->>'experience', v_langs, v_bio, v_days, v_slots, p->>'hours_per_week', p->>'available_from',
        v_anywhere, v_areas, v_rate, trim(p->>'em_name'), p->>'em_phone', true, true, true,
        coalesce((p->>'c_mkt')::boolean, false), left(p->>'pics_version', 40),
        case when p->>'ui_lang' in ('en','zh','cn') then p->>'ui_lang' end, v_ip);
      exit;
    exception when unique_violation then
      get stacked diagnostics v_con = constraint_name;
      if v_con = 'workers_ref_key' and v_tries < 5 then continue; end if;
      return private.fail('duplicate');     -- the same HKID or the same phone is already registered
    end;
  end loop;

  return jsonb_build_object('ok', true, 'ref', v_ref,
    'count', (select count(*)::int from public.workers where status <> 'rejected'));
end $$;

-- ---------- the public counter ----------
create or replace function public.worker_count() returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.workers where status <> 'rejected'
$$;

revoke all on function public.register_worker(jsonb) from public;
revoke all on function public.worker_count() from public;
grant execute on function public.register_worker(jsonb) to anon, authenticated;
grant execute on function public.worker_count() to anon, authenticated;

-- ---------- for you: the full list, with the HKID decrypted. Run in the SQL editor (never exposed to the website). ----------
create or replace view private.admin_workers as
select w.ref, w.created_at, w.status, w.name_en, w.name_zh,
       extensions.pgp_sym_decrypt(w.hkid_enc, (select decrypted_secret from vault.decrypted_secrets where name = 'hkid_key')) as hkid,
       w.dob, w.phone, w.whatsapp, w.email, w.district, w.skills, w.experience, w.languages, w.bio, w.days, w.slots,
       w.hours_per_week, w.available_from, w.anywhere, w.areas, w.rate, w.em_name, w.em_phone,
       w.consent_marketing, w.pics_version, w.ui_lang
from public.workers w;
-- Usage:  select * from private.admin_workers order by created_at;
-- Status: update public.workers set status = 'verified' where ref = 'RB-1A2B3C';
