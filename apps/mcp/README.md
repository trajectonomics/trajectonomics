# OpenJot MCP server

A read-only MCP server for OpenJot, over the internet: chat apps connect to it, and it answers
from the records of a synced space it was invited into as a reader. It is one of the platform's
app servers (root ADR 0001): open source, self-hostable, and hosted by us at
`mcp.trajectonomics.com`. The design is
[ADR 0001](docs/adr/0001-a-remote-reader-mcp-server-hosted-or-self-hosted.md).

## How it fits

```text
OpenJot phone ──encrypted envelopes──▶ Relay (ours or yours) ──cannot read them
                                              ▲
MCP server ──pulls, verifies the log, decrypts with the reader key it was given
     │
     └── POST /mcp (read-only tools) ──▶ chat app
```

There is no separate API to build or run. The relay protocol is the network API; this server
is a reader sync client on it. It never writes a change.

## Tools

| Tool | Answers |
| --- | --- |
| `spaces` | The granted spaces, sync state and problems. Call first. |
| `wallet_balances` | Every wallet and card balance from the legs, pockets rolled into their parent. |
| `spending_by_category` | Spending and income totals by category, optionally one month (`YYYY-MM`). |
| `monthly_totals` | Income, expenses and net per month and currency. |
| `search_transactions` | Transactions by memo, payee, category or wallet word, and month. |
| `get_transaction` | One transaction by id, every leg resolved to names. |

Amounts are decimal strings in each record's currency (debit positive in the legs; tool totals
are positive). The server syncs the space before every tool call, so answers are as fresh as
the phone's last sync.

## Setup (the person's side)

0. **Issue your token.** On the platform account page (platform.trajectonomics.com/account/#mcp),
   the MCP panel issues one the moment you ask: it registers only the token's hash with this
   server, and shows you the token once to copy into your chat app. Replacing and revoking are
   the same panel. (The operator path below — `MCP_TOKENS` — still works and is checked first.)
1. In OpenJot, create a reader invite for the space that holds your records (full history).
2. Give the invite link to this server: `POST /setup/invite` with your MCP bearer token and
   `{ "link": "..." }`. The response returns the card name and safety code to expect.
3. Approve the join request in OpenJot, checking they match. The server then syncs on its
   next tool call.
4. To revoke, remove this server's account from the space in OpenJot. Removal starts a new
   epoch; the server detects it from the log and wipes its cached records and keys.

## Privacy, in plain words

When you invite this server, it can read that space. Hosted by us, the decrypted records it
answers from sit on our server, per person, until you remove it. Self-hosted, they sit on
yours. The server sends nothing to the platform of its own: no analytics, no records anywhere
else. See the platform page at trajectonomics.com/platform/.

## Self-hosting

Mint a reader identity, then run the server:

```bash
bun run keygen          # prints MCP_IDENTITY_* env lines; keep them secret
bun run start           # serves on MCP_HOST:MCP_PORT (default 127.0.0.1:8788)
```

| Variable | Default | Meaning |
| --- | --- | --- |
| `MCP_RELAY_URL` | required | The relay to read from: `https://sync.trajectonomics.com`, or your own relay's origin. |
| `MCP_RELAY_AUTH` | `platform` | `platform` or `none`, as the relay's mode (auth ADR 0001). |
| `MCP_RELAY_TOKEN` | required in platform mode with no client key | A static platform token for the MCP account; it dies in fifteen minutes, so it serves only a short session. A server that runs longer mints its own (next rows). |
| `MCP_CLIENT_KEY_HEX`, `MCP_CLIENT_KID` | required in platform mode with no static token | The machine client's Ed25519 seed (secret) and key id: the server signs a client assertion with it and mints fifteen-minute relay tokens itself (auth ADR 0012). |
| `MCP_TOKEN_ENDPOINT` | `https://platform.trajectonomics.com/api/auth/oauth2/token` | Where the machine client mints its relay tokens. |
| `MCP_ACCOUNT_ID` | required | This server's own account id — the one people invite as a reader. |
| `MCP_IDENTITY_X25519_HEX`, `MCP_IDENTITY_ED25519_SEED_HEX` | required | The reader identity keys (`bun run keygen`). |
| `MCP_TOKENS` | required | `accountId=token,...` — one bearer token per person, at least 32 characters each. |
| `MCP_GRANTS` | empty | `accountId=spaceId,...;...` — grants provisioned by the operator instead of the setup endpoint. |
| `MCP_ADMIN_SECRET` | unset | The shared secret the platform presents to `/admin/mcp-token` (register/revoke/status for issued tokens, auth ADR 0013). At least 32 characters; the same value as the auth Worker's secret. Unset refuses the admin routes; issued tokens then cannot be registered. |
| `MCP_DATA` | `./data` | Bun adapter only: where grants and cached states live (`mcp.sqlite`). |
| `MCP_HOST`, `MCP_PORT` | `127.0.0.1`, `8788` | Bun adapter only: where to listen. `0` picks a free port. |

Two limits worth knowing before you self-host:

- **The relay must run in `platform` mode for this server to read it.** A `none`-mode relay
  has one account; a join must come from the invitee account, and the relay serves only its
  own account's envelopes, so a distinct reader can never join or decrypt there. Accounts are
  free; a self-hosted relay in platform mode uses the same free accounts.
- **The relay must be reachable from wherever this server runs.** A hosted MCP cannot reach
  a relay on your home network; run this server next to that relay, or use the hosted relay.

## Development

```bash
bun run check   # lint, typecheck, tests (including the real-relay integration test), Worker dry-run build
bun run dev     # not a script: `bun run start` serves locally; `bunx wrangler dev` serves the Worker
```
