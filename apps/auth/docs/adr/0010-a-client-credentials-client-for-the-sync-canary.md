# ADR 0010: A client-credentials client for the sync canary

## Status

Accepted, 2026-12-08 (#1384). It adds one confidential client to ADR 0002's first-party clients,
which were all public until now. Chosen by the #1384 thread under the owner's "do it all, do not
ask me to confirm" of 2026-12-08 **(reversible)**: the owner can disable the client
(`disabled = 1`) or remove it with a later migration.

## Context

The hosted relay's canary (relay ADR 0003, layer 7 of root ADR 0008, #1384) is a scheduled Worker that pushes and pulls
through `sync.trajectonomics.com` every five minutes, so it needs a relay token with no person
signing in.
Every client in `src/core/clients.ts` is public and gets its tokens from a person: the device flow,
or the authorization code flow. A person's grant also ends after 90 days (ADR 0002, decision 3),
which would stop the canary.

## Decisions

1. **One confidential client, `traj-sync-canary`.** Its only grant is `client_credentials`. It
   authenticates with `private_key_jwt` (RFC 7523): it signs a short client assertion with an
   Ed25519 key, and the platform checks it against the public key in the client's `jwks`. The
   migration commits only that public key; the private key is the canary Worker's secret
   `CANARY_CLIENT_KEY`. The platform stores no client secret, and a database leak gives nobody a
   way to mint the canary's tokens. Better Auth 1.7.28 checks the assertion's issuer, subject,
   audience (the token endpoint or the issuer), lifetime and signature, and records each `jti` in
   `oauthClientAssertion`, so an assertion works once.
2. **One scope, `sync:canary`, only for client credentials.** It is not a user-delegated scope, so
   no consent page offers it and no person's grant can carry it. The relay resource allows it, and
   the canary client is linked to the relay resource alone, so its tokens carry
   `aud: "https://sync.trajectonomics.com"` and nothing else. The token hook refuses a
   `client_credentials` request that names no resource (`invalid_target`): Better Auth 1.7.28 would
   otherwise issue an opaque one-hour token with no audience.
3. **The token's `sub` is the client id.** Better Auth puts the client id in `sub` when no user is
   involved, so the canary's account on the relay is `traj-sync-canary`. A Better Auth user id is
   32 letters and digits, so no person's id can equal it. The relay needs no change.
4. **The rest of ADR 0002 holds.** Production keeps `clientPrivileges` closed; the client is seeded
   by a committed migration generated from the manifest; it has no redirect URI, no refresh token and
   no consent. A token lives 15 minutes, and the canary asks for one each run. Rotating the key is
   a new migration that adds a second key to `jwks`, then one that removes the old key.
