# Deploy runbook

The Site (`apps/site`, worker `site`), the Docs Portal (`apps/docs`, worker `docs`), the blog
(`apps/blog`, worker `blog`), the data Worker (`apps/data`, worker `data`), the auth Worker
(`apps/auth`, worker `auth`), the intake Worker (`apps/intake`, worker `intake`), the hosted sync
relay (`apps/relay`, worker `relay`), the OpenJot MCP server (`apps/mcp`, worker `mcp`) and
OpenJot's download and comparison Worker
(`apps/openjot/site`, worker `moojot-site`) deploy to Cloudflare Workers from this repository's CI:
`.github/workflows/deploy.yml`. Cloudflare's own Git integration (Workers Builds) is not used, so the
whole deploy is configured and reviewed here. There is no router: every static site is served under
`trajectonomics.com`, the Site on its apex Custom Domain (with OpenJot's page at `/openjot/`) and the
docs, blog and data Workers on zone routes for `/docs`, `/blog` and `/data`. The auth Worker is the
one product on an origin of its own, `platform.trajectonomics.com`, on purpose: an XSS on a site
sharing one host could otherwise make credentialed requests to the auth endpoints. It keeps
`auth.trajectonomics.com` attached as the legacy host, which still answers the API endpoints older
clients call and redirects its pages to the platform (auth ADR 0006). The OpenJot Worker
`moojot-site` serves the APK short links (`/openjot/download`, `/openjot/go/...`), the
release API, the tester sign-up endpoint (`/openjot/api/testers`), the analytics proxy and the
MeowJot comparison page under `trajectonomics.com/openjot/` by zone routes. The sign-up endpoint
stores the email, the page language and the time in D1 `openjot-testers`, and the workflow applies
its migrations before the Worker deploys. `openjot.trajectonomics.com` and
`moojot.trajectonomics.com` stay attached to redirect there, and to keep relaying `/ingest` for
installed apps.

## How deploys happen

- **Off until switched on.** Nothing runs while the repository variable `DEPLOYS_ENABLED` is not
  `true`.
- **Push to main.** Each app deploys when its folder changed, or a shared input did:
  `packages/brand`, `packages/site-header`, `tooling/config`, `bun.lock`, the root `package.json` or
  `turbo.json`. The relay and the MCP server also deploy when `packages/sync-core` changed, because
  they bundle it. The
  landing site is the exception: it has no build and no workspace imports, so only
  `apps/openjot/site` counts.
- **By hand.** From main, deploy one app or all of them:
  ```sh
  gh workflow run deploy.yml --ref main -f app=all    # or site, docs, blog, data, auth, openjot, mcp
  ```
- **Build.** `bunx turbo run build --filter=@trajectonomics/<app>`, which builds `packages/brand`
  first (every app imports its `dist/current/`), then `bunx wrangler deploy` in the app folder. For
  `apps/auth`, `wrangler deploy` bundles `src/worker.ts` again and uploads the built `dist-site` (the
  static pages) as its assets; its `dist` is only the build's dry run. The landing site has nothing to build: it
   deploys with `bunx wrangler deploy` in `apps/openjot/site`. The OpenJot Worker reads D1
   `openjot-testers`; the workflow applies `apps/openjot/site/migrations` before it deploys.
- **Roll back.** Revert the commit on main (a new deploy follows), or in the Cloudflare dashboard
  open the worker → **Deployments** and roll back to an earlier version.

## One-time setup

1. **API token (owner, Cloudflare dashboard).** **My Profile → API Tokens → Create Token →** the
   **Edit Cloudflare Workers** template. Under **Account Resources**, pick only the Trajectonomics
   account; under **Zone Resources**, only `trajectonomics.com`. The template cannot apply D1
   migrations, so add **D1: Edit** on the account to the token (the data, auth, OpenJot, intake and
   relay Workers apply theirs before they deploy). The template's Workers Scripts permission also
   covers Durable Objects (the relay), and its zone permissions cover the Custom Domains (intake,
   relay). Create it, and copy it once.
2. **Secrets and the switch.** Store the token and the account ID, then switch deploys on:
   ```sh
   gh secret set CLOUDFLARE_API_TOKEN -R trajectonomics/trajectonomics       # paste the token
   gh secret set CLOUDFLARE_ACCOUNT_ID -R trajectonomics/trajectonomics      # the account ID
   gh variable set DEPLOYS_ENABLED --body true -R trajectonomics/trajectonomics
   ```
   The account ID is on the dashboard's **Workers & Pages** overview, or comes from
   `curl -s -H "Authorization: Bearer $TOKEN" https://api.cloudflare.com/client/v4/accounts`.
3. **First deploy.** `gh workflow run deploy.yml --ref main -f app=all`, then open
   trajectonomics.com, trajectonomics.com/docs/, trajectonomics.com/blog/,
   trajectonomics.com/data/api/health, platform.trajectonomics.com/ and trajectonomics.com/openjot/.
   `/contribute/tax/` exists only in builds from this repository, so
   `trajectonomics.com/docs/contribute/tax/` answering 200 proves the new deploy is live. The docs
   Worker declares the zone route `trajectonomics.com/docs*` on deploy and keeps
   `docs.trajectonomics.com` attached only to redirect to the new path. That old hostname must not
   already be a CNAME, and the API token needs permission to manage custom domains on the
   `trajectonomics.com` zone. The zone route serves `/docs`; do not remove it.
4. **Disconnect the old Git integrations (optional).** In each worker's **Settings → Build**,
   disconnect the old `trajectonomics/site`, `trajectonomics/docs` and `trajectonomics/moojot`
   repositories, so no build from them can overwrite a CI deploy.

## The blog's first deploy

The first deploy of `apps/blog` creates the Worker `blog`, declares the zone route
`trajectonomics.com/blog*` and keeps `blog.trajectonomics.com` attached only to redirect to
`https://trajectonomics.com/blog/`, as the docs Worker does for its path. Nothing in Cloudflare needs
creating by hand, but the old hostname must not already be a CNAME, and the API token needs permission
to manage custom domains on the `trajectonomics.com` zone. Then open
`https://trajectonomics.com/blog/`.

## The data Worker's first deploy

The `data` Worker owns `trajectonomics.com/data*` and reads D1 `traj-data` (the database id is in
`apps/data/wrangler.jsonc`). Create that database in Cloudflare first, and add **D1: Edit** on the
account to the deploy token; the **Edit Cloudflare Workers** template alone cannot apply
migrations. The workflow applies `apps/data/migrations` with
`bunx wrangler d1 migrations apply traj-data --remote` before it deploys the Worker, which declares
its zone route. Its old host `data.trajectonomics.com` stays attached: it redirects its pages to
`/data`, and it still answers `/api/*` and `/ingest`. The first deploy needs no secret:
`/data/ingest` answers 401 to any request without a valid auth token, and
`403 not_a_contributor` to a signed-in collector until `ORG_AUTH_USER_ID` binds the org (below).

```sh
cd apps/data
bunx wrangler d1 migrations apply traj-data --local   # local development only
```

`GET https://trajectonomics.com/data/api/health` shows the last ingest. The old
`https://data.trajectonomics.com/api/health` still answers too, and the old
`https://data.trajectonomics.com/ingest` still accepts a batch beside
`https://trajectonomics.com/data/ingest`. The read API caches for an hour, so a fresh batch appears
within that window without a deploy.

The temporary `INGEST_BOOTSTRAP_KEY` is retired (#601): the deploy that drops the key path removes
its last reader, and the secret is then deleted once, from `apps/data`:

```sh
bunx wrangler secret delete INGEST_BOOTSTRAP_KEY --name data
```

Once the collector has signed in, set the org owner's auth user id as a Worker secret, from
`apps/data`:

```sh
cd apps/data
bunx wrangler secret put ORG_AUTH_USER_ID
```

The value is the account id that the collector's `login` and `whoami` print. The first verified ingest whose token `sub` equals it binds
the org contributor row (`trajectonomics`) and writes its batch in the same commit. After that the
binding alone decides, and the secret no longer matters. If the owner's auth account is deleted,
auth's notice unbinds the org row and tombstones that id; to re-bind, sign in with the new account
and set the secret to the new id.

## The auth Worker's first deploy

The `auth` Worker owns `platform.trajectonomics.com` as a Custom Domain (`routes` with
`custom_domain: true` in `apps/auth/wrangler.jsonc`) and keeps `auth.trajectonomics.com` attached as
the legacy host, which still answers the API endpoints older clients call. Attach
`platform.trajectonomics.com` to `auth` before the deploy that moves the issuer: the deploy runs
`auth` and `data` in parallel, and `data` reads its keys from the platform host, so ingest answers
503 until that host answers. It reads D1 `traj-auth`
(the database id is in that file). Create the database in Cloudflare before the first deploy, and keep **D1: Edit** on the
deploy token: the workflow applies `apps/auth/migrations` with
`bunx wrangler d1 migrations apply traj-auth --remote` before it deploys the Worker, so the schema is
ahead of the code that reads it. Reverting a commit does not undo a migration that was applied, so
every migration must still work with the Worker deployed before it.

The Worker needs five secrets. They live in Cloudflare only, never in this repository (its
`.dev.vars` is untracked and `.dev.vars.example` holds placeholders); the names are:

- `BETTER_AUTH_SECRET`: signs session cookies and encrypts the Ed25519 private key that Better Auth
  keeps in the `jwks` table. Replacing it signs everyone out, and token signing then fails with
  `Failed to decrypt private key` until the `jwks` rows are deleted, so a new key pair is made (every
  access token signed with the old key stops verifying at once).
- `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`: the Google OAuth app.
- `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET`: the GitHub OAuth app.

With two Cloudflare accounts on the machine, set `CLOUDFLARE_ACCOUNT_ID` to the Trajectonomics
account first (`apps/auth/AGENTS.md`), or wrangler stops and asks which one.

```sh
cd apps/auth
bunx wrangler secret put BETTER_AUTH_SECRET --name auth
bunx wrangler secret put GOOGLE_CLIENT_ID --name auth
bunx wrangler secret put GOOGLE_CLIENT_SECRET --name auth
bunx wrangler secret put GITHUB_CLIENT_ID --name auth
bunx wrangler secret put GITHUB_CLIENT_SECRET --name auth
```

All five are set in the Trajectonomics account already; this is what a new account or a replacement
secret repeats. The Google and GitHub apps' redirect URIs point at
`https://platform.trajectonomics.com/api/auth/callback/<provider>`. GitHub holds one callback URL per
app, so switch it to the platform at deploy time; Google accepts several, so add the platform URI
and remove the old one once no client uses it. Local runs need none of them:
`bun run test:e2e` starts `wrangler dev --local` with placeholder values and a scratch D1 database
under `~/.cache`.

After a deploy, open `https://platform.trajectonomics.com/`: `/api/auth/ok` answering is the Worker,
and every other path is a static page. `https://auth.trajectonomics.com/api/auth/ok` still answering
proves the legacy route, and `/` there redirects to the platform.

## The intake Worker

The `intake` Worker owns `intake.trajectonomics.com` as a Custom Domain (`routes` with
`custom_domain: true` in `apps/intake/wrangler.jsonc`) and reads D1 `traj-intake` and R2 bucket
`traj-intake`. The owner approved its resources on 2026-12-05 (#1195); they were created by hand that day and exist:

- D1 `traj-intake`, id `0378f1eb-a746-412e-883e-89ba0d6b028d` (the id is in `wrangler.jsonc`);
- R2 `traj-intake`, with the lifecycle rule `donation-expiry` (prefix `donation/`, expire after 180
  days);
- the Custom Domain `intake.trajectonomics.com`, which the first deploy attaches through the
  `routes` entry.

A push to `main` that changes `apps/intake` applies `apps/intake/migrations` with
`bunx wrangler d1 migrations apply traj-intake --remote` and deploys the Worker, which attaches
`intake.trajectonomics.com`. Set `NOTIFY_TO` to `feedback@trajectonomics.com` once, after the first
deploy:

```sh
cd apps/intake
bunx wrangler secret put NOTIFY_TO
```

Check the Worker with `curl -s https://intake.trajectonomics.com/health`.

## The relay's first deploy

The hosted sync relay (`apps/relay`, relay ADR 0002) is the Worker `relay` on the Custom Domain
`sync.trajectonomics.com`. Its first deploy from `main` creates:

- the Worker `relay`, with the Custom Domain `sync.trajectonomics.com` (`routes` in
  `apps/relay/wrangler.jsonc`);
- the three Durable Object classes `SpaceObject`, `AccountObject` and `GuardObject`, from migration
  `v1` (SQLite-backed);
- the daily cron `17 3 * * *`, which runs the billing reconcile (`triggers` in the same file).

D1 `traj-relay` (id `4bbd4f4c-7e1a-468d-a577-6b73dabbcd48`, the `BILLING` binding) was created on
2026-12-08 and exists; the workflow applies `apps/relay/migrations` to it before the Worker deploys.

The gate is closed on the first deploy: `RELAY_STAGE` is `allow-list` and no account is listed, so a
signed-in caller gets `403 closed-beta` (an anonymous request gets `401` first). Billing is off too: `RELAY_PAID_FROM` is empty. The secrets
are set by hand, never in `wrangler.jsonc`, each when its step starts:

- `RELAY_ALLOWED_ACCOUNTS`: comma-separated platform account ids. Set it to `traj-sync-canary`
  before the canary's first run (relay ADR 0003), and add people when #1386's stage 1 starts,
  keeping the canary in the list.
  ```sh
  cd apps/relay
  bunx wrangler secret put RELAY_ALLOWED_ACCOUNTS
  ```
- `POLAR_TOKEN` and `POLAR_WEBHOOK_SECRET`, at stage 3 (billing): the Polar API token and the
  webhook's secret, put with `bunx wrangler secret put` in the same folder. At the same step,
  `wrangler.jsonc` moves `RELAY_POLAR_API` from the sandbox to `https://api.polar.sh`, swaps
  `RELAY_POLAR_PRODUCTS` for the production product ids, and sets `RELAY_PAID_FROM`.
- `ADMIN_TOKEN`, only during a restore drill, and deleted afterwards (`wrangler secret delete`);
  see [`relay-restore.md`](relay-restore.md).

Check the first deploy from a shell. The health route answers, and an anonymous request is refused:

```sh
curl -s https://sync.trajectonomics.com/healthz                              # {"ok":true}
curl -s -o /dev/null -w '%{http_code}' https://sync.trajectonomics.com/v1/me  # 401
```

## The staging relay

The staging relay is the relay's own code built with `--env staging` (`env.staging` in
`apps/relay/wrangler.jsonc`; [relay ADR 0003](../../apps/relay/docs/adr/0003-production-checks-a-staging-relay-a-canary-and-a-marker-search.md),
decision 1): the Worker `relay-staging` on the Custom Domain `sync-staging.trajectonomics.com`, with
its own Durable Objects, its own D1 `traj-relay-staging` (id `5d201979-02ef-43c3-839f-bebb00579463`,
created on 2026-12-08) and its own rate limits, and no cron. The canary and the test accounts use it,
and no person's data is on it.

The relay job deploys it first. It applies `traj-relay-staging`'s migrations, deploys `relay-staging`,
checks that `https://sync-staging.trajectonomics.com/healthz` answers, and only then applies
`traj-relay`'s migrations and deploys production, so a bad migration or build stops at staging. The first deploy creates the Custom Domain
`sync-staging.trajectonomics.com`.

Its allow-list is a secret of its own, set by hand once the Worker exists. Until it is set, the list is
empty and nobody is admitted:

```sh
cd apps/relay
bunx wrangler secret put RELAY_ALLOWED_ACCOUNTS --env staging   # the value: traj-sync-canary
```

The secret replaces the whole list. Production's `RELAY_ALLOWED_ACCOUNTS` lists `traj-sync-canary` too,
from before the canary's first run, and must keep it when stage 1 adds people, because the canary
checks both relays.

Check it from a shell, as for production: the health route answers, and an anonymous request is refused:

```sh
curl -s https://sync-staging.trajectonomics.com/healthz                              # {"ok":true}
curl -s -o /dev/null -w '%{http_code}' https://sync-staging.trajectonomics.com/v1/me  # 401
```

## The OpenJot Worker's first deploy

The OpenJot Worker (`apps/openjot/site`, worker `moojot-site`) reads D1 `openjot-testers` through
the binding `TESTERS_DB`: the database id is in its `wrangler.jsonc`. The database already exists in
Cloudflare, so no new one needs creating. Keep **D1: Edit** on the deploy token: the workflow applies
`apps/openjot/site/migrations` with
`bunx wrangler d1 migrations apply openjot-testers --remote` before it deploys the Worker, so the
`testers` table is ahead of the code that writes it. The OpenJot page's sign-up form posts to
`/openjot/api/testers`; a successful POST redirects to `/openjot/#tester-thanks`.

From `apps/openjot/site`, read the list with:

```sh
bunx wrangler d1 execute openjot-testers --remote --command "SELECT email, language, created_at FROM testers ORDER BY created_at"
```

The list is private: never commit it to this repository. Delete a row with:

```sh
bunx wrangler d1 execute openjot-testers --remote --command "DELETE FROM testers WHERE email = 'person@example.com'"
```

Rows are deleted when the closed test ends, or sooner on request at privacy@trajectonomics.com.

## The MCP server's first deploy

The hosted OpenJot MCP server (`apps/mcp`, worker `mcp`) serves `mcp.trajectonomics.com` on its
Custom Domain (`routes` in `apps/mcp/wrangler.jsonc`), with one Durable Object per person. It has
no D1 and no migrations: the workflow deploys it when `apps/mcp` or `packages/sync-core` changes.

It signs in to the relay as itself (auth ADR 0012): the platform's confidential client `traj-mcp`
mints its fifteen-minute relay tokens from a client assertion the server signs with the Ed25519
seed in `MCP_CLIENT_KEY_HEX`, whose public half (`kid` `mcp-reader-1`) is committed in
`apps/auth/src/core/clients-machine.ts` and seeded by migration `0013`. The auth deploy must land first, or
the token endpoint refuses the assertion. Set the secrets once, from `apps/mcp`:

```sh
bun run keygen   # prints MCP_IDENTITY_* env lines; keep them secret, never commit them
bunx wrangler secret put MCP_CLIENT_KEY_HEX      # the client seed, 64 lowercase hex
bunx wrangler secret put MCP_IDENTITY_X25519_HEX
bunx wrangler secret put MCP_IDENTITY_ED25519_SEED_HEX
bunx wrangler secret put MCP_TOKENS              # accountId=token,... one bearer per person, 32+ chars
```

`MCP_TOKENS` is the server's own bearer list — what a chat app presents to `POST /mcp` and
`POST /setup/invite` — not a platform token, and the Account page does not issue it. Each secret
replaces the whole list/value. Then deploy (`gh workflow run deploy.yml --ref main -f app=mcp`) and
check as the workflow does: `/healthz` answers, and an unauthenticated `POST /mcp` is 401 (which
only happens once the Worker's settings, secrets included, parse).

The relay's allow-list is the other half: while `RELAY_STAGE` is `allow-list`, `traj-mcp` must be in
the production relay Worker's `RELAY_ALLOWED_ACCOUNTS` secret (keeping `traj-sync-canary`), or the
relay refuses its pulls with `403 closed-beta` even though its tokens are valid. Minting a token was
proved on 2026-12-10 by calling `GET /v1/me` on the relay with one: `200` and no spaces, before any
space invites `traj-mcp` as a reader.

## White-label deploys

A brand deploys as its own worker: copy an app's `wrangler.jsonc` with a new `name`, and build with
`BRAND=<folder in packages/brand/brands>`. Add it to `deploy.yml` when the first brand exists.
