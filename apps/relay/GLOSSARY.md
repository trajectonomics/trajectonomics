# Glossary: `apps/relay`

- **Generation**: 16 random bytes that a space or an account carries from creation, replaced when its storage is restored, sent as `Sync-Generation` (relay ADR 0001, decision 13).
- **Tombstone**: a space's record that it is gone: `deleted` after an owner's notice, or `lapsed` after a plan ends. The log stays.
- **Exempt change**: a push change whose `cause` the core accepted, so it skips the hourly rate limit (relay ADR 0001, decision 6).
- **Effect**: what the core asks the adapter to do across objects: a `membership` update, a `moved` or `log` notice to live sockets, `closed`, or `subscribe`.
- **Storage port**: the `Storage`, `SpaceStore` and `AccountStore` interfaces in `src/core/ports.ts` that every backend implements and the contract suite tests.
- **Invite**: a space's registered invite: its id, a role (`admin`, `writer` or `reader`), an expiry seven days at most, and the join request waiting on it, if any. An `add` for the requester uses it up; an owner or admin can clear the request, cancel the invite, or let it expire (root ADR 0010, decision 4).
- **None mode**: the self-hosted relay's `RELAY_AUTH=none`: one account (`RELAY_ACCOUNT`, `local` by default), a static bearer token (`RELAY_TOKEN`) compared in constant time, and no token needed on loopback (relay ADR 0001, decision 15).
- **Platform mode**: the self-hosted relay's `RELAY_AUTH=platform`: EdDSA JWTs from `RELAY_ISSUER` for `RELAY_AUDIENCE`, the account being the token's `sub`, against a cached `/jwks` (relay ADR 0001, decision 15).
- **Clean-shutdown record**: `relay.state` in a data directory, `{writes}` as the database's write count was when the server last stopped cleanly. A start refuses a database with fewer writes than the record (root ADR 0002, decision 11).
