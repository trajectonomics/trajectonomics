# ADR 0002: Sync moves end-to-end encrypted records through spaces

## Status

Proposed, 2026-12-07 (owner, thread "live sync status and E2E design"; issues #462 and #953).
It replaces the "one data key per person" direction in #462's 2026-11-28 comment. It is the
first of six sync ADRs:

| ADR | Decides |
|---|---|
| 0002 (this) | What a space is, what the relay stores and sees, the wire protocol, the packages, the release order |
| [0003](0003-sync-keys-root-identity-and-space-keys.md) | The keys: account root key, identity keys, space keys, recovery, devices |
| [0004](0004-spaces-are-shared-through-a-signed-membership-log.md) | Sharing: roles, invites, removal, read-only summaries, the MCP server as a reader |
| [0005](0005-emergency-access-a-trusted-contact-and-a-printed-kit.md) | Emergency access: a trusted contact after a waiting period, and a printed kit |
| [0006](0006-the-shared-ledger-both-apps-write-accounts-and-transactions.md) | The shared ledger: the record types OpenJot and OpenRetire both write, and how they merge |
| [0007](0007-sync-threat-model.md) | The threat model: what each attacker can learn or do |

## Context

The relay was designed for one person who wants their devices to stay in step (#462, #953). The
owner widened it on 2026-12-07:

- **Apps share data.** OpenJot and OpenRetire read and write the same money. A change made in
  OpenRetire shows up in OpenJot, and the reverse. Apps added later join the same way.
- **People share data.** A household shares one budget. Someone shares only a summary with
  their parents or an adviser. A trusted person can get in when the owner can't. Guardianship
  of a child's data comes later, and the design must not block it.
- **We never read the data.** Everything stays end-to-end encrypted.

A design with one key per person can't share part of someone's data with another person without
giving them everything, and changing it later would mean re-keying every user's data. So the
unit of encryption and of sharing is decided now, before any code exists.

## Terms

| Term | Meaning |
|---|---|
| **Account** | A platform sign-in (`sub` from `platform.trajectonomics.com`). It says who someone is and holds no keys. |
| **Space** | The unit of encryption and of sharing: a set of records with one key and one member list. Everyone has a **personal space**. A **shared space** has more than one member. |
| **Record** | One synced object: an account, a transaction, a budget. It has a type, an id and fields. |
| **Change** | One encrypted, signed version of one record, as the relay stores it. |
| **Epoch** | One generation of a space's key. Removing a member starts a new epoch. |
| **Member** | An account (or a server, such as the MCP server) listed in a space's membership log, with a role. |
| **Relay** | The sync server. It stores and forwards changes and can't read them. Hosted at `sync.trajectonomics.com`, or self-hosted. |

## Decision

1. **Every record lives in exactly one space.** A device syncs each space it is a member of. A
   personal space is created when someone first turns on Sync. Both apps on all of that person's
   devices write into it: OpenJot on two phones and OpenRetire on a laptop share one personal
   space.
2. **The relay stores only the latest change of each record**, per space:

   | Column | What it is | Relay can read it? |
   |---|---|---|
   | `space_id` | Random 128-bit id | Yes |
   | `blind_id` | `HMAC-SHA256(index key, type ‖ 0x00 ‖ record id)`, first 16 bytes (ADR 0003) | Yes, but it can't turn it back into a type or an id |
   | `seq` | Per-space counter the relay assigns on each accepted change | Yes |
   | `epoch` | Which space key encrypted it | Yes |
   | `author` | Account id of the signer | Yes |
   | `ciphertext` | The record: type, id, every field with its clock, encrypted (ADR 0003) | **No** |
   | `signature` | Ed25519 over the change, by the author's identity key | Yes (it verifies it) |
   | `received_at`, size | Time and length | Yes |

   A record's type, id, field names, amounts, names and notes are all inside the ciphertext. A
   deleted record stays as a change whose `deleted` field is set, so other devices learn of the
   delete.
3. **A push replaces a record only if the device has seen the latest version.** Each pushed
   change names the `seq` it was based on (`base_seq`, 0 for a new record). If the relay's current
   `seq` for that `blind_id` differs, the relay rejects the whole batch with `409` and the stale
   blind ids. The device pulls, merges field by field (ADR 0006) and pushes again. So the stored
   change is always a merge of every earlier one, and a new device rebuilds a space by pulling
   from `seq` 0: the table is its own snapshot, and no separate compaction exists.
4. **The wire protocol is HTTPS with JSON**, binary fields in unpadded base64url, under `/v1`:

   | Call | Does |
   |---|---|
   | `GET /v1/me` | The caller's key bundle (ADR 0003) and the spaces they belong to |
   | `PUT /v1/me/keys` | Replace the key bundle, if its `version` matches |
   | `POST /v1/spaces` | Create a space from its signed genesis entry (ADR 0004) |
   | `GET /v1/spaces/{id}/log?after=` | Membership log entries and the caller's key envelopes |
   | `POST /v1/spaces/{id}/log` | Append one membership entry, if its `prev_hash` is the log's head |
   | `POST /v1/spaces/{id}/pull` | `{cursor, limit}` → `{changes, cursor, more}`, in `seq` order |
   | `POST /v1/spaces/{id}/push` | `{changes: [{blind_id, base_seq, epoch, ciphertext, signature}]}` → `{seqs}`, or `409 {stale}`; all or nothing |
   | `GET /v1/spaces/{id}/live` | WebSocket that sends `{seq}` when the space moves on; the device then pulls |
   | `/v1/invites/…`, `/v1/emergency/…` | ADR 0004 and ADR 0005 |

   Limits: one ciphertext at most 64 KiB, one push at most 500 changes or 4 MiB, a pull page at
   most 1,000 changes. A space's total size is capped by the owner's plan. A breaking change to
   the protocol is `/v2`, and the relay serves both during a migration. Each ciphertext also
   starts with a one-byte suite number (ADR 0003), so the cryptography can change without changing
   the protocol.
5. **The relay checks what it can, and devices check everything.** The relay checks the platform
   token, that the caller is a member, that a pusher has the writer role in the epoch they pushed,
   that a log entry is signed by an admin, and every signature. Devices check all of that again
   from the signed log, and also check what the relay can't see: that a record decrypts, that its
   type and id match its `blind_id`, and that it is valid (ADR 0006). A device never trusts the
   relay's word on who is a member.
6. **Auth follows root ADR 0001 and auth ADR 0001.** `platform` mode accepts audience-bound JWTs for
   `https://sync.trajectonomics.com` (or the self-hoster's own audience), verified against the
   cached `/jwks`. `none` mode has one implicit user and no sharing between accounts: a family
   that wants shared spaces on its own server runs it in `platform` mode.
7. **Packages:**

   | Package | Language | Holds |
   |---|---|---|
   | `packages/sync-core` | TypeScript, pure | Wire types, the crypto suite, envelopes, the hybrid logical clock, field merge, membership-log checks, the shared-ledger types and their validation, and the **test vectors** |
   | `apps/relay` | TypeScript | A pure request handler over a storage port, and two adapters: `cloudflare` (a Worker and one Durable Object per space with SQLite storage; one per account for the key bundle and space list) and `bun` (Bun + SQLite, the Docker image) |
   | OpenJot's `src-tauri/src/sync/` | Rust | The OpenJot client: the same suite, envelopes, clock, merge and log checks, and the mapper between OpenJot's tables and the shared ledger |
   | `apps/cli` | TypeScript | `openretire sync`, using `packages/sync-core` |

   TypeScript and Rust don't share code; they share **test vectors**: JSON files in
   `packages/sync-core/vectors/` that both test suites read (key derivation, sealing, record
   encryption, signatures, blind ids, merges, membership logs, mapper round trips). A change to
   either side that breaks a vector fails its check. Everything is AGPL-3.0-only (rule 13). R2 is
   not needed until attachments exist.
8. **Release order (owner, 2026-12-07):**
   1. **OpenJot on all of one person's phones.** The relay (self-hosted, then hosted), keys and
      recovery, the personal space, and OpenJot's sync-ready tables (#583).
   2. **OpenRetire joins.** `openretire sync` reads and writes the same personal space through the
      shared ledger (ADR 0006).
   3. **Sharing.** Shared household spaces, read-only summary spaces and emergency access
      (ADR 0004, ADR 0005). Guardianship comes after.

   Release 1 already uses spaces, identity keys and the membership log, with one member, so
   releases 2 and 3 migrate nothing.
9. **Billing (owner, 2026-12-07).** Hosted sync is paid and self-hosting is free (#462). Families get
   a **separate Family plan** for several accounts, each with their own personal space and any
   shared spaces between them. Its price and size are the owner's to set (#956). The space's
   owner's plan decides the space's size cap; a member never pays for someone else's space.

## Consequences

- #953's ADR list is answered here, as root ADRs, because they bind the relay, the CLI, OpenJot
  and the platform. `apps/relay/docs/adr/` holds only the relay's own later decisions.
- #462's rule "each kind of data has one owner app" is replaced for the shared ledger (ADR
  0006): both apps write accounts and transactions. App-only types keep one writer.
- The relay sees who shares with whom, how many records a space has, how often they change and
  when. ADR 0007 says so, and the privacy page says it in plain words.
- One Durable Object per space serializes every push and log append for that space, which is what
  the `base_seq` and `prev_hash` checks need. A space too busy for one object is not expected for
  a household.
- The account page's Sync card (auth ADR 0008) becomes the status panel: spaces, devices, members,
  and the emergency-access settings.
