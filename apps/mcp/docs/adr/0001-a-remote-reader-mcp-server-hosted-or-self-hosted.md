# ADR 0001: A remote reader MCP server, hosted by us or self-hosted

## Status

Accepted, 2026-12-09 (owner choices in thread "OpenJot MCP or API": remote transport, hosted
first and self-hostable, full space as reader).

## Context

OpenJot data lives on the phone and syncs as end-to-end encrypted records through the relay
(root ADR 0002), which cannot read them. Root ADR 0004, decision 7 already settles the MCP
shape: the MCP server is a member like a person, with its own identity keys, joining one space
as a `reader` through the invite flow; revoking it is `remove`, which starts a new epoch.
Issue #957 scopes the same server for `traj`. The owner asked whether OpenJot needs an API as
well, or an MCP alone suffices.

## Decision

1. **MCP alone. No new network API.** The relay protocol is the network API the MCP consumes:
   the MCP is a sync client that pulls encrypted changes and decrypts them where it runs. A
   public REST API that returned decrypted records would need a server holding the reader key
   somewhere other than the MCP itself, and would break the zero-knowledge relay for no gain.
   Inside the server, a small read-only query layer over the decrypted records is the code
   API; the MCP tools are a thin transport over it, and a later LINE bot or web page reuses
   the same layer as a reader client of its own.
2. **Remote transport, one handler, two hosts.** `POST /mcp` answers MCP JSON-RPC
   (stateless: `initialize`, `ping`, `tools/list`, `tools/call`). The same fetch handler runs
   hosted by us (a Worker with one Durable Object per person at `mcp.trajectonomics.com`) and
   self-hosted (Bun + SQLite, `bun run start`). Chat apps connect over HTTPS to either.
3. **Full space as reader.** The grant the setup flows offer is the person's full personal or
   household space, admitted as `reader` with full history. The server never writes: there is
   no push code path, whatever role it is granted. A summary-space grant (ADR 0004, decision
   6) remains a later setup choice; the reader sync is space-kind agnostic.
4. **Setup is the ordinary invite.** The person creates a reader invite in OpenJot and posts
   the link to `POST /setup/invite` with their MCP bearer token. The server makes the join
   request as its own account; the person approves it in OpenJot, checking the card name and
   safety code the response returns. The link's relay must equal the configured relay.
5. **The relay can be ours or theirs, in platform mode.** `MCP_RELAY_URL` names any relay:
   the hosted `sync.trajectonomics.com` or a self-hosted one. `MCP_RELAY_AUTH` mirrors the
   relay's two modes (auth ADR 0001). In `none` mode the relay has one account, and a join
   must come from the invitee account, so the setup is refused and the relay serves only its
   own account's envelopes: a distinct reader can never decrypt there. That is the relay's
   documented single-account limit (root ADR 0010, deferred list), not a missing feature:
   a self-hosted relay the MCP reads runs in `platform` mode, with free accounts.
6. **Sync on each call.** Before answering a tool, the server advances the space's log
   (verifying every entry and opening its envelopes), then pulls, verifies each author's
   signature and writing role, decrypts, and merges. A removal is detected from the log and
   wipes the cached records and keys at once. Sync is the price of every answer; there is no
   background poller in v1.
7. **What it sends to the platform: nothing of its own.** The MCP server sends no analytics
   and holds no platform account data beyond presenting its relay token. What it holds, and
   where, is stated plainly on `/platform/` (root ADR 0001): a hosted instance keeps the
   decrypted records it answers from, per person, until the person removes it in OpenJot.

## Consequences

- `apps/mcp` is a new app server under root ADR 0001 decision 3: open source, self-hostable,
  two auth modes, no third issuer. Its identity keys are env secrets (`bun run keygen` mints
  a pair); the hosted worker's are `wrangler secret put` values, set at first deploy.
- The first deploy is manual until the secrets and the MCP platform account exist; the sync
  relay needed no code change, because a reader member is what the protocol already allows.
- Granting and revoking from the CLI (#957's scope) stays with `traj` for OpenRetire
  ledgers. For OpenJot, granting is the invite in the app and revoking is removing the
  member there; the MCP account page on the platform is a follow-up.
- The `none`-mode refusal is surfaced, never silent: setup answers
  `join-unsupported-in-none-mode`, and a space admitted under platform mode whose relay is
  later flipped to `none` syncs its log but decrypts nothing, which the `spaces` tool
  reports as problems.
- Key custody is the hosted design's weakest point (review finding, 2026-12-09): one
  identity keypair and one relay token serve every admitted space, and each person's cache
  holds decrypted records and epoch keys as plain JSON in Durable Object storage. Leaking
  the Worker's env secrets (identity and relay token together) lets the holder pull and
  open every space the MCP is a member of; a Cloudflare-account compromise reads every
  cache directly. Customers cannot cross into each other's data (token to own object to
  own grants), so this is operator trust with a fleet-wide blast radius, not a user-facing
  hole. Fixes in increasing strength: rotate the shared identity (next bullet); keep the
  secrets where operators cannot dump them (still one identity); or give each person's
  object its own identity keypair, minted in the object, so a leak is one person. The last
  is the real fix and wants its own ADR before any code.
- Identity rotation is possible but limited: mint a new pair, have each owner admit the new
  identity and remove the old member (the removal rotates the epoch, sealing fresh keys to
  the new identity). That stops future exposure; epoch keys already sealed to the old
  private key stay openable by whoever leaked it, so rotation after a leak does not
  un-leak past epochs, and already-synced records must be treated as exposed. Bearer-token
  rotation is per person and immediate (`MCP_TOKENS`), but manual in v1.
- Cache wipes are lazy: removal and deletion are detected on the next sync (decision 6 has
  no background poller), so a removed server that is never called again keeps its last
  cache until it is called or its object is deleted. Accepted for v1; a periodic sweep is
  the follow-up if it matters.

## Addendum, 2026-12-12: the platform account page issues the tokens

The follow-up recorded above ("the MCP account page on the platform is a follow-up") landed as
auth ADR 0013. The account page's MCP panel issues a person's token by registering only its
SHA-256 hash at this server's `/admin/mcp-token`, gated by the shared `MCP_ADMIN_SECRET` held by
both Workers. Registration revokes the person's previous token, every issued token expires, and
the index keeps the issuance events the panel's Activity log shows. Operator-provisioned
`MCP_TOKENS` remain, checked first. This closes the manual-secret step for hosted users; it
changes nothing about key custody above — the reader identity pair is still shared per server,
and per-person identity keys still want their own ADR.
