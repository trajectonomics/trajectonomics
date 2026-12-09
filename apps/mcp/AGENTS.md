# AGENTS.md: `@trajectonomics/mcp`

The OpenJot MCP server (#957, [ADR 0001](docs/adr/0001-a-remote-reader-mcp-server-hosted-or-self-hosted.md)): a remote, read-only MCP server that joins a synced space as a `reader`, decrypts its records where it runs, and answers chat apps. Read the root [`AGENTS.md`](../../AGENTS.md) first.

- Three layers, like the relay's. `src/core/` is pure: config, token auth, the MCP JSON-RPC dispatch, the HTTP handler, and the record tools. `src/sync/` is the reader client: the relay wire calls, log replay and envelope opening, pull/verify/decrypt/merge, and the store interface. The Bun adapter (`src/bun/`) and the Durable Object adapter (`src/cloudflare/`) only supply env, a store and `fetch`; both serve the one handler from `src/core/handler.ts`.
- `src/core/` and `src/sync/` never import I/O, a clock, randomness, `Bun`, `process`, `node:` or `bun:`. Time and randomness come in through the handler deps (`now`, `random`); `src/core/random.ts` is the one `crypto.getRandomValues` both adapters share.
- Reuse `@trajectonomics/sync-core`'s public API; never copy its code. The reader mirrors the CLI's sync engine (`apps/cli/src/sync/`) in miniature: log first, then pull; verify the signature and the author's writing role before decrypting; merge with `mergeRecords`.
- The server has no push code path. It never writes a change, whatever role it is granted (ADR 0001, decision 3).
- A removal wipes the cache. When the replayed log no longer lists this server, its records and epoch keys are deleted, not merely hidden. Wipes are lazy (next sync; no background poller), so never claim an instant wipe in user-facing copy.
- Key custody (ADR 0001, Consequences): one shared identity pair and one relay token serve every space; the private halves live in env secrets only, never in a store. Do not add per-space or per-person key storage without an ADR — the recorded fix direction is per-person identities minted in each person's object; identity rotation alone only stops future exposure, never un-leaks past epochs.
- `none` mode cannot join or decrypt (ADR 0001, decision 5). The setup endpoint refuses it before any join request; do not add a workaround that borrows the operator's account or keys.
- Biome caps a non-test source file at 100 code lines and a function at complexity 10. Split a file to fit; never disable the rule.
- Done means `bunx turbo run check --filter=@trajectonomics/mcp` passes, and the behaviour is proved against a real relay process in `src/integration.test.ts` (root rule 14): own the space, invite, admit, sync, answer.
