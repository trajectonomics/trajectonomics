# @trajectonomics/sync-core

Pure sync cryptography for the sync design in [ADR 0003](../../docs/adr/0003-sync-keys-root-identity-and-space-keys.md): the suite-1 primitives, the account root key and its wraps, identity keys and signed key bundles, record encryption, HPKE envelopes with key commitments, and the test vectors both clients read.

Not published. No I/O, no clock, no randomness: every function that needs bytes takes a `random(n)` source from its caller.

```sh
bun run check   # lint, typecheck, tests with coverage, build, dist smoke check, publint and attw
bun run generate-vectors   # rewrite vectors/ from the generator in scripts/vectors/
bun run freeze-vectors   # once per sync release: freeze every vector case in released-vectors.json
```

## Engine rules no scenario pins

The reference device (`scripts/vectors/scenario-device.ts`), the CLI engine (`apps/cli/src/sync/engine/`) and the OpenJot engine (`apps/openjot/src-tauri/src/sync/engine/`) follow the same rules, and the hostile-relay scenarios pin each rule a relay can reach. These two cannot be reached through a scenario, so they are written here instead (#1554):

- **No de-duplication of waiting or quarantined changes.** Within one storage generation, a change's seq enters the waiting or the quarantined list at most once. A page's seqs strictly ascend, and its cursor is at least its last seq (`validatePullResponse`). The rollback check refuses a page whose first seq is not past the highest seq, and a recheck moves each entry at most once. A new generation, and OpenJot's `pull-too-large` abort, drop every entry whose seq can come again. None of the three implementations checks for a duplicate.
- **The push-side state a new generation drops.** Scenarios have no push steps. Each engine's own tests pin this state: the CLI's `relaySeqs`, `restore`, `batch` and `cleanSincePush` in `apps/cli/src/sync/engine/generation.test.ts`, and OpenJot's seqs, push marks, in-flight batch and `clean_since_push` in `generation_tests.rs`.
