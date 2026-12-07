# AGENTS.md: `@trajectonomics/sync-core`

The sync cryptography, pure and deterministic (root rule 4). Read the root [`AGENTS.md`](../../AGENTS.md) first.

- The spec is [ADR 0003](../../docs/adr/0003-sync-keys-root-identity-and-space-keys.md). Change the code to match it, never the reverse. A design change is a new ADR.
- Modules take randomness as a `Random` argument and never read a clock or an entropy source. Under `src/`, do not call `crypto.getRandomValues`, `Date.now()` or I/O.
- The vectors in `vectors/` are the contract the Rust client (OpenJot) also reads. Change one only by changing the generator in `scripts/vectors/` and running `bun run generate-vectors`, then `bun test`. A test fails when a committed file differs from the generator's output.
- Strict Ed25519 only: `verify` rejects a non-canonical S and small-order or non-canonical keys and R, and it checks the cofactorless equation as `verify_strict` does, so a mixed-order R is refused. Noble runs with ZIP-215 off.
- `vectors/` is generated JSON, checked byte for byte by the test; Biome does not process it.
- The hostile-relay scenarios, one per attack of ADR 0007, live in `vectors/scenarios/`. The reference device that replays them is `scripts/vectors/scenario-device.ts`, and every verdict is hand-written in the generator (`scripts/vectors/scenarios-*.ts`), never copied from the device's output.
