# ADR 0010: Sharing on the wire: invites, the ledger space and summary records

## Status

Accepted, 2026-12-09, by the #1357 thread under the owner's instruction of 2026-12-08 ("do it all,
do not ask me to confirm, finish this work"). It builds
[ADR 0004](0004-spaces-are-shared-through-a-signed-membership-log.md) and fixes what that ADR
leaves to the implementation: the bytes of an invite, the relay's invite routes, which space holds
a ledger once it is shared, and the fields of the records sharing adds. Choices marked
**(reversible)** were made without the owner and are listed on #1357 so the owner can undo them.

## Context

ADR 0004 decides the roles, the membership log and its eight kinds, the invite's secret, HMAC and
card, and the read-only summary space. Both clients already replay every kind of entry, but they
write only `genesis`, sync one space, and know nothing of invites. Before two apps and a relay can
share a household, they must agree on byte layouts, routes and record fields that ADR 0004 does not
spell out.

## Decision

1. **The invite secret and id.** The secret is 32 random bytes. `invite_id` is the first 16 bytes
   of `SHA-256(invite id label ‖ secret)`, written as 32 lowercase hex characters on the wire, like
   `space_id`.
2. **The link** is `https://trajectonomics.com/join#s=<space_id>&g=<genesis>&a=<inviter>&k=<secret>`,
   and adds `&r=<relay>` when the inviter's relay is not `https://sync.trajectonomics.com`
   **(reversible)**.
   - `s` is the space id, exactly 32 lowercase hex characters. `g` is the base64url (no padding) of
     the SHA-256 entry hash of the space's `genesis`. `a` is the inviter's account id and `r` the
     relay origin, each percent-encoded with `encodeURIComponent` and decoded exactly once; the
     encoded text must be exactly what `encodeURIComponent` writes, so a link has one spelling. `k` is
     the base64url of the secret.
   - A parser takes the whole link or the fragment alone, ignores anything before `#`, and requires
     each key once with no other key, in any order. `k` and `g` must decode to exactly 32 bytes and
     re-encode to the same text. `r` must be a bare origin equal to its own canonical form: `https`
     with a lowercase host and no default port, or `http` to `127.0.0.1`, `localhost` or `[::1]` with
     an explicit port; no path, query, user info or trailing slash; never the default relay written
     out.
   - **A device joins only through its own relay** in this release: when the link's relay (`r`, or
     the default) is not the relay the device syncs with, it refuses and names both, and sends
     nothing. Its sign-in token never goes to a relay named by a link.
   - **`g` and `a` close the invitee's side.** The HMAC proves the invitee's keys to the inviter, but
     nothing in ADR 0004 proves the space to the invitee: a relay could serve a log it made, or a
     fork signed by a removed admin, with an `add` for the invitee, and collect what they write. The
     invitee's device accepts a log only when its first entry's hash is `g` and the `add` that names
     its account and keys was written by `a`. The genesis signs the space id and the owner's keys,
     and every later entry chains to it.
   - **The invitee confirms before anything goes in.** Once its `add` replays, the device shows the
     space's name, who added it with their safety code, and the role, and writes nothing to the
     space, and switches no ledger, until the person confirms.
   - The fragment never reaches a server. The page at `/join` must not run a script that reads
     `location.hash` or sends the URL anywhere.
3. **The join request** is `{account_id, public_keys: {x25519, ed25519}, mac, card}`:
   - The binding bytes are `space_id (16) ‖ invite_id (16) ‖ u16be-prefixed account_id ‖ x25519
     public (32) ‖ ed25519 public (32)`. ADR 0004 names the account, its keys and the space;
     `invite_id` is added so a request can't be moved to another invite of the same space.
   - `mac` is base64url of `HMAC-SHA256(HKDF-SHA256(ikm = secret, salt = empty, info = invite mac
     label, 32), binding bytes)`, compared in constant time.
   - `card` is base64url of `seal(key = HKDF-SHA256(secret, empty salt, invite card label, 32),
     plaintext, aad = 0x01 ‖ invite card label ‖ binding bytes)`, the suite-1 framing of ADR 0003
     (`0x01 ‖ nonce ‖ XChaCha20-Poly1305 output`). The AAD binds the card to the account and keys,
     so a relay can't pair one request's card with another's keys.
   - The card's plaintext is the JCS of `{"name": <name>, "v": 1}`. A **name** is NFC-normalised,
     has no leading or trailing white space, has no character of the Unicode categories `Cc`, `Cf`
     (which holds the bidirectional overrides and zero-width joiners), `Cs`, `Co`, `Zl` or `Zp`, and
     is 1 to 64 code points. A sealed card is at most 384 bytes. The name rule is pinned to Unicode
     16.0.0, the common floor both implementations satisfy rather than either one's exact tables:
     Bun 1.4.4 reports Unicode 17.0, `unicode-normalization` 0.1.26 reports 18.0.0 for NFC and
     `regex-syntax` 0.8.12 reports 16.0.0 for the categories, and the `Cc`, `Cf`, `Cs`, `Co`, `Zl`
     and `Zp` sets are identical in 16.0.0, 17.0.0 and 18.0.0, and the canonical NFC decompositions
     are identical across those versions too (2,081 entries; 16.0.0 added 20, which is why it is the
     NFC floor). On any upgrade of Bun, `unicode-normalization` or `regex-syntax`, re-check that the
     forbidden sets and the NFC composition data are unchanged against that verified set
     (`DerivedGeneralCategory` and `UnicodeData` decompositions); if either changed, update this pin
     and both test vectors together. The probes catch only downward drift: U+13439 (`Cf` from 15.0)
     below 15.0, and the U+105D2 U+0307 pair (composing to U+105C9 from 16.0.0) below 16.0.0; nothing
     catches an upward drift, so the re-check is the guard there.
   - **The approving device trusts only itself.** It takes the role and `history` from its own
     `sync.invite` record (decision 6), never from the relay, so a relay can't raise the role it was
     asked for. It refuses a request when that record is gone or its `expires_at` has passed by the
     device's own clock, whatever the relay lists, because the relay can't check either.
   - The approval screen always shows the card's name beside the requester's safety code, and for
     `admin` the person must confirm that the code matches what the invitee reads out (ADR 0004,
     decision 5). A name is a claim; the safety code is the identity.
4. **The relay's invite routes** live under the space, so the hosted relay routes them to the
   space's Durable Object like every other space call **(reversible)**. They replace relay ADR
   0001's `/v1/invites/…` placeholder.

   | Call | Who | Does |
   |---|---|---|
   | `POST /v1/spaces/{id}/invites` `{invite_id, role, expires_at}` | Owner or admin at the head; owner only for `admin` | Registers an invite. `role` is `admin`, `writer` or `reader` (`emergency` waits for #1358). The relay stores `min(expires_at, now + 7 days)` and answers `{invite_id, expires_at}`. An `expires_at` not after now is `400`; a used id is `409 invite-exists`; a 21st open invite is `409 too-many-invites` |
   | `GET /v1/spaces/{id}/invites` | Owner or admin | `{invites: [{invite_id, role, expires_at, created_by, request}]}`, unexpired only. `request` is `null` or the join request with `received_at` |
   | `DELETE /v1/spaces/{id}/invites/{invite_id}` | Owner or admin | Declines or cancels: `{deleted: true}`, `404` when there is none |
   | `POST /v1/spaces/{id}/invites/{invite_id}/join` | Any signed-in caller | Stores the join request: `{status: "pending"}`. An unknown or expired invite is `404`, so the route says nothing about a space to someone without a live invite id. `account_id` must be the caller (`403`); a member gets `409 already-member`; a second request is `409 invite-used`, except the same caller sending the same body again, which answers as the first did |
   | `GET /v1/spaces/{id}/invites/{invite_id}/join` | The caller who sent the request | `{status: "pending"}` while it waits, `404` otherwise |
   | `DELETE /v1/spaces/{id}/invites/{invite_id}/join` | Owner or admin | Clears a pending request and keeps the invite, so another can be sent: `{deleted: true}`. A device does this for a request whose MAC or card fails, so a junk request can't use up the invite |

   - **An invite is used once.** When an `add` entry for an account is appended, the relay deletes
     every invite of that space whose request names that account. `maintain` deletes expired
     invites with their requests.
   - The join route is the only space route a non-member may call. Every other route keeps relay
     ADR 0001's `404` for a caller who was never a member.
   - **The invitee learns the answer by reading.** Once added, the invitee is named in an `add`
     entry, so `GET …/log` answers it. While it waits, `GET …/join` answers `pending`; when that
     route answers `404` and the log still does not, the invite was declined or expired.
5. **Writing entries** is one pure function in each client's core, `authorEntry` in sync-core and
   its Rust twin, from the replayed state, the author's identity, the kind, the body and the epoch
   keys the author holds:
   - It first runs the kind's rule without a signature (`checkDraft`) and refuses an entry the log
     would refuse, with the replay's problem code. After signing, it runs the entry through the
     replay's own one-entry check, and refuses rather than return an entry the log would refuse.
   - **An entry that starts an epoch** draws a new 32-byte space key, keeps the space's index key
     (one per space for its life, ADR 0003), signs the new epoch's `key_commit`, and seals the new
     epoch's space key and index key to **every member of the state the entry leaves**: the member a
     `from-now` `add` brings in, and `emergency` members, whose envelopes the relay holds until #1358
     releases them.
   - `add` with `history: all` seals every epoch so far to the new member. It fails with
     `missing-epoch-key` when the author's device lacks an epoch's keys, so an invite's `history` is
     `all` only when the inviting account holds every epoch's keys, and `from-now` otherwise.
     Only an entry that seals needs epoch keys: a `leave`, a `transfer` or a `set-role` that takes
     nothing away needs none, so a member can leave before its device has the newest envelope.
   - **`key-change` is not written yet.** It needs identity-key rotation (decision 9), and sealing
     only the current epoch would leave a member who joined with `history: all` unable to open the
     older epochs under the new key. The rotation issue decides which epochs it seals.
   - Random bytes are drawn in a fixed order: the new space key (32 bytes) first, then one 32-byte
     draw per envelope (HPKE's `ekm`, ADR 0003), recipients in bytewise UTF-8 order of account id
     (`compareUtf8`, the order `envelopes_hash` sorts by) and each recipient's epochs in ascending
     order. The vectors pin the output, so the Rust client must write the same bytes.
   - The writing device then re-signs as ADR 0004 decision 3 says: after a `remove`, a `set-role`
     that takes writing away, and a `rotate` (for the members who left), it re-encrypts under the
     new epoch, and signs with its own key and `cause` = the entry's `n`, the latest change of
     every record the person authored. The re-sign's nonces are random and not in the vectors.
6. **The records sharing adds.** Each is an ordinary record, encrypted under its space's key.

   | Type | Id | Space | Fields |
   |---|---|---|---|
   | `sync.space` | `space` | The shared space | `name` (a name, decision 3), `kind` (`household` or `summary`), and for a summary space `summaries`: the switched-on types, each once (empty when every one is off), from `openjot.month-summary` and `openretire.plan-summary` |
   | `sync.card` | The member's account id | The shared space | `name` |
   | `sync.invite` | `invite_id` | The inviter's personal space | `space_id`, `secret` (base64url), `role`, `history` (`all` or `from-now`), `expires_at` (integer ms) |
   | `sync.joined` | The space id | The person's personal space | `genesis` (base64url of its genesis entry hash), `inviter` (the account whose `add` brought this account in, or this account for a space it created), `kind` (`household` or `summary`) |
   | `sync.ledger` | `ledger` | The person's personal space | `space_id` and `genesis` (base64url of its genesis entry hash): the household space that holds this account's ledger |
   | `openjot.month-summary` | `YYYY-MM` | A summary space | `month` (equal to the id), `currency` (ISO 4217), `income` and `spending` (amounts in that currency, ADR 0006's format), `categories`: at most 50 `[name, amount]` pairs, each name once, largest first and equal amounts in UTF-8 order of name |
   | `openretire.plan-summary` | `plan` | A summary space | `as_of` (`YYYY-MM-DD`), `currency`, `net_worth`, and optionally `stop_work` (`YYYY-MM-DD`) and `safety_net_months` (a non-negative decimal string with at most two fraction digits) |

   - The space's creator writes `sync.space` and its own `sync.card`. The device that approves a
     join writes the new member's `sync.card` from the card it checked, so a reader, who can't
     write, still has a name. A member who can write may rewrite their own card.
   - A `sync.invite` record is deleted when its invite is used, declined, cancelled or expired.
   - **The person's spaces are the ones they confirmed.** A device syncs its personal space and each
     space a `sync.joined` record names, and checks that space's log first: its first entry must
     hash to `genesis`, and the `add` that names this account must be `inviter`'s (or the log's
     `genesis` this account's own). A space that `GET /v1/me` lists without a `sync.joined` record
     is one the person hasn't confirmed: the device that asked to join offers it for confirmation
     (decision 2), and every other device leaves it alone. So a relay can't slip a space it made
     onto someone's other devices. The record is written on confirmation or creation, and deleted
     when the person leaves, is removed or the space is deleted.
   - A summary type that is not in `summaries` is never written to that space, and switching it off
     deletes the space's records of that type.
   - The apps invite a household's members as `writer` or `admin`, and a summary space's as
     `reader` **(reversible)**.
7. **One ledger space per account (reversible).** An account's ledger syncs with exactly one space:
   its personal space, or the household space that its `sync.ledger` record names. Only an account
   that can write there (`owner`, `admin`, `writer`) moves its ledger to a household; a `reader` of
   a household lists it as shared with them and keeps its ledger where it is.
   - **Creating a household** makes a new space (the `genesis` is this account's), writes
     `sync.space` and the creator's `sync.card`, seeds every ledger record into it with the
     `sync.seed` marker (ADR 0006, decision 7), and only then writes `sync.ledger` in the personal
     space. Writing the pointer last means the person's other devices switch only to a seeded space.
   - **Joining a household** switches the joiner's ledger to it after the person confirms (decision
     2). OpenJot uploads the records already on the phone, as "Add this phone" does; a record type
     the household holds once under a fixed id keeps the household's copy. OpenRetire joins only
     with an empty ledger and refuses otherwise **(reversible)**: matching accounts on a ledger that
     has rows is a follow-up issue.
   - **A device that finds a new `sync.ledger`** in its personal space switches only after replaying
     that space's log, whose first entry must hash to the pointer's `genesis` and which must hold an
     `add` or `genesis` for this account. It then merges by record id: the records came from the same
     person's ledger, so their ids match. If two devices of one account write different pointers,
     the later write wins, and the other household keeps its data and stays listed.
   - **Leaving, removal and deletion** switch the ledger back: the device deletes its account's
     `sync.ledger` if it names that space, keeps its local ledger (ADR 0004, decision 4), and pushes
     every row to the personal space again.
   - **A ledger space that can't be read** (gone without a valid notice, or refusing this device
     without a log entry that explains it) leaves the pointer and the local ledger as they are, and
     the app shows a warning that stays until it can sync again.
   - A household holds the whole ledger of each member who joins it. Keeping some accounts private
     inside a household is not part of this release.
8. **Summary spaces** are spaces of kind `summary`. Their owner's apps write the switched-on summary
   records on each sync, OpenJot for the last 12 months and OpenRetire one `plan` record.
   Invites to a summary space offer `reader`, and a reader's apps list what each summary space
   shared with them holds.
9. **Deferred**, each to its own issue:
   - identity-key rotation, which neither client has yet, and with it writing `key-change`, the
     "safety code changed" prompt and the member's own re-sign;
   - the account page's spaces and members, which need a relay call the account page can make;
   - several accounts on a self-hosted relay in `none` mode, which has one account and so can't
     share;
   - the `/join` page on the Site;
   - OpenRetire joining a household with a non-empty ledger;
   - the MCP server as a reader, which waits for the MCP server.

## Consequences

- sync-core gains the invite, link, authoring and record-field functions and their vectors, and
  OpenJot's Rust core passes the same vectors before either app ships sharing.
- The relay gains one table of invites per space, with a migration for SQLite and for the Durable
  Object.
- Both clients keep a sync state per space instead of one, and a household moves the ledger.
- The hostile-relay scenario "T4, invite HMAC" (#1428) can now be written, and gains two twins: a
  relay that serves a forged log to an invitee is caught by `g`, and a fork whose `add` a removed
  admin signed is caught by `a`.
