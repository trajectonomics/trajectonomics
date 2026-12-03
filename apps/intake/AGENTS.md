# AGENTS.md

Read the root [AGENTS.md](../../AGENTS.md) first. This file holds only what is specific to
`apps/intake`, the `intake` Worker at intake.trajectonomics.com, with the D1 database `traj-intake`
and the R2 bucket `traj-intake`. It takes masked slip donations from OpenJot and feedback from
OpenJot, `traj` and the desktop app ([ADR 0001](docs/adr/0001-intake-holds-masked-donations-and-feedback.md)).

## Rules

1. **Who reads what is stored.** A donation (its masked text, its album name, its image) and a
   feedback (its message, its reply email) are read by the owner or by Claude, and by nothing else.
   Never paste one into a brief for another model (DeepSeek, Gemini, Grok or any other), an issue, a
   pull request, a commit, a test fixture or a doc. Every fixture is synthetic and hand-written.
2. **Nothing account-shaped.** `intake` never verifies a sign-in token and never stores an email of
   an account. It stores the auth user id (`owner_sub`) and nothing else about an account. Anything
   that needs an account reaches `intake` from the `auth` Worker on the host `intake.internal`
   (ADR 0001, decision 5).
3. **`/internal/*` answers only on `intake.internal`**, which has no DNS and is reachable only
   through a service binding. Every other host answers it `not_found`, never a redirect, because a
   redirect would turn the caller's POST into a GET.
4. **The schema is closed.** A request with a field the schema does not name is refused. A new field
   is a schema change, a migration and an ADR note, never a pass-through.
5. **The Worker refuses unmasked digits** (ADR 0001, decision 7). Never loosen the guard in
   `src/core/` to accept a client's text; fix the client's masker.
6. **Retention.** `expires_on` is `created_on` plus 179 days, both UTC dates and never a time. Every
   read treats an expired row as gone, and the hourly sweep deletes R2 objects before their rows.
   Never add a path that keeps a row or an object longer, or a column that stores a time of day.
7. **`src/core/` is pure:** routing, validation, the digit guard, receipt formats, retention dates,
   the email text and the limits take their inputs as arguments. D1 stays in `src/db/`, R2 and the
   email binding in `src/store/` and `src/notify/`, HTTP in `src/http/`.
8. **Migrations.** The schema changes only through numbered files in `migrations/`. `0001_init.sql`
   is history once deployed and is never rewritten.
9. **Not deployed yet.** `wrangler.jsonc` carries a placeholder D1 id and the deploy workflow does
   not list `intake`. Do not add `intake` to `.github/workflows/deploy.yml`, create the D1 database
   or the R2 bucket, or run a remote wrangler command until the owner has approved the Worker, D1 and
   R2 on issue #1195. Never run `wrangler deploy` without `--dry-run`: with no real D1 id, wrangler's
   automatic provisioning could create resources nobody approved.
10. **Done** means `bun run check` passes here (Biome with zero warnings, `tsc`, the tests and
    `wrangler deploy --dry-run`), and the change is proved against `wrangler dev` with a local D1 and
    R2 (root rule 14), never against the owner's Cloudflare account.
11. The owner's wrangler login sees two Cloudflare accounts, so any remote wrangler command here
    (the inbox script, after the first deploy) sets `CLOUDFLARE_ACCOUNT_ID` to the Trajectonomics
    account. Look its id up with `wrangler whoami`; never hard-code it.

## Before the first deploy (owner-approved)

1. `bunx wrangler d1 create traj-intake` and `bunx wrangler r2 bucket create traj-intake` (default
   location), then
   `bunx wrangler r2 bucket lifecycle add traj-intake donation-expiry donation/ --expire-days 180`.
2. Put the new D1 id in `wrangler.jsonc`, and add `intake` to the deploy workflow: the plan's app
   list and `workflow_dispatch` options, a migration step
   (`bunx wrangler d1 migrations apply traj-intake --remote`), and the deploy step. One pull request.
3. Email notice: verify the owner's address as an Email Routing destination on
   `trajectonomics.com`, then `bunx wrangler secret put NOTIFY_TO`.
