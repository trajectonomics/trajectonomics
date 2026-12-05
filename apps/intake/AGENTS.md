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
9. **Deploys.** The deploy workflow deploys `intake` from `main` (owner approved 2026-12-05, #1195).
   An agent never runs `wrangler deploy` without `--dry-run`, and runs no other remote wrangler
   command except the documented `bunx wrangler secret put NOTIFY_TO` and the clean-up in rule 12.
10. **Done** means `bun run check` passes here (Biome with zero warnings, `tsc`, the tests and
    `wrangler deploy --dry-run`), and the change is proved against `wrangler dev` with a local D1 and
    R2 (root rule 14), never against the owner's Cloudflare account.
11. The owner's wrangler login sees two Cloudflare accounts, so any remote wrangler command here
    (the inbox script, after the first deploy) sets `CLOUDFLARE_ACCOUNT_ID` to the Trajectonomics
    account. Look its id up with `wrangler whoami`; never hard-code it.
12. **A live check** against `intake.trajectonomics.com` (after a deploy, or for a client PR) sends
    synthetic text only. It keeps every receipt until `/v1/receipts/delete` (or `traj feedback
    delete`) answers `deleted`, and only then removes the scratch directory that holds it. Every
    request in the check is one you mean to send. Read the client's real output shape before you
    script it: `traj feedback list --json` gives `{receipts: [...]}`. On 2026-12-05 two test rows
    lost their receipts this way: one from a stray `post` call and one from a wrong `jq` path
    followed by `rm -rf`. An agent removes such a row of its own, and only that row, with
    `wrangler d1 execute traj-intake --remote --command "DELETE FROM submission WHERE id='<id>'"`
    (`CLOUDFLARE_ACCOUNT_ID` set, rule 11). When the id is lost, the `WHERE` names the row's exact
    synthetic `message`, `app`, `app_version` and `created_on` instead. It counts the rows the `WHERE`
    matches first (exactly one), and confirms afterwards that the row is gone.

## Cloudflare resources

The owner approved these on 2026-12-05 and they exist in the Trajectonomics account (#1195):

- D1 database `traj-intake`, id `0378f1eb-a746-412e-883e-89ba0d6b028d`, in `wrangler.jsonc`.
- R2 bucket `traj-intake` with the lifecycle rule `donation-expiry`: prefix `donation/`, expire
  after 180 days.
- The Custom Domain `intake.trajectonomics.com`, which the first deploy attaches through the
  `routes` entry in `wrangler.jsonc`.
- `NOTIFY_TO` = `feedback@trajectonomics.com`, a Worker secret set once with
  `bunx wrangler secret put NOTIFY_TO`. It is an Email Routing destination on the account, and the
  zone's catch-all rule delivers its mail to the `agentic-inbox` Worker. If the Worker is ever
  deleted, `bunx wrangler secret put NOTIFY_TO` must be run again.
