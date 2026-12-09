# AGENTS.md: `@trajectonomics/relay`

The sync relay (#462): a pure protocol core over a storage port, and an in-memory store. Read the root [`AGENTS.md`](../../AGENTS.md) first. The spec is [relay ADR 0001](docs/adr/0001-a-pure-protocol-core-over-a-storage-port.md), which builds root ADR 0002 decisions 2–6, 10 and 11 and root ADR 0004 decisions 2, 3 and 10.

- Three layers. `src/core/` is the protocol: routing, every check, every status code, the rate limit, history, deletion and the plan port. `src/memory/` is the storage port over plain maps. The Bun + SQLite adapter (`src/bun/`, #954) and the Durable Object adapter (#956) are the layers that do HTTP, auth, the clock, randomness and timers. `src/sql/` holds the SQL stores both adapters run, over the `SqlDb` port; `src/cloudflare/` is the Durable Object adapter so far, holding its SQL binding (`durableSqlDb`, `migrateDurable`) and the `wrangler dev` differential test.
- `src/core/` and `src/memory/` never import I/O, a clock, randomness, `Bun`, `process`, `node:` or `bun:`. `src/core/purity.test.ts` fails on any of them. Time and randomness come in through `Deps` (`now`, `random`).
- The core is synchronous and returns effects instead of crossing objects. The adapter applies `membership` effects in the same transaction as the call.
- Reuse `@trajectonomics/sync-core`'s public API; never copy its code. Its role rules (`memberOf`, `canWrite`, `isAdministrator`, `takesRightAway`) are exported from `public-spaces.ts`, and `src/core/roles.ts` keeps only the relay's own `isRole`.
- `storage-contract*.ts` and `test-*.ts` are test helpers, not production code. Every storage backend runs `storageContract` in its own test file.
- Biome caps a non-test source file at 100 code lines (blank and comment lines don't count) and a function at complexity 10. Split a file to fit; never disable the rule.
- Done means `bunx turbo run check --filter=@trajectonomics/relay` passes, and the behaviour is proved against the protocol's tests in the change's `## Verification` (root rule 14). A change to the wire shape also re-checks `packages/sync-core`'s `validatePullResponse` and friends.

## The self-hosted server (`src/bun/`, #954)

- `bun run start` (or `bun src/bun/cli.ts serve`) serves the core over `Bun.serve` and `bun:sqlite`. `backup <file>` writes a consistent copy while it runs; `restore <file>` works only offline.
- Settings are environment variables, read and checked by `src/bun/config.ts`. Every problem is reported, with exit 2.

| Variable | Default | Meaning |
|---|---|---|
| `RELAY_AUTH` | `none` | `none` or `platform` (relay ADR 0001, decision 15) |
| `RELAY_HOST` | `127.0.0.1` | Off loopback, `RELAY_TOKEN` is required |
| `RELAY_PORT` | `8787` | `0` picks a free port |
| `RELAY_TOKEN` | unset | None mode's bearer token, 32 characters at least; required on every request once set |
| `RELAY_ACCOUNT` | `local` | None mode's one account id |
| `RELAY_ISSUER`, `RELAY_AUDIENCE` | `https://platform.trajectonomics.com`, `https://sync.trajectonomics.com` | Platform mode's token checks |
| `RELAY_DATA` | `./data` | The data directory: `relay.sqlite`, `relay.state`, `relay.lock`, and `RESTORING` mid-restore |
| `RELAY_HISTORY_DAYS` | `30` | How long replaced changes are kept |
| `RELAY_RATE_LIMIT` | `10000` | Changes per author per hour |
| `RELAY_MAX_SPACE_BYTES` | unset | A cap on a space's bytes; unset is no cap |

- **Restore rule.** A restore gives every space and account a new generation and holds the keys until each device puts its bundle back. Its write count never drops below the last clean stop's. A directory mid-restore, or a database older than its `relay.state`, refuses to start. Run `restore` again rather than starting by hand. The backup is proved first (read-only, its schema, `quick_check`); the restored copy is built as `relay.sqlite.restoring` beside the live file, swapped in, and the old file kept as `relay.sqlite.before-restore` (an older one moves to `.before-restore.<n>`; restore never deletes one). A backup that fails a check leaves the live data as it was, and leaves in place a `RESTORING` that an interrupted restore wrote.
- **One server per directory.** `relay.lock` is an exclusive SQLite lock held for the process's life, not a pid file: the kernel drops it when the process dies, so a container restarted after a hard kill starts again. `restore` takes the same lock, so it can't run beside a live server.
- **No token, this machine only.** In none mode with no `RELAY_TOKEN`, a `Host` that is not `127.0.0.1`, `localhost` or `[::1]` gets `403 forbidden-host`, and any request with an `Origin` gets `403 forbidden-origin` (WebSocket upgrades included). Platform mode is not covered: it has no `RELAY_TOKEN`, and a browser never sends a JWT on its own.
- `src/bun/` keeps the adapter's tests beside it: the storage contract over SQLite, the config and auth rules, and the integration tests (`two-clients`, `platform`, `restore`) that drive the real server over HTTP and a WebSocket with sync-core's own crypto.

## The hosted relay (`src/cloudflare/`, #956)

Follows [relay ADR 0002](docs/adr/0002-the-hosted-relay-on-durable-objects.md). The Worker is `src/cloudflare/worker/index.ts` (`wrangler.jsonc`), with `SpaceObject` and `AccountObject` as its Durable Objects. The logic lives in `src/cloudflare/*.ts` with structural types, and the Bun-testable pieces are there too; `src/cloudflare/worker/` is glue only and is type-checked by `tsconfig.worker.json`. `src/web/` holds the HTTP, JWKS, token and platform-check code both relays share.

- The restore rule (relay ADR 0002, decision 10) and the drill are in [`docs/runbooks/relay-restore.md`](../../docs/runbooks/relay-restore.md). `ADMIN_TOKEN` is a secret, set only for a drill, and the test hook needs `RELAY_TEST_HOOKS=1`, which `wrangler.jsonc` never sets.
- The Worker deploys from `main` through `.github/workflows/deploy.yml` (the first deploy and its checks are in `docs/runbooks/deploy.md`, "The relay's first deploy"). `RELAY_STAGE` is `allow-list`, and `RELAY_ALLOWED_ACCOUNTS` is a secret set with `wrangler secret put RELAY_ALLOWED_ACCOUNTS`, never a `wrangler.jsonc` var.
- The staging Worker `relay-staging` is `env.staging` in `wrangler.jsonc` (ADR 0003, decision 1): the same code on `sync-staging.trajectonomics.com`, with its own Durable Objects, D1 `traj-relay-staging` and rate limits, and no cron. Its secrets go with `--env staging`, and the workflow deploys it before production. `bun run build` dry-runs both environments; `src/cloudflare/staging-config.test.ts` checks that they differ where they must.
- `CanaryScan` (`src/cloudflare/worker/canary-scan.ts`, ADR 0003, decision 4) is a `WorkerEntrypoint` reachable only through a service binding (the canary's `RELAY`), never over HTTP. `scan(needles)` counts, in the object of `RELAY_CANARY_ACCOUNT` and in each of the first 50 spaces it owns (a space shared with it is not read), the rows that hold each needle, and returns counts only. It answers `{configured: false}` when `RELAY_CANARY_ACCOUNT` is unset or empty. `src/cloudflare/canary-scan-worker.test.ts` drives it under `wrangler dev` through a test-only caller Worker (`test-scan-caller.ts`).
- `wrangler dev` applies `--var` to its first config only. A worker that runs second in a test takes its variables from a copy of its config (`configWithVars`, `src/cloudflare/test-wrangler-spawn.ts`), and the caller proxies the relay's HTTP, since the relay has no port of its own there.

| Variable | Default | Meaning |
|---|---|---|
| `RELAY_ISSUER`, `RELAY_AUDIENCE` | `https://platform.trajectonomics.com`, `https://sync.trajectonomics.com` | Platform token checks; plain `http` only to a loopback host (tests) |
| `RELAY_STAGE` | `allow-list` | `allow-list` admits only `RELAY_ALLOWED_ACCOUNTS` (empty admits nobody); `open` admits all |
| `RELAY_ALLOWED_ACCOUNTS` | unset | Secret: comma-separated account ids |
| `RELAY_HISTORY_DAYS` | `30` | How long replaced changes are kept |
| `RELAY_RATE_LIMIT` | `10000` | Changes per author per hour |
| `RELAY_MAX_SPACE_BYTES` | `268435456` | A space's size cap on a free plan |
| `RELAY_MAX_SPACES` | `20` | Spaces an account may own (soft: the list trails by an outbox delivery) |
| `RELAY_CANARY_ACCOUNT` | unset (`wrangler.jsonc` sets `traj-sync-canary`) | The canary's account, the only one `CanaryScan` reads (ADR 0003, decision 4); unset or empty, `scan` reports `configured: false` |

A bad value answers `500 {error: "misconfigured"}` and logs every problem.

- **Run the Worker locally under Node.** Bun's `fetch` can't drive `wrangler dev`, so run it with `node node_modules/wrangler/bin/wrangler.js dev` (or through `src/cloudflare/test-wrangler-dev.ts`, which the integration test uses). `bun run test` runs `src/cloudflare/worker.test.ts` against the real `wrangler.jsonc`, with a local issuer from `src/bun/test-jwks.ts`.
- `bun run build` is a dry-run bundle of both environments (`wrangler deploy --dry-run`, then `--env staging`); `.wrangler/` is ignored.
- The pure rules have their own tests beside them: the stamp rule (`stamp.ts`), the outbox and its backoff (`outbox.ts`), the pause clock (`pause.ts`), the plan map (`plan.ts`), config parsing (`config.ts`) and the account's stamped membership (`account-membership.ts`).
- Billing (relay ADR 0002, decisions 8 and 9; `src/cloudflare/billing/`, D1 `traj-relay`) is off until `RELAY_PAID_FROM` (ISO date or ms) is set. Vars: `RELAY_POLAR_API`, `RELAY_POLAR_PRODUCTS` (`<plan>-<month|year>:<product id>`), `RELAY_CHECKOUT_SUCCESS_URL`; secrets `POLAR_TOKEN`, `POLAR_WEBHOOK_SECRET`. `RELAY_TEST_HOOKS=1` (tests only) turns off the 60 s plan cache.
- Routes: `POST /v1/billing/polar` (before auth, signed); `GET /v1/plan`; `PUT` and `DELETE /v1/plan/seats/{account}`; `POST /v1/plan/checkout`. The cron `17 3 * * *` runs the Polar reconcile.
- The invite calls (root ADR 0010, decision 4) are space calls under `/v1/spaces/{id}/invites`, routed to the space's object like the rest. The join calls are the only space calls a non-member may make, and `invite_id` is 32 lowercase hex.

