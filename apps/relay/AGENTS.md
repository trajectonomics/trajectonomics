# AGENTS.md: `@trajectonomics/relay`

The sync relay (#462): a pure protocol core over a storage port, and an in-memory store. Read the root [`AGENTS.md`](../../AGENTS.md) first. The spec is [relay ADR 0001](docs/adr/0001-a-pure-protocol-core-over-a-storage-port.md), which builds root ADR 0002 decisions 2–6, 10 and 11 and root ADR 0004 decisions 2, 3 and 10.

- Three layers. `src/core/` is the protocol: routing, every check, every status code, the rate limit, history, deletion and the plan port. `src/memory/` is the storage port over plain maps. The Bun + SQLite adapter (#954) and the Durable Object adapter (#956) are the layers that do HTTP, auth, the clock, randomness and timers.
- `src/core/` and `src/memory/` never import I/O, a clock, randomness, `Bun`, `process`, `node:` or `bun:`. `src/core/purity.test.ts` fails on any of them. Time and randomness come in through `Deps` (`now`, `random`).
- The core is synchronous and returns effects instead of crossing objects. The adapter applies `membership` effects in the same transaction as the call.
- Reuse `@trajectonomics/sync-core`'s public API; never copy its code. Its role rules (`memberOf`, `canWrite`, `isAdministrator`, `takesRightAway`) are exported from `public-spaces.ts`, and `src/core/roles.ts` keeps only the relay's own `isRole`.
- `storage-contract*.ts` and `test-*.ts` are test helpers, not production code. Every storage backend runs `storageContract` in its own test file.
- Biome caps a non-test source file at 100 non-blank lines and a function at complexity 10. Split a file to fit; never disable the rule.
- Done means `bunx turbo run check --filter=@trajectonomics/relay` passes, and the behaviour is proved against the protocol's tests in the change's `## Verification` (root rule 14). A change to the wire shape also re-checks `packages/sync-core`'s `validatePullResponse` and friends.
