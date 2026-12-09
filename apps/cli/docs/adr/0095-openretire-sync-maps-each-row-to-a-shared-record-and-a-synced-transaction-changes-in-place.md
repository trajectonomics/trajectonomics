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
| `sync init [--relay <origin>]` | Turns sync on for this ledger: makes the account root key, the identity keys and the key bundle with a password wrap and a recovery wrap, creates the personal space, pushes every ledger row, and then writes the `sync.seed` record. The seed waits for the ledger's rows only: this device's own `sync.device` record, which its comparison (§9) rewrites after each clean pull, goes out with the seed push. Prints the recovery key, which the first pull, push or approve removes from `sync/keys.json`. | Yes |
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
- **The account root key is stored in the clear in that file (reversible).** Root ADR 0003,
  decision 8, wraps it with the OS keychain when one exists; this release departs from that on
  machines that have one, and uses no keychain anywhere. `sync status` reports `keyStore: "file"`
  and says the key is protected only by the file's mode. Wrapping it with the OS keychain is a
  follow-up issue.
- **One personal space per account.** `init` refuses with `sync_already_set_up_elsewhere` when
  `GET /v1/me` already lists a space this account owns that is not the one in `sync/keys.json`, and
  says to run `sync join` instead.
- **`init` can be run again until it finishes.** It writes `sync/keys.json` (with the space id it
  drew, its genesis and its signed bundle) before it sends anything. A rerun reuses that file: it
  builds no new keys, and a password that doesn't open the stored password wrap is
  `sync_password_wrong`. Every later step is safe to repeat:
  - a bundle put answered `409 stale-version` succeeds when `GET /v1/me` returns the stored bundle;
  - a space create answered `409 space-exists` succeeds when the space's log starts with the stored
    genesis, and is `sync_already_set_up_elsewhere` otherwise;
  - `sync_state` is written when it is missing, and what is unpushed is pushed.

  So an `init` cut off by a lost connection is finished by running `init` again, and never leaves
  the account owning a space no command can reach.
- **`join` can be run again until it finishes, the same way.** It writes `sync/keys.json` (its keys,
  the space's genesis and the log envelopes it was given) before its first pull. The pull's commit
  writes the sync state, the genesis and the pulled records together, so a `join` cut off before that
  commit leaves a keys file with no sync state, and running `join` again finishes it with the same
  device id. `join` refuses with `sync_already_set_up` when the keys file and the sync state both
  exist, and with `sync_already_set_up_elsewhere` when the keys file names another account or space.
- **The password rule** is root ADR 0003's: at least 12 characters and a zxcvbn score of 4, after
  NFC normalisation. This ADR approves two dependencies for it, each pinned to one exact version:
  `@zxcvbn-ts/core` and `@zxcvbn-ts/language-common`. A generated six-word passphrase is a
  follow-up issue. A refused password is `sync_password_weak`, and nothing is written.
- **A new wrap is opened before it is trusted** (root ADR 0008, decision 6). `init` opens the
  password wrap and the recovery wrap it just made, and decrypts the sealed identity, before it puts
  the bundle; a failure stops with `sync_self_check_failed` and nothing is sent.
- **The recovery key is shown by `init`**, as root ADR 0003's 56 Crockford characters in 14 groups,
  and it waits in `sync/keys.json` until the first `sync pull`, `push` or `approve` after it, which
  removes it. So an `init` whose output was lost (a crash, a closed or broken stdout, where a write
  fails silently) shows it again when run again, and it is shown twice rather than never. Keeping it
  that long exposes nothing new: the same file, at the same mode, holds the account root key.
- **Trust on join.** The joining device unwraps the root key, decrypts the identity, derives the
  Ed25519 public key from the seed, and verifies the bundle under that key. From then on it refuses
  a bundle older than the newest version it has seen. Before it writes anything, it also checks the
  space the relay names: the log's genesis must start that space, be authored by this account, name
  it, and hold the Ed25519 key of the identity it just unlocked. A log that replays is not enough,
  because a relay can found a space of its own and seal an envelope to this account's public key, so
  any other space is refused as `sync_space_untrusted` (exit 3). A resumed join checks its stored
  genesis the same way.

### 3. The sync state lives in the ledger's own database

Schema step 7 adds tables beside the ledger's, so applying a pull and moving the cursor commit in
one SQLite transaction, and a crash can't do one without the other:

Schema step 8 (#1357, root ADR 0010) keys every one of them by space, so one ledger can sync several
spaces: the personal space, a household that holds the ledger, and summary spaces. The device-wide
fields move to `sync_device` (one row: the clock, the account, the device id, the newest bundle
version seen, and `ledgerSpace`, the space whose records map to the ledger's rows), `sync_state` has
one row per space with its `kind`, and the other five tables gain `space_id` at the front of their
keys. The table below names each table's contents per space.

Schema step 9 (#1357, root ADR 0010, decision 2) adds `sync_join`, one row per space this device has asked to join
from an invite link and not yet accepted or given up: `space_id` (its primary key), `invite_id`, `genesis` (the
base64url of the genesis entry's hash, as the link carries it), `inviter` (the account the link names), and
`requested_at` (integer ms). The accepting `sync accept` checks the space's log against its `genesis` and `inviter`
before it writes anything, and deletes the row last when the join finishes. The table is device-only state, like
every sync table: it is never exported.

| Table | Holds |
|---|---|
| `sync_state` | One row per space (`SpaceMeta`, and its `kind`): the space id, the storage generation, the highest `seq` pulled, the remembered log head (`n` and hash), the log heads the device has accepted (`knownHeads`), the membership log's state (`logState`), whether the next pull is a first pull, the last applied `seq`, whether the device is clean since its last push, the last device comparison, a deletion notice if the space is gone (`gone`), the candidates for sync-only records (`sync`), and a restore in progress (`restore`, which ends by pushing again every record the relay did not return) |
| `sync_record` | One row per record: type, id, its merged fields with their clocks (JCS), `applied` (the mapped values its ledger row held when the row and the record last agreed, §5), whether it has an unpushed edit, and the review codes when it can't be written to the ledger tables |
| `sync_seq` | The relay's current `seq` for each blind id this device has seen, the `base_seq` of its next push |
| `sync_pending` | Held, quarantined and waiting changes (§8), by `seq`, with what a later approve or recheck needs. A held change's blind id is its record key, since its record is readable here; a quarantined or waiting change keeps its blind id |
| `sync_log` | The membership log entries this device holds, and the envelopes of the entries it wrote, so it can append them again after a relay restore (root ADR 0002, decision 11) |
| `sync_envelope` | This account's own sealed envelope for each epoch, opened with the identity key on each run; no space key is stored unsealed |

- **The export never carries sync state.** It lists its five record types (ADR-0017), so these
  tables never reach it. Its one change is §7's `tx.deleted_at`, added in the layout for schema
  version 7 as earlier steps added scenario columns: the format version stays 1, because the field
  is new rather than changed (ADR-0017), `restore` reads every layout from 1 to 7, and an older
  `traj` refuses a version-7 export as it refuses any newer schema.
- **A ledger restored from an export is not set up for sync.** Its tables start empty, so
  `sync status` says so even when `sync/keys.json` exists, and `pull`, `push` and `approve` refuse
  with `sync_not_set_up` rather than reading every row as new. Joining a ledger that already has rows
  needs root ADR 0006's matching (decision 7), which is a follow-up issue; until then `join`
  refuses a ledger with any row beyond the personal entity, as `sync_join_needs_empty_ledger`.
- **The personal entity is one record everywhere.** It has the same fixed id in every ledger
  (`00000000-0000-7000-8000-000000000001`), so `init` pushes it and `join` writes the pulled record
  over the seeded row in its first pull, before its first comparison (§5) runs.
- **A daily copy** (root ADR 0002, decision 4). Before a leaf writes pulled or approved records into
  the ledger for the first time on a calendar day, it copies the database to
  `sync/copies/<YYYY-MM-DD>.db` (SQLite `VACUUM INTO`, mode `0600`) and removes copies older than
  7 days. A copy that fails stops the leaf before it writes anything.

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
  postings' ordinal order. A leg key `traj` doesn't know is kept when `traj` writes `legs`, on the
  leg at the same index with the same account.
- **What another app leaves out.** A transaction or account with no `entity` belongs to the
  personal entity. A currency `traj` doesn't support, and `merged_into` (root ADR 0006, decision 7),
  which `traj` can't follow yet, make the record need review (§6).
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
- **An absent field and `null` are the same value** for every mapped optional field.
- **Byte-identical exports** follow when both ledgers hold the same records and neither has a
  record that needs review. A record under review is a conflict a person settles (two accounts
  created with one name on two devices, say), and until then each ledger keeps its own row.
- **One main scenario.** When a merge leaves two live scenarios with `main` true, the one whose
  `main` field has the later clock keeps it. The others are written with `main` false and that is
  recorded as a local edit, so every device converges on one main plan.
- A record over the 64 KiB ciphertext limit is not pushed: it is flagged `too-large` for review,
  and the rest of the push goes on.

### 5. Local edits are found by comparing, not by hooks

At the start of every `pull` and `push`, before anything is pulled, each syncable row is turned into
its mapped values and compared with the record's `applied` values: what the row held when the row
and the record last agreed. Each field that differs is a local edit, set on the record with
`tick(clock, min(row's updated_at, now))`, and `applied` becomes the row's values. A row with no
record is a new record. After §6 writes a record into its row, `applied` becomes that row's values.

**Every write runs the comparison first.** `pull` and `push` run it at the start, and again inside
the SQLite transaction (`BEGIN IMMEDIATE`, so no other writer gets in) that writes pulled records
into rows; `approve` runs it inside its write. If
that second comparison finds an edit (another `traj` wrote while the pull was on the network),
nothing is written, and the leaf starts again from recording edits, at most three times before it
stops with `sync_busy`. So no row is overwritten before its edit is recorded.

Comparing with `applied`, never with the merged fields, is what keeps the rule sound:

- a remote change that is waiting for review (§6) leaves its row and `applied` as they were, so it
  never reads as a local edit that reverts it, and a real local edit to that row still counts;
- a column §4 derives (an OpenJot record's `created_at`, say) is in both the row and `applied`
  after the write, so it never reads as an edit;
- fields `traj` doesn't map are never compared.

The stamp orders edits by when each device recorded them, last write wins; it is never earlier than
the device's clock. No write path calls into sync, so `tx import`, `account value`, `restore` and
every later command are covered without changes.

### 6. A change from another device passes the same checks as a local write

After a pull settles, every record whose merged fields changed, and every record still waiting for
review, is written to the ledger tables in one canonical order, so two devices that apply the same
records from the same rows get the same result: live entities by id; live accounts, parents before
children, then by id; transactions, live or deleted, by date, then id; scenarios by id; then the
account and entity deletes in reverse, accounts children first, then entities. A transaction's
tombstone is therefore written before the delete of the account it posts to. Each goes through the same checks a local write runs: the
Store's account checks, the core ledger's transaction validation, live accounts, the link rules, and
ADR-0078's later-balance check. The one local check a record skips is "unarchived": closing an
account stops new local postings, and a transaction another device wrote before or beside the close
is history, so a new device can still rebuild a ledger whose closed accounts have postings. A write keeps the record's `version` and timestamps
instead of minting new ones.

- **A record that fails is kept and flagged, never dropped (reversible).** It stays in
  `sync_record` with the Store's error codes, `sync status` lists it under "needs review", and it is
  retried after every later pull, because the record it waits for may arrive later. Root ADR 0006,
  decision 6, wants such a transaction to count in balances as stored; the ledger tables can't hold
  a posting on an account they don't have, so here it waits outside them until it is valid.
- **An account another device deleted** is tombstoned only when ADR-0016 allows it: an account with
  postings on a live transaction is flagged `account-in-use` and stays. Postings of a deleted
  transaction don't count, for this check or for the posted-parent check, so an account whose
  transactions were all deleted in the same sync can be deleted too.
- **Absence is never a delete.** A record the relay doesn't return stays as it is.
- **A deleted space keeps the ledger (reversible).** On a deletion notice that passes root ADR 0004,
  decision 10, or a `410`, the CLI stops syncing the space, keeps every ledger row, and `sync status`
  says the space is gone and why. Root ADR 0004 removes the space's records on a valid notice; for
  `traj`, whose ledger is the person's own record, removing it is left to the person.

### 7. A synced transaction changes in place

- **`tx` gains `deleted_at`.** Every read that lists or totals transactions skips a row that has
  it. The export and the restore carry it, as they do every other tombstone (ADR-0016). A deleted
  transaction keeps its postings, so it can be restored.
- **A deleted transaction keeps its `external_ref` taken.** The unique index keeps the reference, so a
  re-import of that bank row reports `duplicate` (or `external_ref_conflict` when its content differs)
  against the deleted transaction. An "already recorded, deleted" import status is a follow-up.
- **A deleted transaction is history, not a target.** `tx show` still shows it, with `deletedAt`
  and its postings; `tx void`, `tx amend` and a new transaction's link treat its id as not found.
- **In a ledger with sync turned on** (its `sync_state` row exists, even after its space was
  deleted, until the `sync off` follow-up exists; reversible), `tx amend` rewrites the transaction in place, as a new `version` with the same id, and
  `tx void` sets its tombstone. Neither adds a reversal or a replacement, so OpenJot sees one record
  that changed or was deleted. The commands' output says which kind of correction they made. An
  in-place amend runs every check `tx add` runs, ADR-0078's included; a tombstone runs the checks a
  void runs today.
- **A ledger without sync keeps ADR-0016's corrections**: a void writes a reversal, an amend a
  reversal and a replacement.
- **Rows written before sync was turned on** sync as they are: an old reversal or replacement is an
  ordinary transaction with `openretire.linked_to` and `openretire.correction_kind`.
- **`tx void --date` is optional (reversible).** A synced ledger deletes in place and does not use
  the date; an unsynced one needs it for its reversal, and a void without it is `invalid_input` at
  `date`.
- **An in-place amend keeps what it does not restate.** It takes the replacement's date and
  postings, and its memo and reference only when the amend names them; otherwise the transaction keeps
  its own, so the bank reference an import's idempotency rests on survives. A pre-sync reversal is not
  amended in place (`invalid_input`): new postings under it would leave the transaction it cancels
  marked cancelled by postings that no longer cancel it, so it is voided instead.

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
  own push coming back never holds itself, as the simulator decided (#1380). Sync-core's reference
  device takes the same rule, with a scenario vector that pins it, so the engine and the reference
  still agree on every vector.
- **The base of a push** is the relay's current `seq` for the blind id, kept for every change
  pulled. What happens to the record depends on why a change was not applied:
  - **refused for good** (a bad signature, a ciphertext that doesn't decrypt or doesn't match its
    blind id, malformed fields): the next honest push replaces it at the relay;
  - **waiting** (an epoch whose envelope hasn't arrived, a head or author this device's log doesn't
    have yet): kept in `sync_pending`, checked again by the recheck input, and the record is not
    pushed until it resolves, so a real edit this device can't read yet is never overwritten;
  - **quarantined** (a clock more than 24 hours ahead): a local edit to the record drops the
    pending copy at once, so a later recheck can't release it over the edit, and the edit is pushed
    and replaces it at the relay, as root ADR 0006 says;
  - **held**: the record is not pushed until `sync approve`.
- **No deny yet (reversible).** Root ADR 0002, decision 4, lets the person deny a held change, which
  pushes the held versions back. Until that follow-up, a held record waits for `sync approve`, and a
  waiting record waits, with no time limit, for the envelope or log entry it needs. `sync status`
  names each such record and why it waits.
- **Waiting and quarantined changes are checked again only by the recheck input**, which the CLI
  sends at the start of each pull, so a page never releases one by itself.

### 9. The device checks itself

- **Decrypt before push.** Every ciphertext is decrypted once and compared with the record before
  the push is sent; a mismatch stops the push with `sync_self_check_failed` (root ADR 0008,
  decision 6).
- **Device comparison.** After a pull that follows the device's last push returns `more: false`,
  with no unpushed edit, no held, waiting or quarantined change and no record that needs review
  (a `too-large` record included; reversible: such a record blocks the comparison until it is
  settled), the device writes its `sync.device`
  record (id: its device id; fields: `point`, the `seq` of the last change it applied that isn't a
  `sync.*` record; `state_hash`, sync-core's `stateHash` in hex; `generation`), but only when `point`
  moved. It compares with every other `sync.device` record of the same generation and the same
  `point`: a different hash is `devices-disagree`, shown by `sync status` and by the leaf that found
  it. A push that carries the `sync.device` write is a push like any other, so the next comparison
  waits for a clean pull after it; `point` ignores `sync.*` changes, so the writes never feed each
  other. A device that can't compare says why in `sync status`. Sending the codes and counts
  through telemetry is a follow-up issue.
- **A new storage generation** (the relay was restored): the device pulls from `seq` 0, appends the
  log entries the relay lacks, puts its bundle back when `GET /v1/me` answers `keys_held`, and
  marks for push every record whose version the relay lacks. That pull is not a first pull, so the
  hold applies (root ADR 0002, decision 11). The device also drops its open sync and its held,
  quarantined and waiting changes, because their `seq`s name other changes under the new
  generation; the pull from 0 brings back whichever of them the restored relay still holds, as
  OpenJot does. The first generation a device sees is only recorded. The vector
  `t2-relay-restored-from-backup` pins each of these (#1428).

### 10. Membership changes and the re-sign

`sync remove --space <id> --member <account>` posts the space's `remove` entry and then re-signs the removed
member's changes, so the space stays readable without them (root ADR 0004, decision 3; root ADR 0002, decision 4;
root ADR 0010, decision 5). `sync leave` is a follow-up. One helper, `appendEntry`, writes every log entry: it
pulls, drafts the entry against the replayed state (`checkDraft`), authors it (`authorEntry`), posts it, pulls
again, and keeps the entry's envelopes with its log row. A `409 not-head` pulls and drafts once more; a second
`409` is `sync_busy`. The `add` an admit writes keeps its own path for now. A refused draft maps to the leaf's
code: `forbidden` to `sync_not_allowed`, `bad-target` and `unknown-author` to `sync_no_such_member`, a missing
epoch key to `sync_missing_epoch_key`, and anything else to `sync_entry_refused` naming the problem.

**Learning who wrote what (D1).** The relay's pull returns only the *current* change of each blind id, so the
re-sign scans the space from `seq` 0 with `relay.pull(S, cursor, PULL_LIMIT)` until `more` is false, keeping a
map from blind id to change (a later page replaces an earlier one) and only the changes a target authored
(`resignTargets` of the entry). No schema column is added.

**Vouching only for the past (D2).** A re-sign vouches only for what was on the relay before its entry: changes
whose `seq` is above a cutoff are skipped. The cutoff is the space's `highestSeq` from the pull made just before
the entry was authored.

**The duty is a local list (D3).** `SpaceMeta.resign: {n, cutoff}[]` lives in the existing `sync_state.meta`
JSON, read as `[]` when absent; there is no migration and the schema stays at 9. It is written *before* the
entry is posted, so a crash after the post still owes the re-sign, and dropped when the re-sign is done or the
entry never landed. An engine save carries the list from the stored row. `sync push` runs the duties after its
first pull cycle (one more pull cycle when one wrote) and reports them under `duties.resigned`, always present;
`sync remove` pushes, posts, and pushes again so its duty runs in the same command.

**Checked like any change (D4).** Each candidate must pass the checks this device runs on any change: the
target's signature under their last key before the entry (`verifyChange`; leavers' keys come from replaying
genesis and applying entries one by one, recording members at each step, since a leaver is absent from the
state the entry leaves), a `log_head` this device knows whose index is `< n`, the keys for its epoch, and
decryption. A change whose `seq` is in `sync_pending` (held, quarantined or waiting) is skipped. Anything else
that fails is unreadable, and the re-sign goes on without it.

**Re-encrypted as it is (D5).** The decrypted plaintext's `type`, `id`, `fields` (clocks unchanged) and
`device` go into `encryptRecord` under the current epoch; a blind id that differs from the scanned change's is
unreadable. The change is signed at the current head with `cause` the entry's `n` and `base_seq` the scanned
change's `seq`, self-checked by decrypting and comparing canonically as a push does, and pushed in batches at
`WIRE_LIMITS.pushChanges` changes and `WIRE_LIMITS.pushBytes` bytes. Tombstones re-sign as they are. A batch
answered `409 stale` rescans what is left, a `422 wrong-epoch` pulls and reloads the space, and other refusals
stop with `sync_resign_refused` where the relay's `422` cannot be acted on; at most three retry rounds run in
all. A `422 cause-refused {index}` drops that change and resends the batch without it, unless this account no
longer administers the space at the head, when the re-sign ends with the rest counted unreadable. A re-sign is
idempotent: a re-signed blind's author is now this account, so a rerun's scan drops it.

**Edge cases.**

- A `409 not-head` during a remove drops the owed item, pulls and checks again (the member may already be
  gone: `sync_no_such_member`), and posts once more; a second `409` is `sync_busy` with nothing owed.
- A re-sign larger than one push goes in batches; after a crash only what is left is pushed.
- The remover holds one of the target's changes in `sync_pending`: it is skipped and counted.
- An admin who joined `from-now` and lacks an older epoch's key: those changes are unreadable.
- A target change above the cutoff is not re-signed.
- The writer is demoted or removed before the re-sign finishes: `cause-refused` ends it, the item is dropped,
  and the rest counts unreadable.
- A relay that forges a target's change: `verifyChange` fails, so it is unreadable.

**Dry run (D16).** `sync remove --dry-run` runs the scan and classification with the member as the only target,
`n` the next entry number and the cutoff the current `highestSeq`, and lists (by type, then id) what the
re-sign would vouch for, with the skipped and unreadable counts. It posts no entry and pushes nothing; its pull still updates this device's copy of the space. It refuses as the real run does, so a role that may not remove the member gets `sync_not_allowed` there too.

### 11. Leaving: the ledger goes home

`sync leave --space <id>` posts the account's `leave` entry and detaches the space on this device; a removal is
learned the same way, from the log. There is no `sync rotate` command, and `sync pull` never writes an entry.

**The rotate is automatic (D6).** `sync push` writes `rotate` through the duties runner, as its first duty before the
owed re-signs, when this account is owner or admin, the space is not personal, and the replayed log's
`rotationPending` is non-empty. It writes the entry with `appendEntry(S, "rotate", {})`, which also records the
re-sign owed for the leavers that the following duty runs. When two admins race, one gets `409 not-head`, re-reads the
log, and finds nothing pending, so it writes nothing: the rotate duty checks `rotationPending` on every attempt
(`appendEntryIf`), not only before the first. The push reports the rotations under `duties.rotated`, always present
as `{spaceId, n}[]`.

**Departure is learned from the log (D8).** After the log step of a pull cycle, a space is departed only when all of
these hold: it is not the personal space, `memberOf(logState, me)` is undefined, and some entry is a `remove` naming
this account or a `leave` by it. The reason is the last such entry's kind (`removed` or `left`). A bare `403`, `404`
or `410` from the relay never departs a space, so a relay that withholds a space cannot make a device forget it or
move its ledger. The departed space's pull is skipped — a former member may read the log but not the changes — its
state is committed as usual with no pulled change, and then it is detached. The cycle reports every departure under
`departed: [{spaceId, reason}]`, always present, with `deleted` reserved for the space-deletion follow-up.

**Detach (D9).** `detachSpace(session, S, reason)` runs three steps, each checking its own end state, so a crash at
any step is redone by the next cycle:

1. In the personal space, in one `editSpace`, tombstone `sync.joined` for S, `sync.ledger` when its `space_id` is S,
   and every live `sync.invite` whose `space_id` is S — each only while still live.
2. If `ledgerSpace` is S, `moveLedgerHome(S, personal)`.
3. `dropSpaceRows(S)`: one transaction deleting S's rows from `sync_state`, `sync_record`, `sync_seq`,
   `sync_pending`, `sync_log`, `sync_envelope` and `sync_join`.

**Moving the ledger home (D10).** `moveLedgerHome(db, from, to)` runs as one transaction: every non-`sync.*` record of
`from` replaces the copy in `to` (`ON CONFLICT ... DO UPDATE`, fields, applied values and review copied, marked
dirty), `sync.*` records never move; `to`'s pending changes are deleted and its cursor reset (`highestSeq = 0`,
`firstPull = true`), so its next pull reads it whole; and `sync_device.ledgerSpace` is set to `to` last. A removed or
departed member whose device was offline keeps every row: the unpushed edits ride along dirty and the next push sends
them to the personal space, while the push to the old space never happens.

**Housekeeping (D11).** `housekeep(session)` runs at the start and the end of every pull cycle. An unnamed ledger
space (not personal, with no live `sync.joined` and no `sync_join` row) moves home, and every other unnamed space's
rows are dropped. A dropped space is reported as `other-device` when it held the ledger or a live `sync.joined`
existed for it before the cycle; a space that was never named drops silently. This finishes a detach another device
of the same account already did — its personal pull brings the tombstones — and redone steps after a crash. §11a
adds a demotion step beside these two.

**Reviving a tombstone (D12).** Writing `sync.ledger`, `sync.joined` (and later a summary record) over a tombstone
writes `deleted: false` with the other fields, through one helper, `liveEdits(db, space, type, id, values)`, used by
`accept-ledger.ts`, `space-household.ts`, `accept-finish.ts` and `space-records.ts`. So leaving one household and
joining a second revives the pointer instead of writing over its tombstone in vain.

**Reading sharing records (Q4).** Before any code reads a sharing record's fields through `validateShareRecord` or a
field reader, the `deleted` field is stripped (`shareValues`): the validator lists `deleted` as an unknown key, and a
revived record holds `deleted: false` beside its values. Sync-core is not changed.

**Edge cases.** The owner cannot leave (`sync_owner_cannot_leave`, exit 2: ownership must pass first, which this CLI
cannot do yet). Leaving a space that is not the ledger space detaches without a move and leaves `sync.ledger`
untouched. A crash anywhere in detach is redone: while `sync.joined` is still live the log shows the departure again,
and after it, housekeeping finishes the move and the drop.

### 11a. Changing a role, and a demoted holder goes home

`sync set-role --space <id> --member <account> --role admin|writer|reader` posts the space's `set-role` entry
(root ADR 0004, decision 2) through `appendEntry`, between two pushes as `sync remove` does, so a re-sign the entry
owes runs as a duty in the same command. Its preflight refuses, in order: not set up, no such space, the personal
space, itself (`invalid_input` at `member`), no such member, and the member's current role (`invalid_input` at
`role`). Promoting a member to `admin` also needs keys the owner vouched for (`vouchedBy` is the space's owner):
without them the leaf refuses with `sync_keys_not_vouched` (exit 3) before the draft check, because a return of
`sync_not_allowed` would not say what to do next. Any other refusal the log's rule gives — an admin setting the
owner's or another admin's role, the owner being the only grantor of `admin` — maps through `entryRefusal` as
`sync remove` does. The answer names the old and new roles, the entry's number, whether it starts an epoch
(`newEpoch`, whether the entry carries `key_commit`: a demotion that takes a right away does, a promotion does
not), and `resign`, the duty's summary for that entry or `null` when the entry owed no re-sign. A demotion that
takes writing away (writer or admin to reader) owes the re-sign `resignTargets` names, as a `remove` does; the
second push runs it, so a new device of the remover then holds the demoted member's records re-signed under the
new epoch.

**A demoted ledger holder goes home (Q5, reversible).** Housekeeping gains a step between the unnamed-ledger move
and the drop: when the ledger space is not personal and its stored log state gives this account a role that
cannot write (`reader`, or `emergency`), the personal space's `sync.ledger` record is tombstoned through
`editSpace` (when live and naming that space) and `moveLedgerHome` takes the ledger back to the personal space.
Only a writing role holds a ledger in a household (root ADR 0010, decision 7), so a reader's ledger cannot stay
there. The space itself stays joined — its `sync.joined` record and its rows are kept, so the person still reads
the household as a reader — and the step reports nothing in `departed`. It runs at the end of the pull cycle that
learns the demotion from the log, so the demoted member's next pull moves the ledger home exactly once: a second
run is a no-op, and a later promotion back to writer does not move the ledger into the household again.

### 12. Summaries: the plan summary, its space list, and what is shared

**The plan summary (D13).** `openretire.plan-summary`/`plan` carries `as_of`, `currency` and `net_worth`
only: `stop_work` and `safety_net_months` are never written or touched by this CLI. `net_worth` is the
net worth `traj balance` reports as of today, in ADR 0006's amount format, written only when the ledger
states it in exactly one currency. An empty ledger, or a null or out-of-range figure, writes nothing
with reason `no-net-worth`; several currencies write nothing with reason `several-currencies`.

**The duty (D14).** `as_of` is the UTC date of the session clock (`new Date(ms).toISOString().slice(0, 10)`).
As the third duty in `runDuties`, after rotate and the owed re-signs, each held summary space this account
owns with `openretire.plan-summary` in its `summaries` gets its summary written: the values must pass
`validateShareRecord` (else `invalid`), are compared with the live record's values read through
`shareValues` (`unchanged` when equal), and differing fields are written through `liveEdits`, so a
tombstoned record revives with `deleted: false`. The push rounds then send it, and `duties.summaries`
(`{spaceId, written, reason}`, always present, `reason` null when written) reports it. The ledger reaches
the duty through `Session.readLedger`, set from the store in `ambientOf`; when it is absent (tests that do
not set it) the duty skips with `no-net-worth`.

**Switching summaries (D15).** `sync space summaries --space S (--summary T ... | --none)` is the second
writer of `sync.space.summaries`, after `space create --summary`. Only the owner may run it: preflight
(held, kind `summary`, owner), a pull, one edit (the new list when it differs, and a tombstone for each
live record of a type switched off), then a push whose duty writes the plan summary when it was switched
on. Exactly one of `--summary`/`--none` must be given, and a repeated type is `invalid_input` at
`summary`. A household space refuses with `sync_not_a_summary_space` (exit 2). The answer states the list
in `SUMMARY_TYPES` order and how many tombstones were written.

**What is shared (D15).** `sync shared` sends nothing and reads only local tables: every held summary
space this account is a member of but does not own, in space-id order, with the space's and owner's names,
the account's role, the live plan summary, the live month summaries newest first, and an `invalid` count.
Each record is read through `shareValues` (so a revived record's `deleted: false` never shows) and checked
with `validateShareRecord`; a record that fails is counted and not shown.

## Considered options

- **Hooks in every write path** would stamp each edit at the moment it is made. Rejected: every
  command that writes (`tx add`, `tx import`, `account value`, `restore`, and each one added later)
  would have to remember to call sync, and a missed one loses an edit silently. Comparing at sync
  time can't miss one.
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
  already has rows (root ADR 0006, decision 7); `sync off`, which turns sync off for a ledger;
  telemetry codes for the self-checks; the live
  socket; restoring a space from the relay's history; following `merged_into`; `openretire import`'s
  "already recorded" matches.
- `verify-traj` gains a sync feature: two scratch homes sync through a local relay, and their
  exports are compared with `diff`.
