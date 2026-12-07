# Glossary: `apps/relay`

- **Generation**: 16 random bytes that a space or an account carries from creation, replaced when its storage is restored, sent as `Sync-Generation` (relay ADR 0001, decision 13).
- **Tombstone**: a space's record that it is gone: `deleted` after an owner's notice, or `lapsed` after a plan ends. The log stays.
- **Exempt change**: a push change whose `cause` the core accepted, so it skips the hourly rate limit (relay ADR 0001, decision 6).
- **Effect**: what the core asks the adapter to do across objects: a `membership` update, a `moved` or `log` notice to live sockets, `closed`, or `subscribe`.
- **Storage port**: the `Storage`, `SpaceStore` and `AccountStore` interfaces in `src/core/ports.ts` that every backend implements and the contract suite tests.
