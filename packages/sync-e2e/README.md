# `@trajectonomics/sync-e2e`

The sync end-to-end journeys for #1383. Each journey runs a real self-hosted relay as a process, two or more headless `sync-phone` phones (each behind its own recording proxy), and a sink that catches any request the phone binary sends anywhere but the relay. The sink sees what `sync-phone` sends through its proxy-aware HTTP client (`reqwest` honours `HTTP_PROXY`, `HTTPS_PROXY` and `ALL_PROXY`); the app's own telemetry is not in that binary, so it is not covered here. After every journey, a privacy search checks that no memo, amount, password, recovery key or token is readable outside the phones. It is test-only and private. The working notes for agents are in [AGENTS.md](AGENTS.md).

```sh
bun run check      # lint, typecheck and the unit tests (fast; no relay, no binary)
bun run e2e        # the journeys on the SQLite relay (builds sync-core and sync-phone first)
```

`bun run e2e` needs a Rust toolchain for the `sync-phone` binary (`apps/openjot/src-tauri`, built with `--features sync-harness`), unless `SYNC_PHONE_BIN` names one. The journeys take minutes on a loaded machine.

**When it runs in CI.** `.github/workflows/sync-e2e.yml` runs these journeys as the job `Check sync end-to-end` in `ci.yml`, when a pull request, a merge queue entry or a push to `main` touches the sync stack (this package, `apps/relay`, `packages/sync-core`, the `sync-phone` crate, `bun.lock`, `turbo.json`, `tooling/config/`, `ci.yml`, `sync-e2e.yml` or `.github/actions/`), and every night at 03:30 UTC. The log of a failure is described in [`docs/runbooks/ci.md`](../../docs/runbooks/ci.md).

The journeys so far are in [`e2e/journeys/`](e2e/journeys/): a recovery key and a second phone, offline edits that converge, and a delete against an edit in either order. The design is in the #1383 thread; the phone's contract is in `apps/openjot/docs/sync-adapter.md`.
