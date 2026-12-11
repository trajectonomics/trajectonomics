# AGENTS.md

Read the root [AGENTS.md](../../AGENTS.md) first. This file holds only what is specific to
`apps/auth`, the `auth` Worker at platform.trajectonomics.com (the legacy host
auth.trajectonomics.com still answers the API endpoints older clients call) and the D1 database
`traj-auth`.

## Rules

1. `traj-auth` holds people: the Better Auth `user`, `account`, `session`, `passkey`, `jwks`,
   OAuth client/token and `deviceCode` tables, the append-only `marketingConsent` history and the
   `pendingDeletion` notification queue. `traj-data` never holds an email or a name; it keeps
   numbers and the auth user id only.
2. Every auth pull request is reviewed by a model different from the one that wrote it. Say which
   model wrote the diff and which one reviewed it in the PR body.
3. Better Auth is pinned to one exact stable version in `package.json` and in the migration header.
   No beta, canary or RC API, and no `^` or `~` on the Better Auth packages.
4. `src/core/` is pure: dev-mode gating, path rewriting, token/claim descriptions, the resource
   list, the client manifest and the OAuth decision rules take their inputs as arguments. Better
   Auth, D1 and `fetch` stay outside `src/core/`: `src/auth*.ts`, `src/oauth*.ts`, `src/oauth/`,
   `src/marketing/`, `src/worker.ts` and `scripts/`.
5. `migrations/` is generated, never hand-edited. `0001_init.sql` is history and is never
   rewritten. A schema change is a new numbered file:
   `bun run schema -- --out migrations/<n>_<name>.sql --only <table>`. The first-party OAuth
   clients are generated from explicit lists in `scripts/clients-sql.ts` with `bun run clients:sql`
   into `0003_oauth_clients.sql` (the frozen `CLIENTS_0003` and `RESOURCES_0003`: the two data
   clients and their two audiences). `0003` is one-shot: the generator refuses to overwrite it, and
   `src/core/clients-migration.test.ts` compares it with the generator's output, byte for byte. A
   later manifest change ships as a new numbered migration from its own explicit lists, never by
   regenerating `0003`: `bun run clients:openjot` writes `0007_openjot_client.sql` for the account
   audience and the `openjot` client, `bun run clients:canary` writes `0011_sync_canary_client.sql`
   for the `traj-sync-canary` client (ADR 0010), `bun run clients:mcp` writes `0013_mcp_client.sql`
   for the `traj-mcp` client (ADR 0012), and the same test proves every manifest entry is
   covered by exactly one of the four files. The generator only inserts rows, so a change to a row
   already seeded is one hand-written `update` in a new file, the only hand-written `update` migrations:
   `0009_relay_audience.sql` (the relay's new identifier), `0010_sync_canary_scope.sql` (the
   relay's `sync:canary` scope) and `0012_mcp_scope.sql` (the relay's `sync:mcp` scope). `0004_marketing_consent.sql` and `0005_pending_deletion.sql` are
   generated the same way from the two account plugins. `0006_marketing_consent_language.sql` is the
   one additive statement a later column needs: the generator only prints `create table` for a fresh
   database, so a column added to a table an earlier migration created is one `alter table` in a new
   file. `0008_marketing_send.sql` is the product-update send ledger, generated from the
   `marketingSend` plugin: its `id` is the operator's `updateId`, so one update cannot send twice.
   `src/migrations.test.ts` applies every migration in order and fails when the result misses a
   column a plugin declares. `.github/workflows/deploy.yml` applies `migrations/` with
   `bunx wrangler d1 migrations apply traj-auth --remote` before it deploys the Worker, so a schema
   change ships ahead of the code that reads it.
6. The dev-only email + password path exists for the spike's test user only. It needs
   `ENVIRONMENT=development`, `DEV_ONLY=true` and a loopback `BETTER_AUTH_URL`; production config
   can satisfy none of the three.
7. No secret in the repository: client ids and secrets are Worker secrets, and `.dev.vars` is
   untracked. `.dev.vars.example` holds placeholders only.
8. Gate 1 and gate 3 are closed by `src/oauth/hooks.ts`: a request may carry one `resource` at most,
   read from the query, the raw body (exact media type, so a lying `Content-Type` cannot hide a JSON
   array) and `ctx.body`, and a refresh may not add a resource the grant did not have. A body the
   hook cannot read fails closed. `/oauth2/authorize` accepts GET only: its POST body is parsed
   before the hook, so a repeated `resource` would collapse. `/device/code` accepts only the exact
   form media type and a non-empty scope. A device consent is recorded in the `/device/approve`
   before-hook, before the code becomes redeemable. `grant_type` is trimmed as Better Auth trims it,
   and a padded value is rejected with `invalid_request` so it cannot skip the refresh checks. Every
   OAuth client is seeded from `src/core/clients.ts` and linked to exactly one resource.
   `clientPrivileges` is always closed and `enforcePerClientResources` is always on; never relax
   either.
9. Done means `bun run check` passes here: Biome with zero warnings, `tsc`, the unit tests and
   `wrangler deploy --dry-run`. The spike (`bun run spike`) starts its own local Worker and is not
   part of `check`.
10. The owner's wrangler login sees two Cloudflare accounts, so any non-interactive wrangler command
    for this Worker sets `CLOUDFLARE_ACCOUNT_ID` to the Trajectonomics account. Look its id up with
    `wrangler whoami`; never hard-code it in this repository. The five Worker secrets
    (`BETTER_AUTH_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GITHUB_CLIENT_ID`,
    `GITHUB_CLIENT_SECRET`) are already set in Cloudflare. Two optional secrets add the Thai LINE
    channel: `LINE_TH_CLIENT_ID` and `LINE_TH_CLIENT_SECRET`. Both must exist and be non-blank; when
    either is missing the `genericOAuth` plugin is not added, and the sign-in page shows LINE disabled
    with a "Coming soon" badge in Thailand and an unknown country and not at all elsewhere (ADR
    0007). Two optional product-update secrets, `MARKETING_SEND_SECRET` and
    `MARKETING_UNSUBSCRIBE_SECRET`, gate `POST /api/marketing/send` and sign one-click unsubscribe
    links (ADR 0009).
11. The account API (`src/account-api.ts`, ADR 0008) is the only endpoint on the account audience.
    `GET /api/auth/account/sign-ins` answers a bearer access JWT, never a cookie: the signature
    against the platform's own `jwks`, an issuer from `AUTH_LEGACY_ISSUERS` (the current origin, or
    a legacy one still in the switch), the audience and an `azp` whose manifest resource is the
    account audience. It counts Live Sign-ins with the pure rule in
    `src/core/live-sign-ins.ts`, reading only refresh rows whose `revoked` is null. Every answer,
    a 401 included, carries `Cache-Control: no-store`. `GET /api/auth/account/export` is the
    session-scoped Download everything: `src/core/account-export.ts` copies an allowlist of fields,
    never a whole row, so a column added later never reaches the file, and no token, token hash,
    password or passkey key material is ever in it.
12. Product-update email (ADR 0009): the `EMAIL` `send_email` binding is optional so local work and
    `test:e2e` run offline, and `POST /api/marketing/send` answers 503 without it or either marketing
    secret. The Worker dispatches `/api/marketing/send` and `/api/marketing/unsubscribe` before
    Better Auth. Recipients are the newest `marketingConsent` answer only, capped at 100 per send;
    the `marketingSend` row is the idempotency key. `GET /api/marketing/unsubscribe` never writes
    (scanners prefetch links); `POST` writes the same atomic withdrawal the account toggle writes,
    with `source = "email-link"`, and a repeated click writes no second row.
13. The sync canary is a confidential client, `traj-sync-canary` (ADR 0010): its one grant is
    `client_credentials`, it authenticates with a `private_key_jwt` assertion, and its only scope is
    `sync:canary` on the relay audience. Its private key is the `relay-canary` Worker's secret
    `CANARY_CLIENT_KEY`; this repository holds only the public key, in `src/core/clients.ts` and
    `migrations/0011_sync_canary_client.sql`, never the private one.
14. The MCP reader is the second confidential client, `traj-mcp` (ADR 0012): the hosted OpenJot MCP
    server signs in as itself with `client_credentials` and a `private_key_jwt` assertion, its only
    scope is `sync:mcp` on the relay audience, and its token's `sub` is the account it joins spaces
    as. Its private key is the MCP Worker's secret `MCP_CLIENT_KEY_HEX`; this repository holds only
    the public key, in `src/core/clients.ts` and `migrations/0013_mcp_client.sql`, never the private
    one. `0012_mcp_scope.sql` is the hand-written scope widening, as `0010` was for the canary.
15. MCP issuance (ADR 0013): the account page's MCP panel issues through the optional `MCP` service
    binding and the shared `MCP_ADMIN_SECRET` (the same value as the MCP Worker's secret). The
    endpoints are session-scoped (`/account/mcp` GET/POST/DELETE): only the token's SHA-256 hash
    crosses to the MCP server, the plaintext answers once with `no-store`, and this Worker stores
    neither. Without the binding or a secret of at least 32 characters every answer is
    `available: false` and nothing is issued. The Activity log (`/account/activity`) merges
    sign-ins, grants, consent answers and MCP events with the pure rule in `src/core/activity.ts`;
    a source that cannot be read contributes nothing. Neither endpoint is on the account audience:
    no bearer token reaches them, and no cookie session reaches the account audience.

## The pages

1. The person-facing pages are Astro with Svelte 5 islands, built into `dist-site` and served by the
   Worker's `assets` binding. The Worker runs first for `/api/*`, `/jwks`, `/.well-known/*` and the
   page paths (`/`, `/sign-in/`, `/welcome/`, `/device/`, `/consent/`, `/account/`, `/privacy/`,
   `/terms/` and `/th/*`): the endpoints go to Better Auth, and a page answers a `?lang=` choice or
   follows the shared Language rule (ADR 0003, ADR 0004). Every other request is a static asset. `/`
   is a client redirect because a static asset cannot read the session. A request on the legacy host
   `auth.trajectonomics.com` reaches `src/core/host.ts` first: the API, `/jwks` and the discovery
   documents answer as they are for every method, and every other path is a 301 (or a 308 for a
   non-GET) to the same path and query on the platform (ADR 0006).
2. `src/lib/` is pure and tested with `bun test`: paths, the `?next=` rule, scope words, dates, the
   language dictionary. `src/client/auth.ts` is the only module that creates or calls the Better
   Auth client; `src/client/account.ts` and `src/client/oauth.ts` go through its `request` helper.
   `<script>` in an island never calls `createAuthClient` itself.
3. English is at `/` and Thai under `/th/`, from one typed dictionary. Both trees have every page,
   the dictionary test fails a missing key, and the Language menu's links carry `?lang=<code>`: the
   Worker stores the choice in the shared `traj_lang` cookie and answers the same page without the
   parameter. `Header.astro`'s inline script completes each link with `location.search` and
   `location.hash`, joined with `&` and never a second `?`, so a signed OAuth query or `user_code`
   survives a switch in a static build. The Thai legal page says the English text is official.
4. Every page paints from `--ds-*` roles and renders the shared `@trajectonomics/site-header`; the
   colour-literal test is the guard. No page has an intro sentence, and each has one focal point and
   at most one primary action.
5. `?next=` is a same-origin path only (`src/lib/next.ts`). Never pass it to `location.assign` before
   that check.
6. `marketingConsent` is append-only: a new answer is a new row, and withdrawing stamps
   `withdrawnAt` on every open opted-in row in the same `DB.batch` as the new answer, so one write
   cannot land without the other. A row also keeps the `language` the person read and the
   `wordingVersion` they agreed to, and the account page quotes the sentence that version stands for
   (`src/lib/consent-wording.ts`). Never update or delete an earlier answer by hand; a wording
   change is a new `wordingVersion`. The rows cascade when the account is deleted.
7. Account deletion queues its `pendingDeletion` row in `beforeDelete`, so a failed insert aborts the
   deletion instead of losing the notice. `afterDelete` then deletes the rows that can still name the
   id (`deviceCode`, and the `verification` rows holding an authorization code or a passkey
   challenge) and calls the data Worker once; a failure is recorded on the row. The `DATA` service
   binding is optional on purpose. The cron reads at most twenty-five rows whose `nextAttemptAt` is
   due, oldest first, which keeps one tick under Cloudflare's limit of 32 Worker invocations per
   request. It skips a row whose user still exists, so a live account is never reported. A failed
   attempt moves `nextAttemptAt` forward (five minutes, doubling, capped at a day), so no failing row
   starves a newer one. Acknowledged notices are deleted thirty days after the data site confirms.
   The timing is pure in `src/core/deletion.ts`. The data endpoint is issue #601's, not this app's.
8. `bun run test:e2e` builds the pages, migrates a scratch D1 database under `~/.cache`, starts
   `wrangler dev --local` and runs Playwright; it never reaches the owner's Cloudflare account.
   `test:e2e` also runs axe at 360 px and 1280 px on a light device, in both languages, and once on a
   dark device to prove it still gets the light Theme, checks every page's security headers and that
   no page scrolls sideways at either width, and writes the pull request's screenshots to
   `e2e/screenshots/`. A new page adds itself to the review list.
9. Done still means `bun run check` here; for a page change it also means `bun run test:e2e` passes.
10. A Worker never sets `NODE_ENV=production`, so Better Auth would render its own unstyled `/error`
    page. `src/auth-options.ts` sets `onAPIError.errorURL` to `/sign-in/`; the library appends its own
    `?error=<code>`, which the sign-in page reads as its failed state. Never remove it, and never
    give it a query string of its own: the library appends the error, so a configured `?error=1`
    would produce a second one.
11. The account page is Your data (ADR 0008): its sections keep the owner's order, sections 4 and 5
    (slip donations, feedback) arrive with the intake Worker (#1195) in their place, and the Sync
    card keeps `id="sync"`, the address OpenJot's other-phone banner opens. The Sync card is the
    status panel: `GET /api/auth/account/sync` (session-scoped) reads the person's spaces from the
    relay through the optional `RELAY` service binding, with a fifteen-minute platform token the
    Worker signs for that one person and never returns. It names account ids and roles only, and
    answers `available: false` with no spaces when the binding is absent or the relay fails. A
    `closed-beta` refusal is `available: true` with no spaces, since sync is not set up for that
    account yet. The pure rules live in `src/core/sync-*.ts`: a log that does not replay shows its
    space as unreadable, never as a guess. The Sync card also names the issued sync identity (the
    person's account id, the relay, the device page). The page itself is a console (ADR 0013): a
    sidebar of the sections beside the column, one wrapping row on a phone, every section keeping
    its anchor id. After Sync, the MCP card (`id="mcp"`, rule 15) issues the person's hosted MCP
    token and the Activity card (`id="activity"`) shows the merged log.
