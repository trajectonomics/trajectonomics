# ADR 0011: A client-credentials client for the MCP reader

## Status

Accepted, 2026-12-10 (#957 hosted deployment). It adds a second confidential client beside the sync
canary (ADR 0010), chosen by the owner ("fix the bug and do deployment", 2026-12-10): the hosted
OpenJot MCP server at `mcp.trajectonomics.com` must read synced spaces from the hosted relay in
platform mode, with no person signing in.

## Context

The MCP server (mcp ADR 0001) is a reader sync client: it joins a space as a `reader` and pulls its
envelopes from the relay, decrypting them where it runs. In platform mode the relay accepts only
platform access tokens, which live fifteen minutes (`ACCESS_TOKEN_TTL_SECONDS`). A static
`MCP_RELAY_TOKEN` secret therefore stops working minutes after it is minted, and no person can sit
in front of the hosted server refreshing it. The canary solved the same shape in ADR 0010; this ADR
is that decision applied to the second machine that signs in as itself.

## Decisions

1. **One confidential client, `traj-mcp`.** Its only grant is `client_credentials`. It authenticates
   with `private_key_jwt` (RFC 7523): it signs a short client assertion with an Ed25519 key, and the
   platform checks it against the public key in the client's `jwks`. The migration commits only that
   public key; the private key is the MCP server's secret `MCP_CLIENT_KEY_HEX`. The platform stores
   no client secret, and a database leak gives nobody a way to mint the reader's tokens. As ADR 0010,
   decision 1.
2. **One scope, `sync:mcp`, only for client credentials.** The manifest rule (`MACHINE_SCOPES`)
   refuses it in any client that is public or holds a grant other than `client_credentials`
   (`src/core/client-credential-problems.ts`). The relay resource allows it (`0012`), and the MCP
   client is linked to the relay resource alone, so its tokens carry
   `aud: "https://sync.trajectonomics.com"` and nothing else. The token hook answers `invalid_target`
   unless a `client_credentials` request names exactly one configured resource in its form body, as
   for the canary.
3. **The token's `sub` is the client id, `traj-mcp`, and that is the point.** Better Auth puts the
   client id in `sub` when no user is involved, so the MCP server's account on the relay is
   `traj-mcp` — the account people invite into their spaces as a reader, and the `MCP_ACCOUNT_ID` of
   the hosted server. A Better Auth user id is 32 letters and digits, so no person's id can equal it.
   The relay needs no change: it reads `sub` as the account id, and never sees the scope.
4. **The rest of ADR 0010 holds.** Production keeps `clientPrivileges` closed; the client is seeded
   by a committed migration generated from the manifest (`0013`, `bun run clients:mcp`); it has no
   redirect URI, no refresh token and no consent. A token lives 15 minutes, and the MCP server asks
   for one when the cached one is about to expire.
5. **Rotating the key** is a hand-written `update` of the client's `jwks` in a new migration that
   adds the new key beside the old one, then one that removes the old key (ADR 0010, decision 5).
   Freeze the list behind `0013` first (`CLIENTS_0013` in `scripts/clients-sql.ts` reads the live
   manifest today), or the byte-for-byte test of `0013` fails.

## Consequences

- The MCP server's identity key pair (its reader keys in OpenJot spaces) and this client assertion
  key are separate secrets with separate rotations: revoking the reader in a space wipes its cache
  there (mcp ADR 0001), while disabling this client stops it reaching the relay at all.
- Each token request leaves one `oauthClientAssertion` row, as for the canary; the sweep recorded
  there covers both clients.
- A self-hosted MCP server in platform mode may keep using a static `MCP_RELAY_TOKEN` for a short
  session, or mint its own through this client with its own key pair; the hosted server uses this
  client and no other.
