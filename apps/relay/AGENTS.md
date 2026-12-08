# AGENTS.md: `@trajectonomics/relay`

The sync relay (#462): a pure protocol core over a storage port, and an in-memory store. Read the root [`AGENTS.md`](../../AGENTS.md) first. The spec is [relay ADR 0001](docs/adr/0001-a-pure-protocol-core-over-a-storage-port.md), which builds root ADR 0002 decisions 2–6, 10 and 11 and root ADR 0004 decisions 2, 3 and 10.

- Three layers. `src/core/` is the protocol: routing, every check, every status code, the rate limit, history, deletion and the plan port. `src/memory/` is the storage port over plain maps. The Bun + SQLite adapter (`src/bun/`, #954) and the Durable Object adapter (#956) are the layers that do HTTP, auth, the clock, randomness and timers. `src/sql/` holds the SQL stores both adapters run, over the `SqlDb` port; `src/cloudflare/` is the Durable Object adapter so far, holding its SQL binding (`durableSqlDb`, `migrateDurable`) and the `wrangler dev` differential test.
- `src/core/` and `src/memory/` never import I/O, a clock, randomness, `Bun`, `process`, `node:` or `bun:`. `src/core/purity.test.ts` fails on any of them. Time and randomness come in through `Deps` (`now`, `random`).
- The core is synchronous and returns effects instead of crossing objects. The adapter applies `membership` effects in the same transaction as the call.
- Reuse `@trajectonomics/sync-core`'s public API; never copy its code. Its role rules (`memberOf`, `canWrite`, `isAdministrator`, `takesRightAway`) are exported from `public-spaces.ts`, and `src/core/roles.ts` keeps only the relay's own `isRole`.
- `storage-contract*.ts` and `test-*.ts` are test helpers, not production code. Every storage backend runs `storageContract` in its own test file.
- Biome caps a non-test source file at 100 non-blank lines and a function at complexity 10. Split a file to fit; never disable the rule.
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
