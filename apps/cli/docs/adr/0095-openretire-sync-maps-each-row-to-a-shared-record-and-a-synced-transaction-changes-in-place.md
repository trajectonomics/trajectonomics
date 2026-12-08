# openretire sync maps each row to a shared record, and a synced transaction changes in place

Status: accepted. Not yet released. Built by #955 in several pull requests.

Root ADRs 0002 to 0008 decide sync for every app: spaces, keys, the membership log, the shared
ledger and the tests. Root ADR 0006 asks the CLI for its own ADR before any code, because it
conflicts on purpose with ADR-0016 and ADR-0017: when OpenJot edits a transaction, the edit arrives
as a new version of the same record, and `traj` has no way to change a transaction in place. This
ADR settles that conflict. It also settles what the root ADRs leave to each client: the command
names, where the sync state lives in the Store, which row becomes which record, and how a change
from another device passes the same checks as a local write.

Choices marked **(reversible)** were made without the owner, under the owner's instruction of
2026-12-08 to finish #955 without stopping to ask. Each is listed on #955 so the owner can undo it.

## Decision

### 1. Commands

`openretire sync` (`traj sync`) is one group. It is hidden from the first help page and listed by
`help --all`, like `feedback`, because it sets up a ledger rather than keeping one.

| Leaf | Does | Network |
|---|---|---|
| `sync init [--relay <origin>]` | Turns sync on for this ledger: makes the account root key, the identity keys and the key bundle with a password wrap and a recovery wrap, creates the personal space, pushes every row, and writes the `sync.seed` record. Prints the recovery key once. | Yes |
| `sync join [--relay <origin>] [--recovery]` | Adds this device: fetches the key bundle, unlocks it with the sync password (or the recovery key with `--recovery`), and pulls the personal space into an empty ledger. | Yes |
| `sync pull` | Records local edits, pulls until the relay says `more: false`, and writes what changed into the ledger. | Yes |
| `sync push` | Records local edits, pulls, pushes every record with an unpushed edit, and pulls again. A `409` pulls, merges and pushes again, at most three rounds. | Yes |
| `sync status` | The relay, the account, the space, its generation and `seq`, unpushed, held and quarantined counts, the records that need review, the key store, and the last device comparison. | No |
| `sync approve` | Applies the held changes (root ADR 0002, decision 4). | No |

- **Secrets never go on the command line.** The sync password and the recovery key are read from
  standard input, one line, with its line ending removed. `init` and `join` read the password;
  `join --recovery` reads the recovery key. A password or key in `argv` would stay in shell history
  and in the process list.
- **The relay** is an origin: `https`, or loopback `http` with an explicit port, as
  `TRAJ_INTAKE_URL` is checked (ADR-0094). `--relay` wins, then `TRAJ_SYNC_URL`, then
  `https://sync.trajectonomics.com`. `init` and `join` store it; the other leaves use the stored
  one.
- **Sign-in (reversible).** This release talks to a relay in `none` mode: a loopback relay with no
  token, or one with a bearer token, given in `TRAJ_SYNC_TOKEN` and stored by `init` and `join`.
  The platform device flow (root ADR 0002, decision 7) waits on #1407, the audience mismatch in
  auth, and is a follow-up issue.
- Every leaf's error codes are in the registry with the `sync_` prefix, and `traj schema` lists
  every leaf.

### 2. Keys

- **`<TRAJ_HOME>/sync/keys.json`** (root ADR 0003, decision 8), mode `0600` in a directory of mode
  `0700`, written to a temporary file and renamed into place. It holds the format version, the
  relay origin, the token if any, the account id, the space id, this install's device id (16 random
  hex digits, the clock's device part), the account root key, the identity private keys, and the
  last signed key bundle this device put or verified. It is read through a strict schema: a file
  this CLI did not write is `sync_keys_corrupt`, never a crash.
- **The account root key is stored in the clear in that file (reversible).** No OS keychain is used
  yet, so `sync status` reports `keyStore: "file"` and says the key is protected only by the file's
  mode. Wrapping it with the OS keychain is a follow-up issue.
- **The password rule** is root ADR 0003's: at least 12 characters and a zxcvbn score of 4, after
  NFC normalisation. This ADR approves two dependencies for it, each pinned to one exact version:
  `@zxcvbn-ts/core` and `@zxcvbn-ts/language-common`. A generated six-word passphrase is a
  follow-up issue. A refused password is `sync_password_weak`, and nothing is written.
- **A new wrap is opened before it is trusted** (root ADR 0008, decision 6). `init` opens the
  password wrap and the recovery wrap it just made, and decrypts the sealed identity, before it puts
  the bundle; a failure stops with `sync_self_check_failed` and nothing is sent.
- **The recovery key is shown once**, as root ADR 0003's 56 Crockford characters in 14 groups, in
  `init`'s output and never anywhere else. It is not saved.
- **Trust on join.** The joining device unwraps the root key, decrypts the identity, derives the
  Ed25519 public key from the seed, and verifies the bundle under that key. From then on it refuses
  a bundle older than the newest version it has seen.

### 3. The sync state lives in the ledger's own database

Schema step 7 adds tables beside the ledger's, so applying a pull and moving the cursor commit in
one SQLite transaction, and a crash can't do one without the other:

| Table | Holds |
|---|---|
| `sync_state` | One row: the space id, the storage generation, the highest `seq` pulled, the remembered log head (`n` and hash), whether the next pull is a first pull, the clock, the newest bundle version seen, and the last device comparison |
| `sync_record` | One row per record: type, id, its fields with their clocks (JCS), whether it has an unpushed edit, and the review codes when it can't be written to the ledger tables |
| `sync_seq` | The relay's current `seq` for each blind id this device has seen, the `base_seq` of its next push |
| `sync_pending` | Held and quarantined changes, by `seq`, with what a later approve or recheck needs |
| `sync_log` | The membership log entries this device holds, and the envelopes of the entries it wrote, so it can append them again after a relay restore (root ADR 0002, decision 11) |
| `sync_envelope` | This account's own sealed envelope for each epoch, opened with the identity key on each run; no space key is stored unsealed |

- **The export is unchanged.** It lists its five record types (ADR-0017), so these tables never
  reach it, and its format version stays.
- **A ledger restored from an export is not set up for sync.** Its tables start empty, so
  `sync status` says so even when `sync/keys.json` exists. Joining a ledger that already has rows
  needs root ADR 0006's matching (decision 7), which is a follow-up issue; until then `join`
  refuses a ledger with any row beyond the personal entity, as `sync_join_needs_empty_ledger`.

### 4. Which row becomes which record

Every syncable row is one record in the personal space. A field `traj` has no column for is never
written by `traj`: it stays in `sync_record` with its clock and goes back unchanged, so a newer
OpenJot's fields survive (root ADR 0006, decision 5). The `openretire.*` fields carry what ADR-0017's
lossless export needs and root ADR 0006 does not name.

| Row | Record type | Fields |
|---|---|---|
| `entity` | `ledger.entity` | `name`, `deleted` |
| `account` | `ledger.account` | `name`, `type`, `currency`, `parent`, `entity`, `archived`, `deleted`, `openretire.archived_at` |
| `tx` and its `posting`s | `ledger.transaction` | `date`, `memo`, `entity`, `external_ref`, `legs`, `shape`, `deleted`, `openretire.linked_to`, `openretire.correction_kind` |
| `scenario` | `openretire.scenario` | `name`, `entity`, `document`, `content_hash`, `forked_from`, `household`, `tax`, `notes`, `main`, `unstated`, `deleted` |

Every type also carries `openretire.created_at`, `openretire.updated_at`, `openretire.version` and,
when it can be deleted, `openretire.deleted_at`.

- **A leg** is `{account, amount, currency}`, with `openretire.dimensions` added when the posting
  has dimensions. `amount` is the posting's minor units as a decimal string with the currency's
  minor digits, debit positive (root ADR 0006, decision 3): `12000` THB is `"120.00"`. Legs keep the
  postings' ordinal order.
- **`shape`** is written from sync-core's `shapeOf` whenever `traj` writes `legs`. It is only a hint.
- **The row's bookkeeping columns come from the record**, so two devices that hold the same record
  write the same row, and their exports match byte for byte:
  - `created_at` is `openretire.created_at`, or the time of the record's earliest clock when it is
    missing;
  - `updated_at` is `openretire.updated_at`, or the time of its latest clock;
  - `version` is `openretire.version`, or 1. `traj` raises it on its own writes; another app's
    edit leaves it alone, so `version` counts `traj`'s versions of a synced row;
  - `deleted_at` and `archived_at` are their `openretire.*` field while `deleted` or `archived` is
    true, or the time of that field's clock when the timestamp is missing, and `NULL` while it is
    false.
- **An absent field and `null` are the same value** for every mapped optional field, so a record
  another app never gave a memo does not read as a local edit that clears it.
- **One main scenario.** When a merge leaves two live scenarios with `main` true, the one whose
  `main` field has the later clock keeps it. The others are written with `main` false and that is
  recorded as a local edit, so every device converges on one main plan.
- A record over the 64 KiB ciphertext limit is not pushed: it is flagged `too-large` for review,
  and the rest of the push goes on.

### 5. Local edits are found by comparing, not by hooks

At the start of every `pull` and `push`, before anything is pulled, each syncable row is turned into
its record's fields and compared with `sync_record`. Each field that differs is a local edit,
stamped with `tick(clock, min(row's updated_at, now))`, so the field's clock is close to when the
person made the edit and a later edit on another device still wins. A row with no record is a new
record. No write path calls into sync, so `tx import`, `account value`, `restore` and every later
command are covered without changes.

### 6. A change from another device passes the same checks as a local write

After a pull settles, every record whose merged fields changed is written to the ledger tables in
dependency order (entities, accounts with parents before children, transactions with links after
their targets, scenarios), through the same checks a local write runs: the Store's account checks,
the core ledger's transaction validation, live and unarchived accounts, the link rules, and
ADR-0078's later-balance check. A write keeps the record's `version` and timestamps instead of
minting new ones.

- **A record that fails is kept and flagged, never dropped (reversible).** It stays in
  `sync_record` with the Store's error codes, `sync status` lists it under "needs review", and it is
  retried after every later pull, because the record it waits for may arrive later. Root ADR 0006,
  decision 6, wants such a transaction to count in balances as stored; the ledger tables can't hold
  a posting on an account they don't have, so here it waits outside them until it is valid.
- **An account another device deleted** is tombstoned only when ADR-0016 allows it: an account with
  postings is flagged `account-in-use` and stays.
- **Absence is never a delete.** A record the relay doesn't return stays as it is.

### 7. A synced transaction changes in place

- **`tx` gains `deleted_at`.** Every read that lists or totals transactions skips a row that has
  it. The export and the restore carry it, as they do every other tombstone (ADR-0016). A deleted
  transaction keeps its postings, so it can be restored.
- **In a ledger with sync turned on,** `tx amend` rewrites the transaction in place, as a new
  `version` with the same id, and `tx void` sets its tombstone. Neither adds a reversal or a
  replacement, so OpenJot sees one record that changed or was deleted. The commands' output says
  which kind of correction they made.
- **A ledger without sync keeps ADR-0016's corrections**: a void writes a reversal, an amend a
  reversal and a replacement.
- **Rows written before sync was turned on** sync as they are: an old reversal or replacement is an
  ordinary transaction with `openretire.linked_to` and `openretire.correction_kind`.

### 8. The engine is a state machine

The sync engine lives in `src/sync/engine/` and is
`step(state, input, {nowMs, random}) → [state, output]`, asynchronous only because opening an HPKE
envelope is (root ADR 0008, decision 2). The network, the clock, randomness, SQLite and
`sync/keys.json` stay outside it.

- **Inputs:** a pull page, a log, an envelope, a key bundle, a deletion notice, an unavailable or
  deleted space, a local edit, and the push steps (prepare, accepted, stale), a new storage
  generation, a recheck of quarantined changes, and an approve.
- **It replays every scenario** in `packages/sync-core/vectors/scenarios/` and returns the same
  verdicts and end state as sync-core's reference device (#1381).
- **A version that leaves the local record as it is never counts toward the hold**, so a device's
  own push coming back never holds itself, as the simulator decided (#1380).
- **A quarantined change is checked again only by the recheck input**, which the CLI sends at the
  start of each pull, so a page never releases one by itself.
- **The base of a push** is the relay's current `seq` for the blind id, kept for every change
  pulled, refused ones included. A forged or quarantined change is then replaced by the next honest
  push instead of making every push stale.

### 9. The device checks itself

- **Decrypt before push.** Every ciphertext is decrypted once and compared with the record before
  the push is sent; a mismatch stops the push with `sync_self_check_failed` (root ADR 0008,
  decision 6).
- **Device comparison.** After a pull that follows the device's last push returns `more: false`,
  with no unpushed edit, no held change and no quarantined clock, the device writes its `sync.device`
  record (id: its device id; fields: `point`, the `seq` of the last change it applied that isn't a
  `sync.*` record; `state_hash`, sync-core's `stateHash` in hex; `generation`), but only when `point`
  moved. It compares with every other `sync.device` record of the same generation and the same
  `point`: a different hash is `devices-disagree`, shown by `sync status` and by the leaf that found
  it. Sending the codes and counts through telemetry is a follow-up issue.
- **A new storage generation** (the relay was restored): the device pulls from `seq` 0, appends the
  log entries the relay lacks, puts its bundle back when `GET /v1/me` answers `keys_held`, and
  marks for push every record whose version the relay lacks. That pull is not a first pull, so the
  hold applies (root ADR 0002, decision 11).

## Considered options

- **Hooks in every write path** would stamp each edit at the moment it is made. Rejected: every
  command that writes (`tx add`, `tx import`, `account value`, `restore`, and each one added later)
  would have to remember to call sync, and a missed one loses an edit silently. Comparing at sync
  time can't miss one, and the row's `updated_at` keeps the stamp close to the edit.
- **A separate sync database** under `sync/`. Rejected: applying a pull would then be two
  transactions in two files, and a crash between them leaves the ledger and the cursor disagreeing.
- **Keeping reversals in a synced ledger**, and mapping a void to a deleted record with the reversal
  kept only locally. Rejected: the other device would hold the deleted record but not the reversal,
  so the exports differ, and OpenJot would still see two or three records for one correction.
- **Writing an invalid remote transaction into the tables anyway**, as root ADR 0006 asks. Rejected
  for now: the tables' foreign keys and the Store's checks are what keep `traj`'s reports readable,
  and a transaction on an account the ledger doesn't have can't be stored without dropping them.

## Consequences

- ADR-0016 gains a fourth row: a transaction can be tombstoned, but only in a ledger with sync
  turned on. ADR-0017's correction rule holds only for ledgers without sync.
- Follow-up issues: device-flow sign-in for the hosted relay (after #1407); the OS keychain for the
  root key; denying a held change, which pushes the held versions back as a restore; changing the
  sync password and replacing a lost recovery key; a generated passphrase; joining a ledger that
  already has rows (root ADR 0006, decision 7); telemetry codes for the self-checks; the live
  socket; restoring a space from the relay's history; `openretire import`'s "already recorded"
  matches.
- `verify-traj` gains a sync feature: two scratch homes sync through a local relay, and their
  exports are compared with `diff`.
