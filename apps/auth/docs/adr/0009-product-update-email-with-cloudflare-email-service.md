# ADR 0009: Product-update email with Cloudflare Email Service

## Status

Accepted, 2026-12-05, after the owner confirmed the Cloudflare account is on Workers Paid. It
builds on ADR 0003 (the append-only `marketingConsent` history and account deletion) and ADR 0004
(the shared Language rule on the auth pages).

## Context

`traj-auth` already stores every person's email address, their append-only `marketingConsent`
answers (with `wordingVersion`, `source`, `language`, `givenAt` and `withdrawnAt`), and cascades
those rows when an account is deleted. `traj-data` deliberately holds no emails or names.

We want to send occasional product updates ("about once a month", matching
`src/lib/consent-wording.ts`) to people who opted in, in the language they chose (`en` or `th`),
without introducing a second customer database or copying emails into a third-party ESP.

Because the Cloudflare account is on Workers Paid, Cloudflare Email Service includes 3,000
outbound emails per month (then $0.35 per 1,000), handles SPF/DKIM/DMARC, bounce processing and
suppression automatically, and exposes a native `send_email` binding directly to the existing `auth`
Worker.

## Decisions

### 1. Sender: `send_email` binding on `auth`, dedicated sending subdomain

The `auth` Worker declares a `send_email` binding named `EMAIL` in `wrangler.jsonc`. Product-update
mail is sent from a dedicated subdomain (`updates.trajectonomics.com`), so a complaint on product
updates never affects transactional or support deliverability on the root domain. The default
sender is `Trajectonomics <release@updates.trajectonomics.com>`, configurable with
`MARKETING_FROM_ADDRESS`, and a send may override it per topic (`from` in the request body, or
`--from` on the operator script), for example `Trajectonomics <news@updates.trajectonomics.com>`.

Every send sets `Reply-To: hello@trajectonomics.com` unless the request (`replyTo`) or
`MARKETING_REPLY_TO` overrides it, so a reply reaches a person rather than the no-reply sending
address.

`EMAIL` is optional in `Env`: local development and tests run without Cloudflare credentials, and
`POST /api/marketing/send` returns `503` when `EMAIL` or either marketing secret is missing.

### 2. Single source of truth: `traj-auth` D1, no contact sync

`traj-auth` remains the only store of emails and consent. `traj-data` stays email-free. Recipients
are derived from D1 at send time:

- For each `user` with a non-empty `email`, inspect their newest `marketingConsent` row (ordered by
  `givenAt DESC, id DESC`).
- Include the user only when that newest row has `optedIn = 1` and `withdrawnAt IS NULL`.
- Deduplicate by user id and lowercased email, and cap each send invocation at 100 recipients
  (`MAX_RECIPIENTS_PER_SEND = 100`) to stay inside Cloudflare's new-account daily sending ramp.
  When more than 100 people are eligible, `dryRun` reports both `recipientCount` and
  `eligibleCount`, and a live send refuses (`400 too_many_recipients`) before claiming `updateId`
  rather than silently dropping anyone.
- Deleted users disappear through the existing foreign-key cascade on `marketingConsent`, so
  `pendingDeletion` needs no change.

### 3. Signed capability-token one-click unsubscribe

Every product-update email carries:

- `List-Unsubscribe: <${baseURL}/api/marketing/unsubscribe?t=<token>>`
- `List-Unsubscribe-Post: List-Unsubscribe=One-Click`
- A visible footer link to `${baseURL}/unsubscribe/?t=<token>` (or `/th/unsubscribe/?t=<token>`
  for Thai), plus a physical postal address (`MARKETING_POSTAL_ADDRESS` or request body
  `postalAddress`).

Links are built from `env.BETTER_AUTH_URL` rather than a hard-coded host, so the platform host move
(#1214) needed no change here.

The token is an HMAC-SHA256 signed capability token (`src/core/marketing-unsubscribe.ts`) carrying
`userId`, `language` and `issuedAt`, verified with constant-time comparison against
`MARKETING_UNSUBSCRIBE_SECRET`. No Better Auth session is required to unsubscribe.

- `POST /api/marketing/unsubscribe` accepts the token in the query string (`?t=`), JSON body
  (`{ "t": "..." }`) or form body (`t=...`). It verifies the token, checks whether the user is
  still opted in, and when opted in writes the withdrawal through the same atomic `DB.batch`
  transaction as the account toggle (stamping `withdrawnAt` on open opted-in rows and inserting a
  new `optedIn = 0` row with `source = "email-link"`). Repeated clicks are idempotent and write no
  second row.
- `GET /api/marketing/unsubscribe?t=<token>` never mutates state (preventing email link scanners
  from unsubscribing people on prefetch). It redirects (`302`, `Cache-Control: no-store`) to
  `/unsubscribe/?t=<token>` (or `/th/unsubscribe/?t=<token>` when the token's language is `th`).
- `/unsubscribe/` and `/th/unsubscribe/` are static Astro pages with a Svelte 5 island
  (`src/components/Unsubscribe.svelte`), painting from `--ds-*` roles with the shared header, one
  focal point and one primary button that posts to `/api/marketing/unsubscribe`.

`"email-link"` is added to `CONSENT_SOURCES` so `consentView`, `ConsentHistory.svelte` and the
account export document recognise it. The session-authenticated `POST /api/auth/marketing-consent`
endpoint still accepts only `"first-sign-in"` and `"account"` so a browser session cannot forge an
email-link withdrawal.

### 4. Admin send endpoint and idempotency (`marketingSend`)

`POST /api/marketing/send` is dispatched in `src/worker.ts` before Better Auth.

- **Auth:** `Authorization: Bearer <MARKETING_SEND_SECRET>`, checked with constant-time comparison.
  Missing or wrong credentials return `401` with `Cache-Control: no-store`.
- **Payload:** `updateId` (slug), both `en` and `th` templates (`subject`, `text`, `html`),
  optional `postalAddress`, `from`, `replyTo`, `dryRun`, and `testTo` (a single address for test
  sends that bypasses D1 recipients and `marketingSend`).
- **Idempotency:** A `marketingSend` table (generated via `bun run schema` into
  `migrations/0008_marketing_send.sql`) records each `updateId` as its primary key before any email
  is sent. A duplicate `updateId` returns `409 Conflict` without sending. If a send fails before
  any message is delivered (`sentCount === 0`), the row is deleted so a retry can proceed; if at
  least one message was delivered, the row stays so a retry cannot double-send.
- **Operator script:** `scripts/send-update.ts` reads a local JSON content file and
  `MARKETING_SEND_SECRET` from the environment, supporting `--test-to`, `--test-lang`, `--dry-run`,
  `--postal-address`, `--from` and `--reply-to`. `--test-lang` is refused without `--test-to`, an
  unknown top-level key in the payload is refused with `unknown_field`, and `--test-to` cannot be
  combined with `--dry-run`, so a typo can never turn a rehearsal into a live send.

### 5. Secrets and suppression

Two new Worker secrets are used: `MARKETING_SEND_SECRET` and `MARKETING_UNSUBSCRIBE_SECRET`. No
Cloudflare API token is added in v1: Cloudflare suppresses hard bounces and complaints
automatically, while D1 `marketingConsent` gates who we send to, avoiding permanent suppression
lockout when a user later re-opts in on `/account/`.

## Consequences

- Zero new vendors, zero per-contact fees, and zero email copies outside `traj-auth`.
- Polar remains billing/waitlist only; importing waitlist leads or adding a checkout opt-in is
  deferred to a later change.
- Open/click analytics, usage segmentation and dedicated IPs are out of scope for v1.
- Before the first live send, the owner onboards `updates.trajectonomics.com` in Cloudflare Email
  Service, sets `MARKETING_SEND_SECRET` and `MARKETING_UNSUBSCRIBE_SECRET` via `wrangler secret
  put`, and runs a `--test-to` send to a verified address.
