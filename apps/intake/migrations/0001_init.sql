create table submission (
  id text primary key,            -- 22 characters: 16 random bytes, base64url
  kind text not null check (kind in ('feedback', 'donation')),
  secret_hash text not null,      -- lowercase hex SHA-256 of the receipt secret
  owner_sub text,                 -- the auth user id once attached; null while anonymous
  app text not null check (app in ('openjot', 'traj', 'desktop')),
  app_version text not null,
  platform text,
  lang text not null check (lang in ('en', 'th')),
  created_on text not null,       -- UTC date only, YYYY-MM-DD (no time: see below)
  expires_on text not null,       -- created_on + 179 days (decision 6)
  read integer not null default 0,  -- set to 1 by the inbox script
  -- feedback
  message text,
  reply_email text,
  notified integer not null default 0,  -- 1 once the email notice went out
  -- donation
  mask_version integer,
  qr_bank_code text,
  album_name text,
  guessed_bank text,
  chosen_bank text,
  masked_text text,
  image_key text,                 -- the R2 key when the image opt-in was on
  check (
    (kind = 'feedback' and message is not null and masked_text is null and image_key is null)
    or (kind = 'donation' and message is null and reply_email is null and masked_text is not null
        and guessed_bank is not null and chosen_bank is not null and mask_version is not null)
  )
);
create index submission_expires on submission (expires_on);
create index submission_owner on submission (owner_sub) where owner_sub is not null;
