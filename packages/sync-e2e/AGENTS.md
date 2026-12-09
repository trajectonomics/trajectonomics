# AGENTS.md: `@trajectonomics/sync-e2e`

The sync end-to-end journeys (#1383): a real relay as a process, in either build (the self-hosted Bun + SQLite relay, or the hosted Worker under `wrangler dev`), headless `sync-phone` phones behind recording proxies, a sink for any traffic that must not leave, the oracle, and a privacy search after every journey. Test-only and private.

Read the root [`AGENTS.md`](../../AGENTS.md) first, then [`apps/relay/AGENTS.md`](../../apps/relay/AGENTS.md) ("The self-hosted server") and the `sync-phone` contract in [`apps/openjot/docs/sync-adapter.md`](../../apps/openjot/docs/sync-adapter.md) ("The headless phone (`sync-phone`)").

## Commands

```sh
bun run check                       # lint, typecheck and the unit tests: no relay, no binary
bun run e2e                         # the journeys on the SQLite relay, after building sync-core and sync-phone
bun run e2e -- --relay sqlite       # the self-hosted relay (none mode, plus one journey in platform mode)
bun run e2e -- --relay durable      # the hosted Worker under `wrangler dev` (needs Node on PATH)
SYNC_PHONE_BIN=/path/sync-phone bun run e2e   # a prebuilt phone binary
SYNC_E2E_SKIP_BUILD=1 bun run e2e   # reuse sync-core's dist
SYNC_E2E_KEEP=1 bun run e2e         # keep the scratch directories under ~/.cache/sync-e2e
```

## When it runs in CI

`.github/workflows/sync-e2e.yml` runs `bun run e2e --relay sqlite` as the job `Check sync end-to-end` in `ci.yml`, and every night at 03:30 UTC. Plan starts it for a pull request, a merge queue entry or a push to `main` that touches `apps/openjot/src-tauri/`, `apps/relay/`, `packages/sync-core/`, this package, `bun.lock`, `turbo.json`, `tooling/config/`, `.github/actions/`, `ci.yml` or `sync-e2e.yml`; a manual run always starts it. A journey that fails there is named by its test, and the privacy search names each leak by its needle's label and its haystack. The log's shape is in [`docs/runbooks/ci.md`](../../docs/runbooks/ci.md).

## Layout

- `src/`: the harness, with unit tests beside each module. `world.ts` makes one journey's world. `finish.ts` is the privacy search and the cleanup, and `haystacks.ts` lists what it reads. One relay interface is `relay.ts` (`Relay`, `RelayKind`, `Backup`, `RestoreScope`); `relay-start.ts` starts the kind a world names. The self-hosted relay is `relay-bun.ts`, `relay-child.ts`, `relay-env.ts` and `relay-cli.ts`. The hosted relay is `relay-durable.ts` (the `Relay` over `wrangler dev`), `relay-durable-child.ts` (the wrangler process), `relay-durable-wait.ts` (its ready, stop and polling helpers) and `relay-durable-restore.ts` (the file swaps and the restore marker), and `relay-api.ts` (direct `GET /v1/me` and pull reads of the relay, for the restore journeys' swap check), with `wrangler.ts` holding the binary, the config and a free port, copied from `apps/relay/src/cloudflare/test-wrangler-*.ts`. `issuer.ts` is the local platform issuer (one Ed25519 key at `/jwks`), copied from `apps/relay/src/bun/test-jwks.ts`. The phone is `phone.ts` with `phone-run.ts`, `phone-reply.ts` and `phone-types.ts`. The proxy is `proxy.ts` with `proxy-faults.ts`, `proxy-forward.ts`, `proxy-headers.ts` and `proxy-ledger.ts`. `sink.ts` is the sink. `oracle.ts` and `oracle-read.ts` port compare.py. `privacy.ts` holds the needles and the haystacks.
- `e2e/`: the journeys. `e2e/journeys/steps.ts` holds the shared steps, and each journey is one file listed in `journeys/index.ts`. `e2e/run-journey.ts` runs one journey in a fresh world of a named kind. `e2e/sqlite.test.ts` runs every journey whose `relays` allows `sqlite`; `e2e/durable.test.ts` the same for `durable`; `e2e/sqlite-platform.test.ts` runs only `recovery-key-and-second-phone`, in platform mode.
- `scripts/e2e.ts`: the runner. It builds sync-core (the relay imports its `dist`) and the `sync-phone` binary, then runs `bun test` on `e2e/sink.test.ts` and the chosen relay's files: `sqlite` adds the platform file, `durable` checks Node is on PATH first.

## Rules

- A journey judges the phones by the oracle (`compare`, which reads the files) and by each phone's own status. A status `problem` is a finding to report, never a pass.
- Never weaken an assertion to get a journey through. A journey that fails because of a bug in `sync-phone`, the relay or the engine is reported with its evidence, not worked around in the harness (root AGENTS.md, rule 14).
- The privacy search covers every haystack `finish.ts` names. A new place that can hold bytes goes in there, or the search cannot see it.
- The sink is part of the proof: a connection that reaches it fails the journey. Do not exempt a host. `e2e/sink.test.ts` proves the real binary's requests reach it; it fails if `HttpRelay` stops honouring the proxy variables (for example `.no_proxy()`).
- Scratch goes under `~/.cache/sync-e2e` through `makeTempDir`, never `/tmp` (root rule 8). Only `removeTempDirs` removes it.
- The Biome limits hold: 100 code lines a source file, 200 a test file, cognitive complexity 10. Split the module instead of loosening the rule.
- A mass-change journey counts what the hold counts. The hold's `held_record_count` is every non-`sync.*` record the device holds (`held_authors` in `engine/pull.rs`), so the books seed's accounts, tags and payee rules count with the transactions, and a hold needs one author's deletes above a fifth of all of them (`exceeds` in `core/hold.rs`). The mass-delete journeys add sixty transactions over the 181 others.
- Two phones that post the same recurring rule on the same day each keep their own `updated_at` (zero-clock timestamps are never sent or written over a row's own, `mapper/columns.rs`, `is_timestamp_bookkeeping`). The oracle compares every column but `SKIP` (`compare.py`, `docs/sync-screens.md` section 12.3), so it flags that one column. `recurring-rent-posted-once` is written, but it is not in `index.ts` until #1544 makes the rows agree.
- Relay kinds: `sqlite` is the self-hosted relay in none-auth mode; `sqlite-platform` is the same relay with `RELAY_AUTH=platform` trusting the world's local issuer (`issuer.ts`, audience `https://sync.test`), so the world's token is a JWT for `world.account` (`acct-<tag>`), signed for at most the relay's one-hour maximum life; `durable` is the hosted Worker under `node <wrangler.js> dev --persist-to <dir>` with `RELAY_STAGE=open`, a random `ADMIN_TOKEN` and `RELAY_TEST_HOOKS=1`, ready when wrangler prints `Ready on` and `GET /healthz` answers, and stopped by killing its process group. One journey in platform mode is enough to prove a phone works with a platform token, so only `recovery-key-and-second-phone` runs on `sqlite-platform`.
- Restore, per kind. Self-hosted: `takeBackup` runs the CLI `backup` while it runs, and a whole restore stops it, runs the CLI `restore`, and starts it again; a one-space restore throws, because it restores only whole databases (`restoresOneSpace` is `false`). Hosted: `wrangler dev` has no point-in-time recovery, so a backup stops wrangler and copies the persisted tree, and a restore puts the files back while stopped and restarts. A whole restore then learns the account's spaces with `GET /v1/me` and marks the account and each space with `POST /admin/test-mark-restored` (`docs/runbooks/relay-restore.md`); a one-space restore replaces only the one Space object's SQLite files (exactly one file set under the `…SpaceObject…` folder, or it fails loudly) and marks only that space. Each restore journey proves the swap happened, in `steps-restore.ts`: it counts the space's changes by a direct pull before the restore and again after it, before any phone syncs (fewer, so the restored relay forgot what was written after the backup), and checks that A's last space reply carries a `Sync-Generation` it never saw before the restore; a one-space restore also checks `GET /v1/me`'s account generation did not move. With `restore` a no-op both journeys fail on the count. The privacy search reads the live storage, the logs and every backup file, on every kind.
- Not built yet: the password-change journey (#1514), and mixed versions (they start at the first OpenJot sync release).

## How to add a journey

1. Write `e2e/journeys/<name>.ts`, exporting a `Journey` (`{ name, run(world) }`) that uses the steps in `steps.ts`.
2. Add it to `e2e/journeys/index.ts`.
3. Register what must not leave a phone: `world.memo(text)` for a memo, `world.amount(minorUnits)` for an amount, and `world.secret(label, text)` for a recovery key. The token and the password are registered already.
4. Assert with `expectSame`, `expectNoProblem`, `syncBoth` and `rows`.
5. Run `bun run e2e` and read the pass and fail lines, with the privacy search's result.
