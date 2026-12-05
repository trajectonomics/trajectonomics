# ADR 0001: `intake` holds masked slip donations and feedback, for 180 days at most

## Status

Accepted, 2026-12-03, for issue #1195. The owner's decisions in that issue are the input; this ADR
records how the Worker carries them out. Raw (unmasked) donations are #1196 and get their own ADR.

## Context

OpenJot reads bank slips on the phone. When its bank guess is wrong, the person moves the slip to
another wallet, and since #1170 Home asks whether they would share those slips (consent only: nothing
is sent yet). The in-app feedback button opens a `mailto:` link. `traj` and the desktop app have no
feedback path at all.

The owner decided (2026-12-03):

- a separate Worker `intake` with its own D1 and R2, part of the platform. `traj-auth` holds people
  and `traj-data` never holds a name, so neither may hold donations; image uploads stay off the
  sign-in origin;
- donations are masked on the phone by default, and the person sees exactly what is sent before
  every send; a blurred image is a second, per-slip opt-in; donations go only to us and are never
  public;
- donations are read by the owner or Claude only (no DeepSeek route is verified to keep no data);
- retention is 180 days at most;
- each send leaves a receipt on the phone, so the person can list and delete it without an account;
  signing in attaches receipts to the account so they show on the web; the backup carries them;
- the feedback form posts to `intake` with an optional reply email, replacing the `mailto:` link;
  `traj feedback` and the desktop app use the same intake; the owner gets an email notice and a
  private list.

## Decisions

### 1. One Worker on its own origin, with no account code

- Worker `intake`, D1 `traj-intake`, R2 bucket `traj-intake`, all in Cloudflare's default location.
- Public host: `intake.trajectonomics.com`, a Custom Domain, with `workers_dev: false`. Root rule 11
  puts static sites under `trajectonomics.com`; `intake` is an API that takes uploads, so like `auth`
  it gets an origin of its own: nothing it stores can ever be served from the site's origin, and no
  cookie of any site reaches it.
- `intake` never verifies a sign-in token and never sees an email address of an account. Everything
  that needs an account goes through the `auth` Worker, which calls `intake` over a service binding
  (decision 5). The one auth fact `intake` stores is the account's user id (`owner_sub`), the same
  kind of id `traj-data` keeps on `contributor`.
- No CORS. Every client sends from native code: OpenJot from Rust (`reqwest`), `traj` from Bun, the
  desktop app through `traj`. Every public `POST` must carry `X-Intake-Client` matching
  `^(openjot|traj|desktop)/[0-9A-Za-z.+-]{1,32}$` and the exact `Content-Type` of its route, both
  checked before the body is read, and a request with an `Origin` header is refused
  (`403 origin_refused`): a native client never sends one. Together they keep web pages from making
  visitors' browsers post to `intake`. None of this is authentication; the rate limits and caps
  (decision 8) are the control against abuse.

### 2. Routes

Every response is JSON with `cache-control: no-store`. An error is `{ "error": "<code>" }`.

Public, on `intake.trajectonomics.com`:

| Method and path | Body | Success |
| --- | --- | --- |
| `GET /health` | none | `200 {"ok":true}` |
| `POST /v1/feedback` | `application/json`, at most 8 KiB | `201` receipt |
| `POST /v1/donations` | `multipart/form-data`, at most 640 KiB: part `meta` (JSON text), optional part `image` | `201` receipt plus `"image": true\|false` |
| `POST /v1/receipts/status` | `application/json`, `{"receipts":[{"id","secret"}]}`, 1 to 100 | `200 {"receipts":[{"id","state":"held","kind","createdOn","expiresOn","attached"} or {"id","state":"gone"}]}` |
| `POST /v1/receipts/delete` | same as status | `200 {"deleted":[ids],"gone":[ids]}` |

A receipt is `{"id","secret","kind","expiresOn"}`. Feedback fields: `app` (`openjot`, `traj` or
`desktop`), `appVersion`, `platform` (for example `Android 14`, optional), `lang` (`en` or `th`),
`message` (1 to 4000 characters after trimming), `replyEmail` (optional). Donation `meta` fields:
`app` (`openjot` only), `appVersion`, `platform`, `lang`, `maskVersion` (integer), `qrBankCode` (three
digits or null), `albumName` (or null), `guessedBank`, `chosenBank` (OpenJot bank ids), `maskedText`.
Unknown fields are rejected (`unknown_field`): the schema is closed.

`status` and `delete` are `POST` so a secret never sits in a URL or an access log. A receipt that does
not exist and a receipt whose secret is wrong both answer `gone`, so the two cannot be told apart.
Deleting is idempotent, and a secret still deletes a row after it was attached to an account.

Internal, on the host `intake.internal` only (no DNS; reachable only through a service binding,
the pattern `data` uses for `data.internal`). Every other host answers `/internal/*` with
`not_found`, never a redirect:

| Path (all `POST`, JSON) | Body | Success |
| --- | --- | --- |
| `/internal/v1/attach` | `{"sub","receipts":[{"id","secret"}]}` | `{"attached":[ids],"gone":[ids],"conflict":[ids]}` |
| `/internal/v1/list` | `{"sub"}` | `{"submissions":[...]}`: the account's own rows, every stored field except the secret hash and the image bytes, plus `hasImage` |
| `/internal/v1/delete` | `{"sub","ids":[...]}` | `{"deleted":[ids]}` (only rows the sub owns) |
| `/internal/v1/forget` | `{"sub"}` | `{"deleted":n}`: every row the sub owns, for account deletion |

`attach` sets `owner_sub` on a row whose secret matches and whose `owner_sub` is null or already
that sub; a row owned by another sub is a `conflict` and is left alone (the first account wins).
`sub` must match `^[A-Za-z0-9_-]{1,64}$` and every id the receipt id format. Rows past `expires_on`
count as `gone` everywhere. The internal routes run no rate limit and need no `X-Intake-Client`.

D1 binds at most 100 parameters per statement, so every multi-row read or delete is one statement
per row inside one `DB.batch` (at most 100 statements), never a long `IN (...)`. Every delete (public
`delete`, internal `delete` and `forget`, the sweep) removes the R2 objects first and then the rows;
`forget` works in chunks of 100 until nothing is left.

### 3. D1 schema and R2 layout

One table, because both kinds share the receipt, the retention and the account link:

```sql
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
```

- Only the UTC date of a send is stored, never its time, so two sends from one phone cannot be
  linked by their timestamps. The inbox orders by `rowid`.

- The id is public; the secret is 32 random bytes (base64url, 43 characters) and only its SHA-256
  is stored. The secret has 256 bits of entropy, so a fast hash is enough, and comparing hashes in
  SQL leaks nothing a caller can use.
- R2 holds only the blurred donation images, under `donation/<id>.jpg` or `donation/<id>.webp`, with
  the content type and no custom metadata. The object is written before the row; if the row insert
  then fails, the Worker deletes the object. An R2 lifecycle rule expires `donation/` objects after
  180 days as the backstop for any object a failure left behind.

### 4. Ownership without an account: the receipt

Proof of ownership is the receipt secret. The phone keeps every receipt in its own database (kind,
id, secret, `expiresOn`, the record it came from, whether an image went with it). The person's list
of what they shared is that local list, with `status` telling which are still held; delete sends the
secret. One secret per send, so two sends from one phone cannot be linked on the server. The backup
file carries the receipts, so a restored phone can still delete what it sent. `traj` keeps its
receipts in a file under `TRAJ_HOME`.

### 5. Attaching to an account goes through `auth`

OpenJot's sign-in token is for the account audience only (`https://platform.trajectonomics.com/account`,
auth ADR 0002 and #1191: one audience per token), so `intake` cannot accept it without breaking that
rule. Instead, once the phone is signed in, it sends its receipts to an account API on the `auth`
Worker, which checks the token and calls `/internal/v1/attach` through an `INTAKE` service binding
with the token's `sub`. The account page (#1194) lists and deletes through `/internal/v1/list` and
`/internal/v1/delete`, and account deletion calls `/internal/v1/forget`. The `auth` side is a
separate pull request after `intake` is deployed: a service binding to a Worker that does not exist
fails the `auth` deploy.

### 6. Retention: 179 days stored, an hourly sweep, an R2 backstop

- `expires_on` is `created_on` plus 179 days. Every read treats a row whose `expires_on` is today
  (UTC) or earlier as gone, so a row is readable for at most 179 days.
- An hourly cron deletes expired rows, oldest first, in batches of 100 and at most 5 batches a tick,
  so a backlog after an outage drains: first their R2 objects (one `IMAGES.delete(keys)`), then the
  rows (one `DB.batch`). A failed R2 delete leaves the rows for the next tick, so no row disappears
  while its image stays.
- The day between 179 and 180 is slack for missed ticks, so nothing is kept past the 180 days the
  owner promised. The row expiry is the primary control; the R2 lifecycle rule (180 days on
  `donation/`, which may act up to a day late) only catches objects whose row is already gone.

### 7. Masking happens on the phone; the Worker refuses unmasked digits

The phone builds the exact payload, shows it, and sends those bytes. Both the phone's masker and the
Worker's guard read the text the same way (mask version 1), for the OCR text and the album name:

- **Tokens** are the pieces of the text between whitespace. A line break is whitespace too, so a
  reference that OCR wrapped onto two lines is still read as one run.
- **Exempt tokens** are kept as they are: amounts, times and dates. A token is exempt when, after
  stripping a leading or trailing currency mark (`฿`, `THB`, `บาท`) and punctuation (`( ) [ ] " ' , . ; :`),
  what is left is not digits alone and matches one of these anchored patterns: amount
  `^\d{1,3}(,\d{3}){1,2}(\.\d{2})?$` or `^\d{1,7}\.\d{2}$`, never starting with a zero followed by a
  digit (a Thai phone number does: `081,234,567` is not an amount); time `^\d{1,2}:\d{2}(:\d{2})?$`;
  date `^\d{1,2}/\d{1,2}/\d{2,4}$` or `^\d{4}-\d{2}-\d{2}$`. Digits alone are never exempt: a bare
  `234` counted as an amount would split `081 234 5678` into pieces that each look safe. A letter
  anywhere else (`SOMCHAI14:22`) makes the token not exempt.
- **Numeric tokens** are the other tokens that hold a decimal digit (`\p{Nd}`: ASCII, Thai, full-width).
- **Separator tokens** hold no digit and no letter and are not a masked word (`-`, `/`, `.`, `|`,
  `—`, an invisible character such as U+200B). A separator adds no digits and does not end a run,
  so `081 - 234 - 5678` is one run of ten digits.
- **A run** is a maximal sequence of numeric tokens with only whitespace (line breaks included) and
  separator tokens between them. An exempt token, a word or a masked word (`•••`) ends a run.

Rules:

1. **Exempt tokens** are kept.
2. **Numbers:** every letter in a numeric token becomes `•`, so a name glued to digits
   (`Somchai1234`, `นายสมชาย1`) never leaves. A run that holds five digits or more also keeps only
   its last four digits; its other digits become `•`. Punctuation and whitespace stay.
   `123-4-56789-0` becomes `•••-•-••789-0`, `081 234 5678` becomes `••• ••• 5678`, a reference
   `016336142312ABC12345` becomes `••••••••••••••••2345`, `1234` and a line break and `5678` become
   `••••` and `5678`, and the banks' own `xxx-x-x1234-x` becomes `•••-•-•1234-•`. `3 ธ.ค. 2569` stays.
3. **Words:** every other token is kept only when it is in the masker's vocabulary (slip labels,
   bank and app names, months, honorifics, currency words, common album names), compared without
   case and without surrounding punctuation. The vocabulary holds no word that is also a common
   given name, nickname or surname: `top`, `may` and `ไทย` are not in it, and neither is a bank's
   short name that is also a name (`ออมสิน`, `กรุงศรี`), whose full name (`ธนาคารออมสิน`) is. A
   month name is kept only next to a numeric or exempt token. A Thai token with no spaces is split
   greedily into vocabulary words; a Latin token is either a whole vocabulary word or masked. Every
   other word becomes `•••`, whatever its length, and the three tokens after an honorific (`นาย`,
   `น.ส.`, `นส`, `ดร.`, `MR.`, `Dr` …) always do, unless a line break, a number or an amount comes
   first. Every name is therefore masked, including the person's own. `•••` ends a run, as the word
   it replaced did, so masking a word never joins two runs. This is why a token made only of `•` is
   not a separator.
4. **What else is sent:** the QR's three-digit bank code (never the rest of the QR), the album name
   after rules 1 to 3, the bank OpenJot guessed and the bank the person chose, and the mask version.
   A carriage return becomes a line break and any other control character except a tab becomes a
   space before masking, so the text always passes the Worker's control-character rule.
5. **The image** is a second opt-in per slip, off by default: scaled to at most 720 px on its long
   edge, blurred until no text is readable, encoded as JPEG or WebP, at most 512 KiB. The preview
   shows those exact bytes.

The Worker re-checks rule 2 as a guard: a numeric token in `maskedText` or `albumName` that still
holds a letter, or a run that still holds five digits or more, is refused with
`422 unmasked_digits`. The masker leaves neither, so the guard accepts exactly what the masker
produces. One table of cases, `apps/intake/test/fixtures/digit-guard-cases.json`, is the shared
contract; the phone's tests repeat it.

An old or broken client can therefore never store a full account number, phone number or reference.
Names cannot be checked on the server; the vocabulary rule on the phone is the control, and its
tests use synthetic slips only.

The guard catches a masker's mistakes, not a client built to get past it: such a client could spell
the digits out. Four limits are accepted:

- The exempt patterns check shape, not range, so an identifier shaped like a date or time
  (`1234-56-78`, `12:34 56:78`) is kept.
- A literal `•` standing alone between digits in the OCR text ends a run, as a masked word does.
- A month-first date (`May 3 2569`) loses its day: `3` and `2569` are one run of five digits, so
  the masker sends `May • 2569`. A day-first date (`3 ธ.ค. 2569`) keeps it, because the month word
  ends the run.
- A time with a Thai suffix glued on (`14:22น.`) is a numeric token with a letter: the masker turns it
  into `14:22•.`, and a client that sends it unmasked is refused.

### 8. Abuse and size limits

- Size: `Content-Length` is required (`411 length_required`) and checked before the body is read, and
  the body read is capped again. Feedback 8 KiB; donation body 640 KiB, `meta` 16 KiB, `maskedText`
  at most 8000 characters and 200 lines, `albumName` 100, `image` 512 KiB with JPEG (`FF D8 FF`) or
  WebP (`RIFF....WEBP`) magic bytes; `413 too_large` and `415 unsupported_media_type` otherwise.
- Formats: `appVersion` `^[0-9A-Za-z.+-]{1,32}$`; `platform` printable ASCII, at most 40; bank ids
  `^[a-z0-9_]{1,32}$`; `qrBankCode` `^[0-9]{3}$`; `replyEmail` at most 254 characters of ASCII matching
  `^[^\s<>(),;:"\\\[\]@]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$`; `message` and `maskedText` refuse control
  characters other than newline and tab. A receipt id is `^[A-Za-z0-9_-]{22}$` and a secret
  `^[A-Za-z0-9_-]{43}$`.
- Rate: Workers Rate Limiting bindings keyed by the client IP, which is never stored: `SUBMIT_LIMIT`
  5 per 60 s for feedback and donations, `RECEIPT_LIMIT` 30 per 60 s for status and delete. Over the
  limit is `429 rate_limited`.
- Daily caps, soft (read, then written, so requests in flight together can pass one cap by a few),
  counted in D1 per UTC day: 300 feedback, 500 donations, 200 donations with an image. Over a cap is
  `503 daily_cap` with `retry-after: 3600`. This is an accepted trade-off: the caps are shared, so a
  flood can block new sends until the next UTC day, but it can never grow storage past about 100 MB
  of images a day. Per-IP limits can also slow honest people behind one carrier NAT.

### 9. The owner's email notice and private list

- Each new feedback sends one email to the owner through a `send_email` binding `NOTIFY`, with the
  structured `send({ from, to, subject, text, replyTo })` form, never hand-built MIME: from
  `intake@trajectonomics.com` to the secret `NOTIFY_TO` (a verified Email Routing destination; the
  address is never in this repository). The subject is built only from validated values (the app,
  its version, the language); the message goes only into the text body; `replyTo` is the validated
  reply email when there is one.
- The send runs once after the row is stored (`waitUntil`), so a failed email never loses a feedback;
  success sets `notified = 1`. There is no retry: the inbox shows every feedback, and marks the ones
  whose notice never went out. At most 50 notices a UTC day; past that the inbox is the only list. A
  missing binding or secret skips the send.
- The feedback form tells the person that their message is emailed to the owner.
- Donations never go into an email.
- The private list is `bun run inbox` in `apps/intake`: it reads `traj-intake` with the owner's own
  wrangler login (`wrangler d1 execute --remote`), prints unread feedback and donations, and with
  `--mark-read` marks what it printed as read. An image is read with
  `wrangler r2 object get traj-intake/donation/<id>.jpg --remote --file <scratch path>` into a
  directory made with `mktemp -d -p ~/.cache`, and removed after. There is no admin route on the
  Worker at all.
- Donations and feedback are read by the owner or by Claude only. No other model reads them until
  the owner verifies a route that keeps no data and trains on nothing.

### 10. The clients

- OpenJot's misfiled-slip card (#1170) stays the consent step. After "Share", the person sees a
  Preview of each slip before it is sent: the masked text, the album name, the QR bank code, the bank
  OpenJot guessed and the bank they chose, and, only if they turn it on for that slip, the blurred
  image's exact bytes. Each send stores its receipt; a "Shared with Trajectonomics" list shows them,
  with their state and a delete. The backup file carries the receipts, and its help text says that a
  backup can delete what was shared.
- OpenJot's feedback form replaces the `mailto:` link; `traj feedback` posts the same body and keeps
  its receipts under `TRAJ_HOME`; the desktop app sends through `traj`.
- A client change that a person can see stays off (a build flag) until `intake` is live.

### 11. Deploying

The Worker merged inert: `.github/workflows/deploy.yml` did not list `intake` until the owner
approved the Worker, the D1 database and the R2 bucket on 2026-12-05, and `wrangler.jsonc` carried
the all-zero D1 id, which matches no real database. A blank id would not be safe: recent wrangler
provisions a missing D1 database or R2 bucket on `deploy`, which would skip that approval. Turning
it on was one pull request (#1206): the real D1 id, and the `intake` entries in the deploy
workflow's plan, migration and deploy steps.

## Consequences

- A person can share, list and delete without an account. Two of their sends cannot be linked by id,
  secret or time until they choose to sign in and attach them; the app version, the platform and the
  album name are still shared by sends from one phone.
- The account link needs a small `auth` change after `intake` is live (decision 5).
- The vocabulary rule masks more than it must (a merchant name is masked too). The owner chose privacy
  over parser signal; a later mask version can widen the vocabulary, and `mask_version` records which
  rules each row went through.
- Raw slips (#1196) need their own encryption and a shorter retention, and do not reuse this masking.
