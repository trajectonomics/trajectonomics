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
2. **One scope, `sync:canary`, only for client credentials.** Being outside Better Auth's
   user-delegated scopes only stops a `client_credentials` grant from asking for `openid`,
   `profile`, `email` or `offline_access`; it does not keep `sync:canary` from a person. What does is
   that no client a person can use lists it: the manifest rule (`MACHINE_SCOPES`) refuses it in any
   client that is public or holds a grant other than `client_credentials`. The relay resource allows it, and
   the canary client is linked to the relay resource alone, so its tokens carry
   `aud: "https://sync.trajectonomics.com"` and nothing else. The token hook answers
   `invalid_target` unless a `client_credentials` request names exactly one configured resource in
   its form body. Better Auth 1.7.28 reads the resource from the body only and treats its own
   userinfo URL as no resource, so without the rule a request with no resource, with the resource
   only in the query string, or with the userinfo URL got a one-hour token outside the client's
   resource link and scope allowlist.
3. **The token's `sub` is the client id.** Better Auth puts the client id in `sub` when no user is
   involved, so the canary's account on the relay is `traj-sync-canary`. A Better Auth user id is
   32 letters and digits, so no person's id can equal it. The relay needs no change.
4. **The rest of ADR 0002 holds.** Production keeps `clientPrivileges` closed; the client is seeded
   by a committed migration generated from the manifest; it has no redirect URI, no refresh token and
   no consent. A token lives 15 minutes, and the canary asks for one each run.
5. **Rotating the key** is a hand-written `update` of the client's `jwks` in a new migration that
   adds the new key beside the old one, then one that removes the old key. Freeze the list behind
   `0011` first (`CLIENTS_0011` in `scripts/clients-sql.ts` reads the live manifest today), or the
   byte-for-byte test of `0011` fails.

## Consequences

- A confidential client linked to a resource can also introspect access tokens issued for that
  audience. No person's client is linked to the relay today; when #1355 or #955 links one, the
  canary's key can introspect those tokens too, so that pull request revisits this.
- Each token request leaves one `oauthClientAssertion` row, and neither Better Auth 1.7.28 nor
  this app removes expired rows: about 105,000 rows a year at one request every five minutes. A
  sweep of rows past `expiresAt` can join the hourly cron when the table matters.
