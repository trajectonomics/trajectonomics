# ADR 0013: The account page issues MCP tokens

## Status

Accepted, 2026-12-12. It resolves the follow-up mcp ADR 0001 recorded ("the MCP account page on the
platform is a follow-up"): a person now issues, replaces and revokes their hosted MCP token on the
account page at platform.trajectonomics.com, beside the Sync panel, instead of asking the operator
to edit the MCP Worker's `MCP_TOKENS` secret by hand.

## Context

The hosted MCP server authenticates callers with per-person bearer tokens. Until now the only way to
get one was the operator writing `accountId=token` into the `MCP_TOKENS` secret and redeploying —
manual, invisible, and with no record a person could check. The account page already proves the
shape for the relay: a session-scoped panel (`Sync`, ADR 0008 §7) that asks another Worker through
a service binding and shows the person only what is theirs.

## Decisions

1. **The account page is a console.** `/account/` becomes a sidebar of its sections (identity,
   sign-in methods, passkeys, connected apps, email updates, consent history, AI-usage
   contributions, Sync, MCP, Activity, download) beside the column that has always held them, in
   the same order. On a phone the sidebar is one wrapping row. The Sync section keeps `id="sync"`;
   MCP and Activity join it as `id="mcp"` and `id="activity"`.
2. **Issuing is session-scoped, and only a hash crosses.** `POST /api/auth/account/mcp` mints an
   opaque `mcp_` token with Web Crypto, sends its SHA-256 hex to the MCP server's
   `/admin/mcp-token` through the `MCP` service binding, and answers the plaintext once, with
   `Cache-Control: no-store`. The platform stores no token and no hash; the MCP server's token
   index (one Durable Object hosted, one SQLite table self-hosted) is the only registry.
3. **One live token per person, 180 days.** Registering a token revokes the one it replaces;
   issuing again is rotation. Every issued token carries its expiry, and the index refuses it
   after, exactly as it refuses a revoked or unknown hash. `DELETE` revokes the live token.
4. **The admin endpoint is gated by one shared secret.** Both Workers hold `MCP_ADMIN_SECRET`
   (≥32 characters, set in Cloudflare, never committed). The MCP server compares it in constant
   time and claims no other authority: it can register and revoke hashes, and read a person's
   token status and events — never their records beyond what a granted space already lets it sync.
   Without the binding or the secret, the panel answers the same unavailable shape as Sync, and
   nothing is issued.
5. **Status and events are the person's to see.** `GET /api/auth/account/mcp` answers token rows
   with the hash stripped (issued, expires, last used, active) and the issuance events. The last
   used mark refreshes at most once per five minutes per token, on either adapter.
6. **Activity is one merged log.** `GET /api/auth/account/activity` merges this Worker's sign-ins,
   app approvals and consent answers with the MCP issuance events, newest first, capped at fifty
   (`src/core/activity.ts`). A source that cannot be read contributes nothing rather than failing
   the log.
7. **Operator tokens keep working.** `MCP_TOKENS` remains the operator's provisioned path, checked
   before issued tokens on both adapters. Issuance from the account page is the person's path; the
   secret list is the break-glass one.

## Consequences

- Deployment gains one secret set in two Workers (`MCP_ADMIN_SECRET`) and one service binding
  (`MCP` → `mcp`) in the auth Worker's `wrangler.jsonc`. The MCP Worker's deploy gains the
  `TokenIndexObject` class (migration `v2`).
- Revoking a token here stops a chat app authenticating immediately. It does not remove the MCP
  server from the person's OpenJot spaces — that remains removing the member in OpenJot, which
  wipes its cached records on the next sync (mcp ADR 0001).
- A leaked token is usable until revoked or expired, like every bearer token; the panel shows when
  it was last used, which is the person's signal to revoke.
- The Sync panel gains its issued identity — the person's sync account id, the relay, and the
  device page — because sync "issuance" for a person is their platform account itself: signing in
  issues it, and connecting a device is the existing device flow.
