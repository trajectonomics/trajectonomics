# ADR 0002: Sync moves end-to-end encrypted records through spaces

## Status

Proposed, 2026-12-07 (owner, thread "live sync status and E2E design"; issues #462 and #953).
It replaces the "one data key per person" direction in #462's 2026-11-28 comment. It is the
first of seven sync ADRs:

| ADR | Decides |
|---|---|
| 0002 (this) | What a space is, what the relay stores and sees, the wire protocol, the packages, the release order |
| [0003](0003-sync-keys-root-identity-and-space-keys.md) | The keys: account root key, identity keys, space keys, recovery, devices |
| [0004](0004-spaces-are-shared-through-a-signed-membership-log.md) | Sharing: roles, invites, removal, read-only summaries, the MCP server as a reader |
| [0005](0005-emergency-access-a-trusted-contact-and-a-printed-kit.md) | Emergency access: a trusted contact after a waiting period, and a printed kit |
| [0006](0006-the-shared-ledger-both-apps-write-accounts-and-transactions.md) | The shared ledger: the record types OpenJot and OpenRetire both write, and how they merge |
| [0007](0007-sync-threat-model.md) | The threat model: what each attacker can learn or do |
| [0008](0008-sync-is-tested-before-it-takes-money.md) | The tests and the beta stages that come before hosted sync takes money |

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
2. **The relay stores the latest change of each record**, per space, and keeps each change it
   replaces for 30 days (decision 4):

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
4. **A bad writer can be undone.** Field-by-field merging means a mistaken or malicious writer (or
   a buggy build) can delete or overwrite every record in a space with valid changes. Four things
   limit the damage:
   - **The relay keeps history.** Every change it replaces moves to a history table for 30 days
     (configurable when self-hosted), and counts toward the space's size.
   - **An owner or admin can restore** a space to a point in time. Their device fetches the
     history, and pushes the old versions as new changes signed by itself. Each restored field
     gets a clock later than the one it replaces, so the restore wins the merge.
   - **A device holds back a pull that would delete or change many records.** Deleting or
     changing more than 20% of the records the device already holds, or more than 500 of them,
     from one author in one sync is held until the person approves it. New records never count,
     because adding can't destroy anything: "Somchai's phone deleted 5,000 records. Apply?"
     If the person denies it, their device pushes the versions it held as new changes signed by
     itself, as a restore does, so every device ends up with them again. Each restored field gets
     a clock later than the held change's, so the restore wins the merge, and each change's
     `base_seq` is the held change's `seq`. An owner or admin pushes
     them with `cause: "restore"`; anyone else's push may be held in turn. A device that can't
     write keeps its own copy and tells the person to ask an owner to restore. `sync.*` records
     never count toward the hold.
   - **The relay limits each author** to 10,000 changes an hour per space.

   **Three kinds of mass change are deliberate, so they skip the hold and the rate limit:**
   - **A device's first pull of a space**, when it joins or is set up again: it has nothing to
     protect yet.
   - **A re-sign** after a member stops writing (ADR 0004). Each of its changes is pushed with
     `cause`, the number of the log entry that required it. The relay and devices accept the
     exemption only if the record's previous change was authored by the member the entry
     concerns and was signed at a log head older than the entry, and the new change is signed at
     a head no older than the entry and no newer than the log, so one exemption can't be replayed later. Two cases:
     - **After a `remove`, a `set-role` that takes away writing, or the `rotate` after one or
       more `leave`s:** the pusher wrote that entry and is still an owner or admin at the head.
       An entry that starts an epoch, the `rotate` or a `remove` that came first, also concerns
       everyone who left since the previous epoch.
     - **After a `key-change`:** the pusher is the member whose key changed, re-signing their
       own records under the new key, and still holds a writing role. The entry must replace
       the member's signing key: a `key-change` that writes the same keys back opens no
       exemption.
   - **A restore** by an owner or admin. Each change carries `cause: restore`, and every member's
     apps show one notice instead: "Somchai restored the space to 3 December".

   Each device also keeps its own daily copy of its database for 7 days. On OpenJot this is
   separate from Android backup (#579).
5. **The wire protocol is HTTPS with JSON**, binary fields in unpadded base64url, under `/v1`:

   | Call | Does |
   |---|---|
   | `GET /v1/me` | The caller's key bundle (ADR 0003) and the spaces they belong to |
   | `PUT /v1/me/keys` | Replace the key bundle, if its `version` is newer than the stored one (decision 11) |
   | `POST /v1/spaces` | Create a space from its signed genesis entry (ADR 0004) |
   | `GET /v1/spaces/{id}/log?after=` | Membership log entries and the caller's key envelopes |
   | `POST /v1/spaces/{id}/log` | Append one membership entry, if its `prev_hash` is the log's head |
   | `POST /v1/spaces/{id}/pull` | `{cursor, limit}` → `{changes: [{seq, blind_id, epoch, author, log_head, ciphertext, signature, cause?}], cursor, more}`, in `seq` order. A change keeps the `log_head` and `cause` it was pushed with, so devices can check its signature and the exemption too |
   | `POST /v1/spaces/{id}/push` | `{changes: [{blind_id, base_seq, epoch, log_head, ciphertext, signature, cause?}]}` → `{seqs}`, or `409 {stale}`; all or nothing |
   | `DELETE /v1/spaces/{id}` | `{notice}`: deletes the space under the owner's signed notice (ADR 0004, decision 10). The notice is `{space_id, log_head, signature}` in lowercase hex, like a membership entry. The relay accepts it only under the conditions devices check there. Afterwards `GET …/log` answers for one year, and every other call for the space, `POST …/log` included, answers `410` with the notice. After a lapsed space is deleted (decision 10), every call answers `410 {reason: "lapsed"}` |
   | `POST /v1/spaces/{id}/history` | `{since, cursor}` → every replaced change the relay still keeps, which is 30 days of history not counting days the space spent lapsed (decision 10), for a restore (owner and admins only) |
   | `GET /v1/spaces/{id}/live` | WebSocket that sends `{seq}` when the space moves on; the device then pulls |
   | `/v1/invites/…`, `/v1/emergency/…` | ADR 0004 and ADR 0005 |

   A membership entry travels as its own JSON with its byte fields in lowercase hex, because its
   JCS is what is signed and hashed; every other binary field is base64url. A change's
   `log_head` is the 32-byte hash of the log entry it is signed at. Its signature covers its
   `cause` too, so the relay can't add or change one to skip the hold.

   Limits: one ciphertext at least 41 bytes (suite, nonce and tag) and at most 64 KiB, one push at most 500 changes or 4 MiB, a pull page at
   most 1,000 changes. A space's total size is capped by the owner's plan. A breaking change to
   the protocol is `/v2`, and the relay serves both during a migration. Each ciphertext also
   starts with a one-byte suite number (ADR 0003), so the cryptography can change without changing
   the protocol.

   **The pull cursor (2026-12-09, #1554 item 8).** A pull's `cursor` is the seq of the page's last change, or the request's `cursor` when the page is empty. A device refuses any other cursor as `bad-cursor` and changes nothing, because an empty page with a cursor far ahead would otherwise make every later sync look like a rollback. The owner did not decide this. It was recorded for the owner, who can reverse it by dropping the device check; no stored data depends on it.
6. **The relay checks what it can, and devices check everything.**
   - **The relay checks** the platform token, that the caller is a member, that a pusher holds a
     writing role and pushes in the current epoch, that a log entry is signed by someone allowed
     to write it, and every signature.
   - **Devices check all of that again from the signed log**, under ADR 0004's rule: a change is
     valid only if its author holds a writing role at the device's current log head and the
     change verifies under the author's current key.
   - **Devices also check what the relay can't see:** that a record decrypts, that its type and
     id match its `blind_id`, that its clocks are not in the future (ADR 0006), and that it is
     valid.

   A device never trusts the relay's word on who is a member.
7. **Auth follows root ADR 0001 and auth ADR 0001.** `platform` mode accepts audience-bound JWTs for
   `https://sync.trajectonomics.com` (or the self-hoster's own audience), verified against the
   cached `/jwks`. `none` mode has one implicit user and no sharing between accounts: a family
   that wants shared spaces on its own server runs it in `platform` mode.
8. **Packages:**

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
9. **Release order (owner, 2026-12-07):**
   1. **OpenJot on all of one person's phones.** The relay (self-hosted, then hosted), keys and
      recovery, the personal space, and OpenJot's sync-ready tables (#583).
   2. **OpenRetire joins.** `openretire sync` reads and writes the same personal space through the
      shared ledger (ADR 0006).
   3. **Sharing.** Shared household spaces, read-only summary spaces and emergency access
      (ADR 0004, ADR 0005). Guardianship comes after.

   Release 1 already uses spaces, identity keys and the membership log, with one member, so
   releases 2 and 3 migrate nothing.
10. **Billing (owner, 2026-12-07).** Hosted sync is paid and self-hosting is free (#462). There are
    two plans, and each account on a plan gets its own personal space plus any shared spaces
    between them:

    | Plan | Accounts | Monthly price |
    |---|---|---|
    | **Sync** | 2, for a couple | $6, or ฿99 + VAT |
    | **Family** | 5 | $10, or ฿169 + VAT |

    Yearly prices and how a plan's holder adds the other accounts are settled in #956. The space
    owner's plan decides that space's size cap, and a member never pays for someone else's space.
    Founding Member keeps including Sync.

    **A lapsed plan (owner, 2026-12-07).** An account lapses when no plan covers it, as the daily
    reconcile against Polar confirms, never on a webhook alone (#1386): its subscription ended, it
    was removed from a plan, or it has no plan on the day stage 3 of
    [ADR 0008](0008-sync-is-tested-before-it-takes-money.md) starts. Release 1's stages 1 and 2
    check no payment. From stage 3 the relay also refuses a `transfer` to an account no plan
    covers. A lapse applies to every space the account owns:

    - **Writing stops.** The relay refuses ordinary pushes, new spaces, and the log entries that
      give access (`add`, `transfer`, a `set-role` that gives a right).
    - **Taking access away keeps working.** The relay still accepts `remove`, `leave`, `rotate`,
      `key-change` and a `set-role` that takes a right away, with their envelopes, and the pushes
      that meet decision 4's re-sign conditions for one of those entries, with no size cap on them.
      Changing one's own keys (`PUT /v1/me/keys`), cancelling a kit and the owner deleting the
      space keep working too.
    - **Emergency access keeps working** (ADR 0005): requests, Deny, Allow now, release, and a kit
      holder's `add` of their own account as a `reader`.
    - **Reading keeps working until the space is deleted**, which is at least 30 days: pulls and
      history, so a new device can still fetch the records and export them. A device that already
      has them can export at any time. Days spent lapsed don't count toward history's 30 days, so
      a restore after paying again still reaches what it could on day 0.
    - **Paying again before the deletion** restores everything, and nothing is lost.
    - **The owner and the members of each space are emailed** on day 0 and day 23.
    - **The relay deletes the space on day 30 or later**, and only once all of these hold:
      - the reconcile, run again that day, still finds no plan;
      - both emails were sent, the second at least 7 days before;
      - no emergency request is pending, and in the last 30 days none was released or denied and
        no kit was used.

      It deletes the space's records, their history, its log and its envelopes, and keeps only a
      marker with the reason `lapsed`.
    - **Paying again after the deletion** starts a new space with a new id, seeded from a device
      (ADR 0006, decision 7). Its records keep their ids, so a device that held the lapsed space
      joins without decision 7's matching: its copy, edits it never pushed included, merges by id
      instead of being added again. The members of a shared space are invited again.

    Devices keep their full local copies throughout. A device that finds its space gone keeps its
    records and tells the person, unless the owner deleted the space with a signed notice (ADR
    0004, decision 10). It never reads a lapse as the records being deleted.
11. **A relay restored from a backup (amended 2026-12-08, #954; [ADR 0008](0008-sync-is-tested-before-it-takes-money.md)
    asks for this rule).** A relay's storage can come back from an older backup. Its devices then
    hold cursors, `base_seq`s, log entries and a key bundle that are ahead of it. Without a rule,
    their pushes get `409` forever, `seq` numbers are reused, and a shorter space reads as records
    deleted.
    - **Every space and every account on the relay has a generation**: 16 random bytes, written
      when it is created and replaced by new random bytes whenever its storage is restored.
      Every response about a space carries the space's generation in a `Sync-Generation` header,
      in lowercase hex. `GET /v1/me` carries the account's generation in its body.
    - **A restore writes the new generation before the space answers again.** The space is closed
      by a flag kept outside the data being restored, then restored, then given its new
      generation, and only then reopened. So no device reaches restored data under the old
      generation, and restoring can never bring an old generation back. The self-hosted relay
      restores only through `relay restore`, which does this for its whole database. It also
      refuses to start on a database older than the one it last shut down cleanly. The hosted
      relay does the same for each space's object (#956).
    - **A device that sees a new generation for a space:**
      - pulls from `seq` 0;
      - appends again, in order, the log entries it holds that the relay lacks;
      - merges and pushes again every record whose version the relay lacks, with `base_seq` from
        what it just pulled;
      - never reads a record the relay lacks as deleted.

      An entry that came with envelopes needs all of them to be appended again, so a device keeps
      the envelopes of every entry it wrote. The pull is not a first pull: the hold of decision 4
      applies to it.
    - **After a restore the relay holds back each account's key bundle.** `GET /v1/me` answers
      `keys: null` and `keys_held: true` until a device of that account puts a bundle at least as
      new as the stored one. So a new device never gets an older password wrap; it asks the person
      to open Sync on a device they already use first. `PUT /v1/me/keys` takes a bundle whose
      `version` is greater than the stored one, or the same version with the same bytes. A device
      can therefore put back a newer bundle the restore lost, and two devices that raise the
      version at once can't both win.

## Consequences

- #953's ADR list is answered here, as root ADRs, because they bind the relay, the CLI, OpenJot
  and the platform. `apps/relay/docs/adr/` holds only the relay's own later decisions.
- #462's rule "each kind of data has one owner app" is replaced for the shared ledger (ADR
  0006): both apps write accounts and transactions. App-only types keep one writer.
- The relay sees who shares with whom, how many records a space has, how often they change and
  when. ADR 0007 says so, and the privacy page says it in plain words.
- One Durable Object per space serializes every push and log append for that space, which is what
  the `base_seq` and `prev_hash` checks need. A space too busy for one object is not expected for
  a household. The space's object is the authority on its members. Each account's object keeps a
  derived list of that account's spaces. A log append queues an update to each affected account
  object, and a Durable Object alarm retries the update until it is acknowledged. `GET /v1/me`
  can rebuild the list from the space objects. The `live` sockets use WebSocket hibernation, so
  an idle household costs nothing.
- Email (emergency-access requests, kit use; ADR 0005) is sent by the platform, so it works on the
  hosted relay only. A self-hosted relay shows those notices in the person's apps, and an SMTP
  setting for self-hosters is a later addition.
- The account page's Sync card (auth ADR 0008) becomes the status panel: spaces, devices, members,
  and the emergency-access settings.
