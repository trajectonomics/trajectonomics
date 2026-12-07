# @trajectonomics/sync-core

Pure sync cryptography for the sync design in [ADR 0003](../../docs/adr/0003-sync-keys-root-identity-and-space-keys.md): the suite-1 primitives, the account root key and its wraps, identity keys and signed key bundles, record encryption, HPKE envelopes with key commitments, and the test vectors both clients read.

Not published. No I/O, no clock, no randomness: every function that needs bytes takes a `random(n)` source from its caller.

```sh
bun run check   # lint, typecheck, tests with coverage, build, dist smoke check, publint and attw
bun run generate-vectors   # rewrite vectors/ from the generator in scripts/vectors/
bun run freeze-vectors   # once per sync release: freeze every vector case in released-vectors.json
```
