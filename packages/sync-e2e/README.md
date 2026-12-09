# `@trajectonomics/sync-e2e`

The sync end-to-end journeys for #1383. Each journey runs a real relay as a process, two or more headless `sync-phone` phones (each behind its own recording proxy) — and, in the last two journeys, an `openretire` CLI device behind its own proxy too — and a sink that catches any request a device binary sends anywhere but the relay. The sink sees what `sync-phone` sends through its proxy-aware HTTP client (`reqwest` honours `HTTP_PROXY`, `HTTPS_PROXY` and `ALL_PROXY`); the app's own telemetry is not in that binary, so it is not covered here. After every journey, a privacy search checks that no memo, amount, password, recovery key or token is readable outside the phones. It is test-only and private. The working notes for agents are in [AGENTS.md](AGENTS.md).

The journeys run against both relay builds: `sqlite`, the self-hosted Bun relay in none-auth mode (plus one journey in platform mode, where a local issuer signs the world's token), and `durable`, the hosted Worker under `wrangler dev`. Every journey runs on both builds except the one-space restore, which only the hosted relay can do, because the self-hosted relay restores whole databases only.

```sh
bun run check                  # lint, typecheck and the unit tests (fast; no relay, no binary)
bun run e2e                    # the journeys on the SQLite relay (builds sync-core and sync-phone first)
bun run e2e -- --relay durable # the journeys on the hosted relay under wrangler dev (needs Node)
```

`bun run e2e` needs a Rust toolchain for the `sync-phone` binary (`apps/openjot/src-tauri`, built with `--features sync-harness`), unless `SYNC_PHONE_BIN` names one, and builds the `openretire` CLI (`apps/cli/dist/traj`), unless `OPENRETIRE_BIN` names one. The journeys take minutes on a loaded machine.

**When it runs in CI.** `.github/workflows/sync-e2e.yml` runs these journeys on each relay kind (`sqlite`, then `durable`) as the job `Check sync end-to-end` in `ci.yml`, when a pull request, a merge queue entry or a push to `main` touches the sync stack (this package, `apps/relay`, `packages/sync-core`, the `sync-phone` crate, `bun.lock`, `turbo.json`, `tooling/config/`, `ci.yml`, `sync-e2e.yml` or `.github/actions/`), and every night at 03:30 UTC. The log of a failure is described in [`docs/runbooks/ci.md`](../../docs/runbooks/ci.md).

The journeys are in [`e2e/journeys/`](e2e/journeys/), and `journeys/index.ts` lists the ones that run: a recovery key and a second phone; offline edits that converge; a delete against an edit in either order; a lost password opened with the recovery key; a mass delete held, then approved or denied; two phones with data already on them join one account, with an interrupted turn-on and an interrupted first push that resume; a phone restored from another phone's database copy; a relay restored from an older backup; on the hosted relay only, one space restored from an older backup while the phones keep their newer records; with an `openretire` CLI joined to the same account, an OpenJot edit arriving in the CLI's balance, and a split OpenJot spend balancing in its trial balance; and, written but not yet in `index.ts` (see AGENTS.md, #1558), a phone with OpenJot's default categories joining from OpenRetire with nothing to review. The design is in the #1383 thread; the phone's contract is in `apps/openjot/docs/sync-adapter.md`.
