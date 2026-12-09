# The sync adapter

The adapter is the only layer of the sync client that does I/O
([ADR 0024](adr/0024-the-sync-client-is-a-pure-core-a-sans-io-engine-and-a-thin-adapter.md), decision 1).
It drives the engine (`src-tauri/src/sync/engine/`), writes what the engine settles through the mapper
(`src-tauri/src/sync/mapper/`, [sync-mapper.md](sync-mapper.md)), talks to one relay over HTTP, keeps the
keys in memory, and exposes the Tauri commands the Sync screens call. This page is its design for
#1355 (PR 5b). Where it and the code disagree, fix one of them in the same pull request.

## Scope

- **In this PR:** `src-tauri/src/sync/adapter/`, its Tauri commands, their entries in `src/lib/api.ts`, a
  Demo handler for each (`src/lib/demo/commands.ts`, `HANDLED_COMMANDS`) and a mock for each in
  `tests/screenshots/fixture.mjs`.
- **Next PR (6):** the Kotlin `SyncKeystore` and its `MooJotAndroid` bridge methods, every screen, the
  user-flows rows, and the two-emulator proof.
- **Not in release 1 (reversible; each gets an issue):**
  - **The `live` socket.** It would need a WebSocket crate and its notices. Release 1 syncs on a trigger
    (below) instead.
  - **The hosted relay through platform sign-in.** It waits on #1407 and #956. Release 1 takes a relay URL
    and a `none`-mode token.

## Modules

```text
sync/adapter/
├── mod.rs            SyncService: the one owner of the engine state, the keys and the relay settings,
│                     behind one Mutex, so one sync runs at a time
├── json.rs           the one reader for JSON from a relay
├── relay.rs          RelayPort (the seven calls) · HttpRelay (reqwest) · status → outcome
├── relay_invites.rs  InviteRelay: the invite routes of ADR 0010 (create, list and delete an invite; post, read and clear a join request)
├── share/            the sharing commands (create, invite, join, requests, admit, decline, accept, members, remove, leave, set-role, spaces, summaries, shared), and the ledger move:
│                     records.rs (writing share records) · ledger.rs (the ledger move and its pointer) ·
│                     detach.rs (detaching a departed space: its tombstones, the ledger moved home, its rows dropped) ·
│                     invites.rs · join.rs · summaries.rs (the summary spaces: Duty 3, their types, the reader's view) ·
│                     commands.rs (the Tauri wrappers)
├── store.rs          the device-only tables sync_engine (bundle, relay URL, account id, ledger space)
│                     and sync_spaces (one engine state per space)
├── keys.rs           the secrets in memory, and the keystore blob's format
├── driver.rs         one sync run
├── copy.rs           the daily copy
├── commands.rs       the Tauri commands, and the shared functions they and the headless phone both call
└── phone.rs          the headless phone, `sync-phone` (feature `sync-harness` only; see its section)
```

## The JSON reader (`json.rs` and `core/json_read.rs`)

Every relay body is read by one function, `read_relay_json(&[u8]) -> Result<JsonValue, &'static str>`, in
`adapter/json.rs`. It keeps the two limits that belong to the client, an 8 MiB body and valid UTF-8, and then
reads the text under the one JSON reading rule of ADR 0011, decision 1: `read_json` in `core/json_read.rs`.
`readJson` in `packages/sync-core` is the same rule, and the `json-read` vectors in
`packages/sync-core/vectors/json.json` replay it on both sides, so both clients judge the same bytes the same
way (#1419).

- **Direct to `JsonValue`.** `read_json` implements serde's `Visitor` for core's `JsonValue` and never builds a
  `serde_json::Value`, so no member name is reserved. `$serde_json::private::RawValue`, which serde_json reads
  specially in a `Value` when its `raw_value` feature is on (Tauri turns it on), is an ordinary key here.
- **Numbers as JavaScript reads them.** A number reads as the nearest double, so `-0` reads as `0`. A whole
  number within ±(2^53 − 1) is `Int`; any other number is `Float`, which the core refuses later. A number too
  large for a double is refused.
- **Repeated keys.** A repeated key keeps the value of its last occurrence, as `JSON.parse` does. Member order
  carries no meaning: JCS sorts members, and every reader looks a member up by name.
- **Limits.** The body is at most 8 MiB. Arrays and objects nest at most 64 levels, the outermost being level 1,
  and a container at level 65 is refused even when it is empty. The engine's `MAX_VALUE_DEPTH` is 3 levels
  less, so a field value nests at most 61 (ADR 0011, decision 2).
- **Lone surrogates.** A string or a member name with a lone surrogate escape (`"\ud800"`) refuses the whole
  body. The TypeScript clients refuse the same text, so both clients agree.

Every refusal is `relay-bad-reply`, a fixed code that carries no part of the body.

The engine's replies are built with `to_serde`, which writes a `serde_json::Value` in code from a `JsonValue`.
Nothing deserializes a relay body into a `Value`, the one place serde_json reads the RawValue key specially, so
the key stays an ordinary name at every step.

## The relay (`relay.rs`)

`RelayPort` has the seven calls the CLI's client makes (`apps/cli/src/sync/relay/client.ts`):

| Call | Request |
|---|---|
| `me` | `GET /v1/me` |
| `put_keys(bundle)` | `PUT /v1/me/keys` |
| `create_space(entry, envelopes)` | `POST /v1/spaces` |
| `read_log(space, after)` | `GET /v1/spaces/{id}/log?after=` |
| `append_log(space, entry, envelopes)` | `POST /v1/spaces/{id}/log` |
| `pull(space, cursor, limit)` | `POST /v1/spaces/{id}/pull` |
| `push(space, changes)` | `POST /v1/spaces/{id}/push` |

- **`HttpRelay`** uses `reqwest`, which the app already has, with a 30-second timeout and
  `Authorization: Bearer <token>`. It returns each space call's reply with its `Sync-Generation` header. The relay stamps
  that header on space calls only (`apps/relay/src/core/handle.ts`), so the account reply (`me`) carries none.
- **The address (`origin_of`).** A turn-on or an add-phone checks the address the screens send and keeps its origin.
  The screens' `relayUrl` (`apps/openjot/src/lib/sync.ts`) trims the typed text and reads a missing scheme as
  `https://`; `origin_of` takes the text as it arrives. It accepts `https` with a host the URL parser takes, and `http`
  only on a home host with an explicit port: loopback (`127.0.0.1`, `localhost`, `[::1]`) or a private IPv4 address
  (10/8, 172.16/12, 192.168/16). The path is empty or `/`, and the text has no whitespace, `?`, `#` or `@`. The host
  is ASCII letters, digits, `.`, `_`, `:`, `[`, `]` and `-`, or non-ASCII text that is neither whitespace nor a control
  character. A refusal is `bad-relay-url`, and the address is never echoed.
  (`origin_of_takes_the_addresses_the_screens_take_and_refuses_the_rest`.)
- **Before sending:** every request body is checked with core's wire validators (`wire_push`,
  `wire_log`, `wire_pull`).
- **On reply:** every body is read by `json.rs` and checked by core's validators (`wire_pull_response`
  and the rest). A body that fails is `relay-bad-reply`, never a value.

Status mapping:

| Answer | Outcome |
|---|---|
| 2xx | the decoded reply |
| 409 on push | `stale(ids)`, then the engine's `push-stale` |
| 409 on any other route with the error `not-head` | `not-head`: admit's and the entry append's retry cue; as a run's problem it is `relay-refused` |
| 422 on push with the error `rejected` and the problem `cause-refused` or `wrong-epoch` | `rejected(problem, index)`, which the re-sign reads; as a run's problem it is `relay-refused` |
| any other 409 or 422 | `relay-refused` |
| 401, 403 | `relay-unauthorized` |
| 409 on `PUT /v1/me/keys` with the error `stale-version` | `stale-version`: the account step takes it as done, and a turn-on or resume takes it as `account-has-sync` |
| 404 on a space | `space-missing` |
| 410 | the engine's `space-deleted` |
| 5xx, a timeout, or no connection | the engine's `unavailable`; the run stops with `relay-unreachable` |

A relay's own error word is never shown and never stored.

The tests use a `RelayPort` over the engine's in-memory `TestRelay`. Make that relay `pub(crate)` under
`#[cfg(test)]` so the adapter's tests can reach it.

## What is stored (`store.rs`)

- **Three device-only tables.** `sync_engine` has one row: the signed bundle JSON, the relay URL, the
  account id, the time of the last finished run and `ledger_space`, the space whose records map to
  OpenJot's tables. `sync_spaces` has one row per space the phone syncs, with that space's engine
  state JSON (#1357). `sync_joins` has one row per join this phone sent and has not accepted: the
  space, invite, genesis, inviter, the name sent, when it was sent, and `waiting_json` (what a run
  learned about it: the inviter's name, safety code and the role, or null). All three are registered
  in `tables.rs` `DEVICE_ONLY` and listed in `docs/sync-tables.md`. An older `sync_engine.engine_json`
  moves to `sync_spaces` on start. The session also keeps which space is the personal one
  (`Session::personal_space`, the `personal` row of `sync_spaces`): the `sync.joined`, `sync.invite`
  and `sync.ledger` records live there, and the ledger space is not it once the ledger has moved.
- **No secret goes in SQLite.** The relay token and the account root key (ARK) live only in the
  keystore blob.

## Keys (`keys.rs`)

- **The keystore blob** is JSON `{"v": 1, "ark": "<base64url>", "token": "<text or null>", "device_id":
  "<hex>"}`. Rust hands it to the caller as base64url text, `Zeroizing` in Rust. PR 6's Kotlin
  `SyncKeystore` seals it in the Android Keystore (ADR 0024, decision 4), and the app hands it back to
  `sync_unlock` at every start.
- **Unlock** opens the identity from the stored bundle with the ARK, then rebuilds the `Keyring` from
  the envelopes the engine state keeps. Nothing else is derived or stored.
- **A restored or cloned copy.** When the blob's `device_id` differs from the engine state's, the
  database was copied from another phone. Two phones must never share a device id, because their
  clocks would collide.
  - The status becomes `needs-setup` with reason `restored-copy`.
  - The engine state is dropped. The records, their clocks and the mapper's tables stay.
  - Turning Sync on again on that phone is "add this phone", whose first pull merges.
- **A blob that cannot be opened** is treated the same way. An Android Keystore key is never in a
  backup, so a restored phone cannot open it.

## One sync run (`driver.rs`)

A run holds the `SyncService` mutex from start to end. It holds the database mutex (`DbState`) only
around reads and transactions, never across an HTTP call.

At the start of each run, a push batch that an earlier run left in flight is aborted (`PushAbort`). An app
killed during a push leaves that batch unknown, so its records stay dirty until the next push's answer, a
`409` or an acceptance, settles them. Each run also starts with empty `warnings` and an empty run
report (`departed` and `duties`), which the status then shows as the last run's.

0. **Account step.** `GET /v1/me` runs first in `sync_now`, and in `sync_decide_hold` after the decision is applied to the
   local rows (see the command table). The reply carries no `Sync-Generation`, so the generation comes from the first
   space call (step 4). When `keys_held` is true, the phone's stored `bundle_json` goes back with `PUT /v1/me/keys`
   (ADR 0002, decision 11), so a restored relay gets the keys it lost before anything else. A `stale-version` refusal
   means the relay already holds a bundle at least as new, and the run goes on. Any other failure is the run's problem
   code.
1. **Daily copy**, if one is due (below). A failure sets `copy-failed` in the status and the run goes
   on.

   In a shared space's pass (every space but the personal one), the whole membership log is then read
   and adopted — its generation, the `Log` input, this account's own `Envelope`s, and a `Deletion`
   when a page carried one — exactly as a `FetchLog` answer is adopted (step 4), before the pull.
   Without it a phone never learns of a later `add`, `remove`, `rotate` or epoch: a peer's changes under
   a new epoch wait forever. The log pages count in the pass's page budget. An unreachable relay stops
   the run; any other failure keeps the stored log and the pass goes on, meeting the refusal again at
   the pull. When the log that step adopted shows this account departed (`engine::share::depart::departure_of`:
   the last entry removed it, or was its own leave), the space is detached and the pass ends there, with no
   recheck, pull, duties, push or compare on it (see "Departure" below).
2. **`recheck`**, so time that has passed releases what it can.
3. **Local records.**
   - Lock the database, call `mapper::list_records`, and unlock.
   - Send the records as `local-records`.
   - Flag each `LocalRefused` and each `Listed.skipped` row in `sync_review`, with its code as the
     reason.
4. **Pull.**
   - `sync-now` asks for `Request::Pull { cursor }`.
   - Call `relay.pull(cursor, 80)` (`PULL_LIMIT`). Send `generation` first when the reply has one, then `pull`
     with the body.
   - Repeat while the engine asks for another pull, at most `MAX_PULL_PAGES` (200) pulls in a run. At the cap
     the run ends quietly, and the next run continues from the cursor the engine holds.
   - A reply that names a different storage generation (a relay restored from a backup) restarts the sync from
     seq 0. At most `MAX_GENERATION_RESTARTS` (3) restarts run; the next one ends the run with `generation-loop`.
   - Handle every output:
     - **`Apply { records }`:** lock the database, `BEGIN IMMEDIATE`, then `mapper::apply` and
       `mapper::retry_held`. Save the engine state in the same transaction, then `COMMIT`. The
       in-memory state becomes the new one only after the commit. If the commit fails, reload the
       state from `sync_spaces` and stop the run with `store-failed`. So a crash never leaves the
       cursor ahead of the rows it covers, or the rows ahead of a cursor that would bring them again.
       Applying twice is harmless, because `apply` is idempotent. In the same transaction the device's clock
       advances past every incoming clock (`advance_clock`), so a later local write is never older than a record
       it has applied.
     - **Any other output that changes the state:** save it in a transaction of its own.
     - **`FetchLog`:** read the whole log, every page from the start, because the `log` input replays
       from entry 0. Send `log` with the entries, then one `envelope` for each envelope. (The engine's
       `after` field is dropped in this PR. The relay reads `after` as "entries with `n > after`", so
       passing it through would skip entries.) A log of more than `MAX_LOG_ENTRIES` (10,000) entries is refused as
       `log-too-large`.
     - **`AppendLog`:** call `relay.append_log` for each. Allow at most one round of appends and the
       fetch that follows in a run, so a relay that stays behind cannot loop the run.
     - **Held verdicts:** the status becomes `held`, with the count per author. A hold never shows the
       records. When the person decides, the run first records the device's own local rows (`decide`), so a
       Deny keeps the device's own versions.
     - **A `Problem`:** the status becomes `problem(code)` and the run stops.
5. **Duties.** In a shared space's pass (every space but the personal one), after the pull:
   `share::duties::run_duties` runs Duty 1 first, the automatic `rotate` a leave owes (see "Membership
   changes and the re-sign"). On a fresh log, when this account administers the space at the head and a leaver
   waits in its `rotation_pending`, the rotate is posted through `append_entry`, which records the re-sign it owes
   before the post; it is reported as `duties.rotated` (`{spaceId, n}`). The owed re-signs then run in ascending
   entry order, so the re-signs a rotate owes run in this same pass, and each finished one is reported as
   `duties.resigned`. When a re-sign pushed anything, the pass sends one more `SyncNow` and drains it, booking
   the new seqs; the re-signed changes merge unchanged. A `relay-unreachable` or `store-failed` duty failure
   stops the run. Any other rotate refusal (such as `log-busy`) is the warning `rotate-incomplete`, and any
   other re-sign failure is the warning `resign-incomplete`; the rotate waits, and the item stays owed, for the
   next run. Duty 3, the month summaries, runs last in this step (`share/summaries.rs`, "Summary spaces" below):
   its records are written dirty, so the push step below sends them, and its writes are reported as
   `duties.summaries` (`{spaceId, written, deleted}`). A failed summary computation is the warning
   `summary-incomplete`, and it deletes nothing.
6. **Push.** Only when this account writes in the space (owner, admin or writer at the log's head):
   the relay refuses a push from a reader, so a reader's pass pulls only — no push, settle or compare.
   - `prepare-push` gives `Request::Push { body }`. Call `relay.push`.
   - On success, send `push-accepted` with the seqs.
   - On a `409`, send `push-stale`, run the pull the engine asks for, and prepare again. Allow at most
     three such rounds in one run.
   - When the request fails in transport, send `push-abort` and stop.
   - A `Problem` that comes with a batch, and `too-large` on its own, is a warning in `warnings`: the records
     that can go still go. Any other problem stops the run.
   - Save the state after every step.
7. **Compare.** After a run that pushed, the run pulls to `more: false` and then sends `compare`. The compare
   writes this device's `sync.device` record and asks for it to be pushed, so that push goes out in the same
   run. A `devices-disagree` puts the status into `problem` with that code.

**Several spaces in one run.** Steps 2 to 7 run once per space, in this order (`Session::spaces_to_sync` names
the spaces): the ledger space first — whatever `ledger_space` is before this run follows any new pointer, so a
device that just created a household pushes the household's records before the `sync.ledger` pointer record
(ADR 0010, decision 7) — then the personal space when it differs from the ledger space, then the pointer is
followed with what the personal pass brought (below), and finally every other accepted space, by space id: each
space a `sync.joined` record in the personal space names that this phone holds a `sync_spaces` row for. When the
pointer switches the ledger, the new ledger space syncs on the next run, not again in this one. If the ledger
space's own pass is refused by the relay (`403`, `404`, `410` or another refusal, as after this member was
removed), the run warns `ledger-space-unreadable`, leaves the ledger and the pointer as they are, and goes on
to the personal pass, the pointer and the other spaces — a stopgap until removal is handled (ADR 0010,
decision 7); an unreachable relay and store failures still end the run, as does any problem in another space's
pass. Only the ledger
space gets the mapper's `local-records` and `apply`: another space's records stay in its engine state only,
because they have no table yet, and a commit on such a space saves its state and applies nothing. Whether a pass
pushed (step 7's trigger) is per space.

**Departure (#1357, E2c-3; cli ADR 0095, section 11).** A space is departed when, after its log step, this account is no
longer a member at the head. The log's last entry for this account decides why (`departure_of`): a `remove` of it
is `removed`, and its own `leave` is `left`. A refusal from the relay departs nothing, because the check runs only on a
log the step adopted. The run then detaches the space (`share::detach::detach_space`) in three steps, each of which
checks its own end state, so a crash at any step is redone by the next run:

1. The personal space takes the tombstones of this account's `sync.joined` for the space, its `sync.ledger` pointer when
   the pointer names the space, and every live `sync.invite` for the space.
2. When the space held the ledger, `move_ledger_home` moves it to the personal space in one transaction. The personal
   state takes a copy of every non-`sync.*` record of the space, each marked dirty so the next push sends it; its cursor
   starts over (`highest_seq` 0, `first_pull` true, so a first pull holds nothing); its pending changes go; and the
   device's row names the personal space as the ledger's. The session follows once the transaction has committed.
3. The space's `sync_spaces` row (its engine state and its owed re-sign list) and its `sync_joins` row go, and the space
   leaves the session.

The departure is reported once in `departed` as `{spaceId, reason}`, with `removed`, `left`, or `other-device` (below). The
pass of a departed space ends at its log step, so nothing is pulled, pushed or compared in it.

Another device of the account that detached a space leaves a tombstone of its `sync.joined` in the personal space. This
phone detaches such a space with reason `other-device`: before any pass runs on it, and again at the end of a run that pulled
the tombstone. Only a tombstone counts, so a space the personal space never named is left alone.

A departure after the personal pass wrote its tombstones and any moved rows into the personal space, so the run makes one
more personal pass, and the tombstones and moved rows go out in the same run.

**Step E2c-1 (#1357), five fixes.** (1) The relay's push `422` rejections (`cause-refused`,
`wrong-epoch`, with their change index) and a `409` naming `not-head` on a log append reach the adapter
instead of folding into `relay-refused`. (2) `sync_admit` retries its append only on `not-head`.
(3) `sync_spaces.resign_json` keeps the owed re-sign list, and `put_space` is an upsert that preserves
it. (4) The engine drafts a membership entry (`draft_entry`: its re-sign targets, its refusals mapped
through `entry_code`) and says who writes (`writes_in`). (5) Each shared space's pass reads the whole
log before its pull, and a reader's pass pulls only.

**Pending joins.** At the start of the per-space part, at most three `sync_joins` rows are scanned, oldest first
(a join already learned about is never dropped by age, so the person can still accept
or decline it however old the request is, and once it has an inviter name it is not scanned again; one whose
`inviterName` is still `null` — in a `from-now` admit this phone can scan before the inviter's rewritten card
is pushed — is scanned again within the same cap, oldest first, until the name is found; a join older than seven days with nothing learned yet is scanned
first through this same capped scan and dropped only when that scan finds no `add` for this account, and kept
with its `waiting_json` when the scan finds one; the scans have their own budget of at most 20 pages in a run,
separate from the passes' 200-pull budget, and stop when it is spent — the joins not yet looked at wait for the
next run, a scan cut short stores and drops nothing, and the passes keep their full budget; scan pages still
count in the run's page total). When
an `add` naming this account under this account's keys is there, `waiting_json` stores the inviter's safety code
(from the log's keys for the `add`'s author), the role, and the inviter's card name when it reads: the name is
read through an ephemeral `share::accept` and pull that check the log against the remembered genesis and are then
discarded, so nothing is kept, written or switched. A run never syncs a pending space, and a space the relay
will not show (not yet admitted, declined) simply keeps what it had: the scan never fails the run.

**Another phone of the same account.** When the personal space holds a `sync.ledger` record naming a space that
is not the ledger space, the run switches the ledger there. With a `sync_spaces` row it switches at once. Without
one it treats the space like a join this account was added to: it reads the log and opens this account's
envelopes through `share::accept`'s checks with the pointer's genesis, the inviter being the author of the `add`
naming this account (the code those checks compare is the inviter's own, read from the log). The account that
created the space has no such `add`, and `accept` refuses it for that, so that case repeats accept's checks in
the adapter instead: the pointer's genesis hashes the log's first entry, the replay holds this account under its
own keys vouched by itself, and every epoch's envelope opens. If the checks pass the row is kept and the ledger
switches. If the space can't be read — it answers `403` or `410`, or its log does not check out — the ledger and
the pointer stay as they are and the run goes on with the warning `ledger-space-unreadable` (ADR 0010, decision
7); only an unreachable relay ends the run. The pointer is followed after the ledger and personal passes, with
what pulling the personal space in this run brought.

**Moving the ledger** (`share::ledger::switch_ledger`). In one database transaction the stored `ledger_space`
and then the session's name the new space. The new space's engine state is the one `create_space` or `accept`
made, which holds no records; nothing is copied from the old space's engine state. The next pass's
`local-records` hands the mapper's records to it, and it takes them all as dirty; its pull merges the household's
records by clock. A ledger is empty when no `sync_rows` row (base or deleted clock) and no field clock carries
anything but the floor clock, so only seeded rows count as empty.

**If the store fails.** A failed commit reloads the saved state. If the reload fails too, the run is lost: the
session is dropped and the status is `locked` with `store-failed` until the keys are opened again (`settle_run`;
`sync_unlock` clears it).

**What starts a run.** PR 6's screens call `sync_now`:
- when the app opens or resumes;
- 5 seconds after the last local write;
- every 5 minutes while the app is in front;
- when the person taps Sync now.

Release 1 never syncs in the background (reversible).

## The daily copy (`copy.rs`)

At most once per local day, while Sync is on, at the start of a run:
- `VACUUM INTO` writes `<app data dir>/sync-copies/moojot-YYYY-MM-DD.sqlite3.tmp`, which is then renamed
  to the final name;
- only the newest 7 copies are kept, by file name;
- an existing copy for today means nothing to do.

This is separate from Android backup (#579; ADR 0024, decision 8).

## Commands (`commands.rs`)

Every command returns a fixed error code on failure, never a relay's text, a token or a record.

| Command | What it does |
|---|---|
| `sync_status` | `off`, `locked`, `idle`, `syncing`, `held`, `problem` or `needs-setup`, with counts (held per author, each with its `deleted` count; waiting, quarantined, review flags), the last finished run's time and the relay's host. No data. `applied` is 0: a call that runs nothing wrote no record. |
| `sync_turn_on { relay_url, token, password }` | `me` first, then by what the relay holds. **Keys and a space:** `account-has-sync`, and the screens offer "add this phone" instead. **Keys and no space** (an earlier turn-on stopped after `PUT /v1/me/keys`): the **resume**. The password must open the bundle the relay holds, or the command gives `password-wrong` and writes nothing. `setup::resume_turn_on` then makes a new recovery key, a new space and a bundle one version newer, under the same account root key and identity. **Keys held back** (`keys_held`, no keys): `keys-held`, because a phone that already uses Sync puts its keys back first. **No keys:** `setup::turn_on`. Then `put_keys` with the bundle (a `stale-version` refusal is `account-has-sync`), `create_space` with the genesis and its envelope, then `me` again: a bundle that is not the one it put (compared as canonical
JSON) is `account-has-sync`, and nothing is saved; a read-back that fails does not stop the turn-on. Then save. Returns `{ recovery_key, keystore_blob }`. Both key derivations run in `spawn_blocking`. |
| `sync_add_phone { relay_url, token, password? , recovery_key? }` | `me`: `keys-held` when the relay holds the keys back, and then no other call is made; `no-sync-account` without keys; `space-missing` without a space. Then unlock with whichever secret was given, off the runtime; `read_log` with every page and envelope; `setup::join`; save. Returns `{ keystore_blob }`. |
| `sync_unlock { keystore_blob }` | Opens the keys at start, or reports `needs-setup` (`restored-copy`). |
| `sync_now` | One run: the account step (below), then the sync. Returns the status, with `applied`: the records the run wrote. |
| `sync_decide_hold { approve }` | Applies `approve` or `deny` to the local rows and the engine first, then the account step, then the sync. A decision made while the account step fails is kept: the status is `problem`, and the next run pushes or settles what it left. Returns the status, with `applied`. |
| `sync_turn_off` | Drops the keys and the `sync_engine` row. The data, its clocks and the mapper's tables stay. The screens then clear the keystore blob. |
| `sync_check_password { password }` | The Sync screens' password meter: `{ length, score, ok }` for the password, by the rule under Password. It runs on a blocking thread and stores nothing; a failed thread rejects with `password-check-failed`. |
| `sync_generate_passphrase` | Six words from the EFF large word list (`passphrase.rs`), drawn from the OS random source, joined by single spaces. |
| `sync_space_create { kind, name, myName, summaries? }` | A household or summary space (`share/mod.rs`): `share::create_space`, then `create_space` on the relay, a new `sync_spaces` row, the space's `sync.space` and `sync.card` records written into it, and `sync.joined` into the personal space. A household refuses `already-in-household` when the ledger is not in the personal space; otherwise the ledger moves (below) and `sync.ledger` is written into the personal space last. Answers `{spaceId, kind, name}`. |
| `sync_spaces` | Every space this phone knows, personal first then by space id, then each pending join: `{spaceId, kind, name, role, members, ledger, waiting}`. `kind` and `name` come from the space's `sync.space` record and are `null` until it is readable; `waiting` is a pending join's `waiting_json` or `null`. With no session open it lists the pending joins alone (an empty list on a phone that never joined). |
| `sync_invite { spaceId, role?, history? }` | `share::invite` with the session's relay origin, `create_invite` on the relay, and the `sync.invite` record written into the personal space. Answers `{link, inviteId, role, history, expiresAt}` (the expiry the relay kept). |
| `sync_join_space { link, myName }` | `share::join_request` (a link to another relay is `relay-mismatch`, before anything is sent), `post_join`, then the pending join is remembered in `sync_joins`. Answers `{spaceId, status: "pending", safetyCode}`. |
| `sync_requests` | For each space this account administers: `list_invites`, then `share::check_requests` against the personal space's own records; a `cleared` request is deleted on the relay (`delete_join`) so the invite can take another. Answers each request with its `status` (`ready` with the invitee's name, safety code, account, role and history; `unknown`, `expired` or `cleared`). |
| `sync_admit { inviteId, code }` | Re-lists and re-checks as `sync_requests` does, then `share::admit` (a wrong code is `code-mismatch`, before any append). The `add` is appended with `append_log`; on a `409` naming `not-head` (which `relay.rs` maps outside a push to `Refused("not-head")`) the log is re-read, adopted, and the entry written once more. Then the new member's `sync.card` is written into the space, the `sync.invite` record is deleted, and the invite is deleted on the relay (a `404` there is fine). With `history: from-now`, the space's own records this phone holds (its `sync.space` and every `sync.card`) are rewritten with the same values at fresh ticks in the same batch, sealed under the new epoch the `add` started, so the new member can read the space's name and the other members' names (ADR 0004, decision 4). |
| `sync_decline { inviteId }` | `delete_invite` on the relay (a `404` still declines locally) and the `sync.invite` record deleted. |
| `sync_accept { spaceId, code }` | Reads the space's whole log and this account's envelopes, then `share::accept` once with the remembered join. The space's kind is read from its `sync.space` record, pulled read-only into a throwaway clone of the accepted state, so the kept state still pulls and applies those records in its first run. Each step then checks its own end state, so a retry resumes a failed attempt: the space is kept (an existing row is reused, not overwritten), `sync.joined` goes into the personal space only if it has none yet, and the pending join is dropped last. For a household this account can write, the ledger must be empty (`join-needs-empty-ledger`, and nothing is kept) and must not already be in another household (`already-in-household`, refused before any relay call when the join's learned role says so); then the ledger moves (only if it is not there yet) and `sync.ledger` is written (only if the pointer does not already name the space). Answers `{spaceId, kind, role, ledger}`. |
| `sync_members { spaceId }` | `share::members` over the space's log roles and `sync.card` records: each member's account id, role, name, safety code and whether it is this account. |
| `sync_remove { spaceId, accountId, dryRun? }` | Removes a member and re-signs their records (`share::members::remove`, see "Membership changes and the re-sign"): preflight from the stored state, one sync (`run_inside`: a lost run is `store-failed`, a problem after it posts nothing), the `remove` entry through `append_entry`, then one more sync whose problem does not fail the command. Answers `{spaceId, accountId, name, n, epoch, resign}` with `resign` (`{entry, resigned, skipped, unreadable}`) from that run's report for this space and entry, or `null`. With `dryRun: true` it answers `{spaceId, accountId, dryRun: true, records: [{type, id, deleted}], skipped, unreadable}` (records by type then id) and writes no entry. After `no-sync-account`: `space-unknown`, `personal-space`, `remove-self`, `member-unknown`, `not-allowed`, `missing-epoch-key`, `log-busy`, the log's code, the relay's codes. |
| `sync_leave { spaceId }` | Leaves a space (`share::members::leave`, see "Membership changes and the re-sign" and "Departure"): preflight from the stored state, in order: the space is held (`space-unknown`), it is not the personal space (`personal-space`), this account is a member (`not-a-member`), and it is not the owner (`owner-cannot-leave`). Then one sync (`run_inside`: a problem stops the command before anything is posted), the `leave` entry through `append_entry` with an empty body, the detach (`share::detach::detach_space` with reason `left`, which moves the ledger home when the space held it), and one more sync whose lost state is the only failure. An account removed meanwhile still detaches: the draft's `member-unknown`, or a refreshed log that no longer wants a leave, skips the entry. Answers `{spaceId, kind, n, ledgerMoved}`, where `kind` is the space's kind (`household` or `summary`), `n` is the leave entry's number (or the space's log head when no entry was posted), and `ledgerMoved` says the ledger was on the space. After `no-sync-account`: `space-unknown`, `personal-space`, `not-a-member`, `owner-cannot-leave`, `log-busy`, the log's code, the relay's codes. |
| `sync_set_role { spaceId, accountId, role }` | Changes a member's role to `admin`, `writer` or `reader` (`share::members::set_role`, see "Changing a role"). Preflight from the stored state, in order: the role is one of those three (`bad-role`), the space is held (`space-unknown`), it is not the personal space (`personal-space`), the target is not this account (`self-role`), the target is listed (`member-unknown`), it does not already have the role (`same-role`), a promotion to `admin` is one the owner vouched for (`keys-not-vouched`), and the log's draft check passes (its code, `not-allowed` for a refusal of the author). Then one sync, the `set-role` entry through `append_entry`, and one more sync whose problem does not fail the command. Answers `{spaceId, accountId, from, to, n, newEpoch, resign}`, with `resign` as for `sync_remove` (`null` when the change owed no re-sign). After `no-sync-account`: the codes above, `log-busy`, the log's code, the relay's codes. |
| `sync_summaries { spaceId, summaries }` | Switches the summary types a summary space shares on and off (`share/summaries.rs`, "Summary spaces"). `summaries` is a list of `openjot.month-summary` and `openretire.plan-summary`, each once, in any order; the space keeps them in that canonical order. Preflight from the stored state: the types are known (`bad-summary`), the space is held (`space-unknown`), it is a summary space (`not-summary-space`), and this account owns it (`not-allowed`). Then one sync, the `sync.space` record's `summaries` written when they change, every live record of a switched-off type tombstoned, and one more sync whose lost state is the only failure. Answers `{spaceId, summaries, deleted}`, where `deleted` counts the tombstones. After `no-sync-account`: the codes above, `log-busy`, the relay's codes. |
| `sync_shared` | The summary spaces this account reads (`shared_spaces`): every space of the session whose `sync.space` is a summary space and where this account is a member but not the owner. Read from the session only, with no relay call. Answers a list of `{spaceId, name, owner: {accountId, name}, role, plan, months, invalid}`: `plan` is the space's `openretire.plan-summary` (`{asOf, currency, netWorth, stopWork, safetyNetMonths}`) or `null`; `months` are its `openjot.month-summary` records, newest first, each `{month, currency, income, spending, categories: [{name, amount}]}`; `invalid` counts its live summary records that fail `validate_share_record`. A type the space has switched off is not listed. After `no-sync-account`: the codes above. |

Each command gets a case in `src/lib/demo/commands.ts` and `HANDLED_COMMANDS`, plus a mock in
`tests/screenshots/fixture.mjs` (AGENTS.md rule 9). The Demo answers `sync_status` with `off`, and the
other commands with a fixed code `demo`.

## Sharing (`engine/share/`, `relay_invites.rs`)

A space that more than one account uses is shared by invitation
([ADR 0010](../../../docs/adr/0010-sharing-on-the-wire-invites-the-ledger-space-and-summary-records.md)).
The operations in `engine/share/` are pure: each takes the engine state, the keys and `env` (the clock and
the randomness), and returns its value or one refusal. `relay_invites.rs` is the only part that does I/O: the
device's calls to a space's invite routes. `share/` wires the rest into the Tauri commands above and
into `sync-phone`: each command is an async function over `RelayPort + InviteRelay` that both call, writes its
share records with `write_share_records` (each field at a fresh tick of the space's device clock, one
`local-records`, then the state saved; a delete is the same path with `deleted: true`, the mapper's tombstone
form), and fails with the operation's fixed code. `setup::turn_on` (and its resume) call into `engine/share/`
through `new_space` for the personal space.

A refusal is a fixed code, never a message, a secret or a record. A record the sharing rules refuse is
`bad-record`, and a failure in the core keeps the core's own code.

| Operation | What it does | Refused with |
|---|---|---|
| `new_space` (`new_space.rs`) | The genesis entry, the keys and the device id of a new space. | `bad-state` |
| `create_space` (`create_space.rs`) | A household or summary space: its `sync.space` and `sync.card` records, and the creator's `sync.joined`, for the caller to write. A summary space defaults to `openretire.plan-summary`; a household ignores summaries. | `bad-kind`, `bad-name` (a name is 1–64 code points after NFC and trimming, with no forbidden category) |
| `invite` (`invite.rs`) | One invite, from an administrator: its link (valid for seven days) and its `sync.invite` record. The role defaults to `writer` in a household and `reader` in a summary; the history to `all` when the keys for every epoch are held, else `from-now`. | `not-allowed` (not an administrator; an administrator invite from anyone but the owner; a summary role other than `reader`), `missing-epoch-key` (history `all` without every epoch's key), `bad-time`, `bad-state`, `bad-kind`, `space-unknown` (the state holds no `sync.space` record) |
| `join_request` (`join_request.rs`) | The invitee's side of a link: the join request, its body for the relay, the safety code to read out, and the pending join to keep. | `link-invalid`, `relay-mismatch` (the link names another relay; a link without one names the default), `bad-name`, `bad-time` |
| `check_requests` (`check_requests.rs`) | The inviter's side: each open invite's join request gets a verdict. `Ready` checks out; `Expired` (now is at or past the invite's expiry); `Cleared` (its MAC or card no longer checks out); `Unknown` (no invite record on this device, or the check failed). | none: a verdict, not a refusal |
| `admit` (`admit.rs`) | Admits a `Ready` request: the `add` entry with its envelopes, and the invitee's `sync.card`. Nothing is made until the typed code matches. | `code-mismatch`, `space-mismatch`, `not-set-up`, and the log's own code when it refuses the entry |
| `accept` (`accept.rs`) | The invitee's device takes the space: checks the log against the link's genesis and inviter, opens the envelopes addressed to it, and builds its state and keys. | `bad-kind`, `space-untrusted` (the space, its log, its genesis, this account's membership or its inviter does not check out, or the inviter is no longer in the log), `code-mismatch` (the typed code's digits differ), `missing-epoch-key` (the opened envelopes do not hold every epoch from the latest `add`'s first to the head's), `envelope-not-for-account`, `unknown-epoch`, the core's code for an envelope that does not open, `bad-state` |
| `members` (`members.rs`) | The members, sorted by account id, each with its role, its name from the `sync.card` on this device, its safety code and whether it is the caller. | `space-untrusted` (a stored key is not hex; the replayed log has already checked the keys) |

The invite routes check a body before they send it and a reply after it arrives (ADR 0010, decision 4):

| Route | What it does | Refused with |
|---|---|---|
| `create_invite`: `POST /v1/spaces/{id}/invites` | Registers an invite. The reply must be exactly an `invite_id` (32 hex characters) and a positive `expires_at`. | the body's rule code (never sent), `relay-bad-reply`, `invite-exists`, `too-many-invites`, `already-member`, `invite-used` (a 409 with that word), the space's failure |
| `list_invites`: `GET /v1/spaces/{id}/invites` | The open invites, each with its join request when one waits. | `relay-bad-reply`, the space's failure |
| `delete_invite`: `DELETE /v1/spaces/{id}/invites/{invite_id}` | Declines or cancels an invite. The reply must be exactly `{deleted: true}`. | `invite-missing` (a 404), `relay-bad-reply`, the space's failure |
| `post_join`: `POST /v1/spaces/{id}/invites/{invite_id}/join` | Sends the join request, whose account must be the caller. | the body's rule code (never sent), `account-not-caller` (a 403), `invite-missing` (a 404), the four 409 words above, `relay-bad-reply` (not a `pending` status) |
| `get_join`: `GET /v1/spaces/{id}/invites/{invite_id}/join` | The caller's own request, `pending` while it waits. | `invite-missing` (a 404), `relay-bad-reply`, the space's failure |
| `delete_join`: `DELETE /v1/spaces/{id}/invites/{invite_id}/join` | Clears a pending request and keeps the invite open. The reply must be exactly `{deleted: true}`. | `invite-missing` (a 404), `relay-bad-reply`, the space's failure |

"The space's failure" is the space routes' own mapping (`failure_of`), which `create_invite` and `list_invites`
also take for a 404. A 404 is `invite-missing` only on a route that names an invite. The four 409 words and
`account-not-caller` are ADR 0010's. A 403 on `create_invite`, `list_invites` or `delete_invite` is `not-allowed`.
`apps/relay` builds the invite routes (#1536 merged them under `apps/relay/src/core/invites.ts`,
`apps/relay/src/core/join.ts` and `apps/relay/src/core/route.ts`); the client's paths, 409 words and reply shapes
were checked against them by reading. No test here checks these routes against a server.

Tests: `cargo test --lib sync::engine::share` runs each operation with its refusals, the hostile cases (a changed
MAC or card, a genesis, inviter or space that does not match, a log that does not replay, a link to another
relay) and the household, summary and admin rounds, each run through both sides. `cargo test --lib
sync::adapter::relay_invites` runs each route against a loopback server, each reply and each refusal.

## Membership changes and the re-sign

Removing a member (and, in later steps, the entries that take writing away) leaves the removed
member's changes signed under an epoch they still hold keys for. The writer of such an entry
re-signs those changes under the current epoch, with the entry as their cause, so the space stays
readable without the removed member (ADR 0004, decision 3; cli ADR 0095, section 10, D2–D5). The
pure half is `engine/share/resign.rs`; the adapter half is `share/entry.rs` (posting), `share/resign.rs`
(scanning and pushing) and `share/duties.rs` (when it runs). `sync_admit` keeps its own path, with
`adopt_own_entry` shared.

**Posting an entry (`append_entry`).** At most twice: read the whole log and adopt it
(`refresh_log`); skip when the entry is no longer wanted over the fresh head; draft it
(`draft_entry`, refusals mapped by `entry_code`: `forbidden` to `not-allowed`, `bad-target` and
`unknown-author` to `member-unknown`); record the owed re-sign; append; adopt the entry here (opening
this account's own envelope of any new epoch) and keep its envelopes with the state. The owed list is
the space's `sync_spaces.resign_json` column (`share/owed.rs`): a JSON array of `{n, cutoff}`,
ascending, `NULL` as empty, each change its own transaction. It is written **before** the post, with
`cutoff` the space's `highest_seq` after the pull just before authoring, so a crash after the post
still owes the re-sign. Only the device that wrote the entry re-signs it.

**The lost-reply rule.** A `not-head` refusal drops the owed item, re-reads the log and drafts once
more (the target may be gone: `member-unknown`); a second `not-head` is `log-busy` with nothing owed.
An unreachable relay or a `relay-bad-reply` keeps the item — the entry may have landed — and gives
that code. Any other refusal (a 4xx that certainly stored nothing) drops it. The next run's duty
keeps a kept item only when the log still holds this account's entry at that `n` (see below), so a
lost reply whose entry never landed is dropped then.

**The duty.** In a non-personal pass, after the pull (step 5 of "One sync run"), `run_duties` runs
the space's owed items in ascending `n`, and the pass pulls once more when one pushed. An item runs
only when the log holds entry `n`, this account wrote it, this account still administers the space at
the head, and entry `n` still owes a re-sign over the prefix before it (`owed_runs`); otherwise it is
dropped (the post never landed, or the right is gone). A finished item is dropped and reported in the
run report (`duties.resigned`: `{spaceId, entry, resigned, skipped, unreadable}`). The report and
`departed` are always on the `Status`, the last run's, reset at each run's start like `warnings`.

**The re-sign loop.** Each round scans the relay from seq 0 (`scan`, page by page through
`validate_pull_response`, a later page replacing an earlier blind id, a page that does not move the
cursor `relay-bad-reply`, no page cap), selects the targets' changes at or before the cutoff in seq
order, and drops blinds already done. Each candidate is classified in this order: its log head must
be a known head older than entry `n` (else unreadable); its `seq` held, quarantined, waiting or
pending here is skipped and counted; its signature must verify under its author's former key — the
last key the prefix replay listed for them, which a leaver keeps from before they left (else
unreadable); its epoch's keys must decrypt it to fields that check (else unreadable; a tombstone
readies as it is). Ready changes are sealed as they are — same type, id, fields with their clocks and
device — under the current epoch, signed at the current head with `cause` entry `n` and `base_seq`
the scanned seq; a blind id that does not reproduce is unreadable, a failed self-check is
`self-check-failed`, and no current-epoch keys is `missing-epoch-key`. Batches hold at most 500
changes and 4 MiB of ciphertext. The push answers decide the rest: success never counts a round;
`409` stale rescans, and a `422` `wrong-epoch` refreshes the log and recomputes the round, at most
three such rounds (`resign-conflict`); a `422` `cause-refused` with an index refreshes the log, then
drops that change and resends the batch without it — unless this account no longer administers the
space, when the rest counts unreadable and the re-sign ends; a `422` with no usable index, and an
ordinary `relay-refused`, are `resign-refused`; anything else gives its own code. The summary counts
the last scan with the refused-for-good and demoted-rest changes unreadable. A re-sign is idempotent
(a re-signed change's author is this account now, so a rerun's scan drops it) and resumable (the item
stays owed until the summary returns). A duty failure that is `relay-unreachable` or `store-failed`
stops the run; every other one is the warning `resign-incomplete` and the item stays owed.

**Removing a member (`sync_remove`).** Preflight from the stored state, in order: the space row
exists (`space-unknown`), it is not the personal space (`personal-space`), the target is not this
account (`remove-self`; the caller leaves instead), and the target is listed (`member-unknown`,
reading their `sync.card` name for the reply). Then one sync, `append_entry(Remove, {account_id})`,
and one more sync; the first run's problem fails the command and posts nothing, the second's does not
(the entry stands, and `resign` is then `null`). The dry run (D16) runs one sync, then the scan and
classify with the member as the only target, `n` the next entry number and cutoff the highest seq;
it writes no entry and pushes no re-sign, and refuses a draft the log would refuse as the real run
does. New fixed codes in this step: `personal-space`, `member-unknown`, `remove-self`, `log-busy`,
`entry-missing`, `resign-refused`, `resign-conflict`; the new run warning is `resign-incomplete`.

**The automatic rotate (Duty 1, cli ADR 0095, section 10).** A leave, or a removal, names the leaver in the log's
`rotation_pending` (`engine/share/depart.rs`, `needs_rotate`). On a fresh log, the next run in that space posts the
`rotate` when this account administers the space at the head and the pending list is not empty: `run_duties` calls
`append_entry(Rotate)` with the wanted check repeated over the fresh head (the list is still pending and this account
still administers it). The entry records the re-sign it owes before the post, so the re-sign loop of the same pass
re-signs the leaver's records. A deleted space posts nothing. The rotate is reported as `duties.rotated`
(`{spaceId, n}`). A relay or store failure stops the run; another refusal, such as `log-busy`, is the warning
`rotate-incomplete`, and the rotate waits for the next run.

**Leaving a space (`sync_leave`).** The member's own side of the same sequence (cli ADR 0095, section 11). Preflight
from the stored state (see the command table), then one sync, the `leave` entry, the detach (`share::detach::detach_space`,
reason `left`) and one more sync for the personal space. The leave entry's empty body is drafted by `draft_entry`
as `Kind::Leave`, which re-signs nobody: the rotate that follows names the leaver. The leaver's ledger, when the
space held it, moves to the personal space as the detach describes ("Departure"), so the leaver keeps its rows.
`sync-phone leave` takes `{"spaceId"}` and answers `{"ok":true,"spaceId","kind","n","ledgerMoved"}`.

**Changing a role (`sync_set_role`).** Cli ADR 0095, section 11a, and ADR 0004, decision 2. The preflight and its codes are in the
command table. Then one sync, `append_entry(SetRole, {account_id, role})`, whose wanted check repeats over the fresh head (the member
is still listed at another role, else `same-role` or `member-unknown`), and one more sync. A change that moves a member down the order
(owner, admin, writer, reader), or to or from `emergency`, starts a new epoch (`takes_right_away`). A re-sign is owed only when the
member can no longer write, a writer or admin moved to `reader` or `emergency` (`takes_writing_away`): the entry's targets are then the
member, and the second sync runs the re-sign as a duty. So `resign` is `null` when nothing was owed; when the second run does not
report it, the summary is zero at this entry, and the re-sign stays owed for the next run. A promotion from `reader` to `writer`
starts no epoch. `sync-phone set-role` takes `{"spaceId","accountId","role"}` and answers `{"ok":true,"spaceId","accountId","from","to","n","newEpoch","resign"}`.

**A demoted ledger holder goes home (`demoted_ledger_home`).** Cli ADR 0095, section 11a, and reversible. After the pull of the
ledger space's own pass (when the log step succeeded), when this account's role there cannot write (`reader` or `emergency`), the personal space tombstones its
`sync.ledger` pointer (when live and naming that space) and `move_ledger_home` moves the ledger to the personal space with its rows,
local edits included, each marked dirty for the personal space's push. The household stays joined: no rows are dropped and no
`sync.joined` is tombstoned, so `spaces` still lists it with its role and `ledger: false`. The move sets the run's `personal_stale`, so
the personal space's pass pushes the tombstone and the moved rows in the same run. A later promotion does not move the ledger back.
The household's own pass is a reader's: `writes_in` is false, so it pulls and pushes nothing there, and a dirty record left in the
household cannot cause a `relay-unauthorized`.

## Summary spaces (`share/summaries.rs`, #1357 E2c-5)

A summary space (`sync.space` of kind `summary`, ADR 0010, decisions 6 and 8) is written by its owner, whose apps write the
switched-on summary records on each run; a reader's apps list what the space shares with them.

**Duty 3, the month summaries.** In a summary space this account owns, with `openjot.month-summary` switched on, the run's last
duty (after the re-signs, `duties.rs`) brings the space's month records up to date with the local ledger, when the log is fresh.
`build_month_summaries` computes the twelve months that end with this phone's current month. Each month uses the app's budget
totals: the income that counts as income (`counts_as_income`), and the spending, each record less its non-budget part
(`record_non_budget`). The record's id is the month, so it holds one currency, the one with the most records that month. Its
categories are the spending categories' non-zero totals, counted as the app's category totals count them (`analytics.rs`: a
split record gives each of its legs, and a split record with a non-budget part gives none), named by the English name, else the
Thai one. A category neither name can give is left out of the list. The list is largest first and at most 50. A month whose
record is missing or different is written dirty, so the push step sends it. A live month record the ledger no longer summarises
(no spending or counted income that month, or a month older than the twelve) is
tombstoned. When the summaries cannot be computed the run warns `summary-incomplete` and deletes nothing. Each space the run
changed is reported as `duties.summaries` (`{spaceId, written, deleted}`).

**Switching types on and off (`sync_summaries`).** The owner's `sync.space` takes the new list, and every live record of a type
that is switched off is tombstoned in the same command. A reader's next pull applies that tombstone, unless the reader's device
holds the change (below).

**Reading (`sync_shared`).** Local state only. A reader lists only the types the space currently switches on, and counts the
live summary records that fail `validate_share_record` as `invalid`.

**Held changes: a known gap (2026-12-10).** A reader's run applies the owner's changes through the mass-change rule (ADR 0002,
decision 4): an author's changes that are more than a fifth of the non-sync records the device holds, or more than 500 at once, wait for the person's
approval. A month update, or a switch-off, in a small summary space is such a change, so the reader keeps the old view. The
approval path does not reach a summary space: `sync_decide_hold` applies the decision to the ledger space alone (the run's space starts
there, `Run::new` in `driver.rs`), and `status.held` counts the ledger's held changes only. Creating a month is not held (a create never counts), so
the first summary reaches a reader. The journey `a_summary_space_shares_its_month_summaries_with_a_reader_and_follows_their_changes`
therefore checks the owner's side of an update and of a switch-off, and not the reader's view of them. Whether summary spaces are
exempt from the mass-change rule, or get their own approval, is open.

## Tests

All run with `cargo test --lib sync::adapter`, with no network:

- **`json.rs`:**
  - depth 64 is read and 65 is refused;
  - the `RawValue` key is refused;
  - with repeated keys, the last one wins;
  - `9007199254740993` and `1.5` read as JavaScript reads them;
  - 8 MiB + 1 byte is refused.
- **Two phones:** two `SyncService`s over two in-memory databases (`init_db`) and one `TestRelay`:
  - turn on A, add phone B, write records on A, run both: B's rows equal A's (the mapper's round trip);
  - edits on both phones converge;
  - a `409` round: the pushing phone retries and is left with nothing dirty, and the other phone's receipt of that
    edit is `a_stale_push_reaches_the_other_phone`;
  - a hold that B denies;
  - turning off keeps the data.
- **`relay.rs`:** the pull page asks for 100 changes; a bundle the device makes has the shape the CLI reads, and a
  malformed one is refused before anything is sent; the `me` reply, the log page and the small replies are read
  strictly (required and optional members only).
- **Leaving and departure (#1357, E2c-3):** `engine/share/member_tests.rs` checks `departure_of` (the personal space and
  an active member never depart; a removal reads `removed`; a leave reads `left`; a member added back after a leave departs
  again only when removed again) and `needs_rotate` (the owner while a leaver waits; a writer never). `phone_tests/members.rs`
  runs two journeys: B leaves, its ledger comes home with its rows, A's next sync posts the rotate and re-signs B's record,
  and B cannot read A's later note (`leaving_a_household_moves_the_ledger_home_and_an_admins_next_sync_rotates_and_resigns`);
  and A removes B, whose next sync detaches the household as `removed` and keeps its rows on its personal space
  (`a_removed_members_next_sync_detaches_the_space_and_moves_the_ledger_home`).
- **Summary spaces (#1357, E2c-5):** `share/summaries.rs` has seven unit tests of the month computation (`cargo test --lib
  sync::adapter::share`): the totals, the twelve-month window, the budget's own rules for income and non-budget spending, the
  category list, the currency choice, a category no share name can hold, and the fixed-point amounts. `phone_tests/members.rs`
  runs `a_summary_space_shares_its_month_summaries_with_a_reader_and_follows_their_changes`: a reader sees the owner's first
  month, a reader, a non-owner, an unknown space and a personal space are each refused, `duties.summaries` reports each write
  and the unchanged sync that writes nothing, a switch-off tombstones the month, and a relay search finds no note, category name
  or amount as text. The reader's view of the owner's later changes is not checked (see Summary spaces).
- **Crash safety:** a failed commit after `Apply` leaves the stored state and the rows consistent, and
  the next run brings the same rows.
- **A restored copy:** a blob whose device id differs gives `needs-setup` (`restored-copy`).
- **The account step and the resume:** a relay that holds the keys back gets the phone's bundle before the sync, a
  `stale-version` put-back still syncs, and a put-back the relay fails stops the run with its code
  (`a_run_puts_back_the_keys_a_restored_relay_holds_back_and_then_syncs`). A partial turn-on resumes with the same
  password and a phone added with the new recovery key syncs (`a_partial_turn_on_resumes_...`); a wrong password writes
  nothing (`password-wrong`); keys with a space refuse with `account-has-sync`. `keys-held` refuses `turn_on` and
  `add_phone` with no call after the account read.
- **Status and review:** a held batch counts its deletes, a run reports the records it wrote (and a status reports 0),
  and two phones that compare devices leave no review flag (`two_phones_that_compare_devices_leave_no_review_flag`).
  The devices-disagree push is `a_comparison_that_disagrees_sends_its_device_push_before_the_run_stops` in `driver.rs`.
- **Refusal paths:** 401 and 403, 5xx, a refused redirect (not followed), a body over the cap, and malformed or
  non-strict replies, each over a loopback server (`relay.rs`); the number edges and non-JSON forms (`json.rs`); and
  `sync-already-on`, `no-sync-account` and `space-missing` (`commands.rs`). `secret-missing` has its own test.
- **Nothing readable reaches the relay.** After a run, search every byte the `TestRelay` stored for a
  record's memo text and its amount as text. Neither is there. This is the issue's "Done when" grep,
  done in a test.
- **One HTTP test, `#[ignore]` by default:** `sync::adapter::tests::the_exchange_over_the_http_relay_converges`.
  It needs `RELAY_URL` and `RELAY_TOKEN` and fails without them. Start the relay in `apps/relay` with
  `bun src/bun/cli.ts serve`, with `RELAY_DATA` set to a scratch directory, `RELAY_PORT`, and a `RELAY_TOKEN` of
  32 characters at least. Then run `cargo test --lib -- --ignored --exact` with the test's path, and `RELAY_URL`
  set to the relay's origin. The test removes nothing from the relay's directory; delete the scratch directory
  when done.

## The headless phone (`sync-phone`)

`sync-phone` is a second binary of the crate (`src/harness/sync_phone.rs`, built with `--features sync-harness`). It is the phone
the sync end-to-end journeys drive (#1383). One process runs one command against one phone directory:

```text
sync-phone <dir> <command>      stdin: one JSON object; an empty stdin is {}
```

A phone directory holds `moojot.sqlite3`, opened with the app's own `init_db`, and `keystore`: the keystore blob's text, which
stands in for what the Android Keystore seals. The daily copies go to `<dir>/sync-copies`, which is where `sync_now` puts them
with the app data directory standing in for `<dir>`. Secrets come only on stdin, never in argv.

- **Start of every command.** The database is opened, then the keys are unlocked as the app's boot does (`sync_unlock`,
  `docs/sync-screens.md` section 6). A `keystore` that is there opens them. A missing one takes the restored-copy path, as a
  database copied from another phone does. A `keystore` that is there but cannot be read stops the command with
  `keystore-unreadable`, and the state is kept: the app's keystore `error` state, not its `unreadable` one, which drops the
  state. Unlike the app's boot step 2, the phone does not clear a `keystore` it finds while Sync is `off`; only `turn-off`
  removes it.
- **stdout** is exactly one JSON line. Exit 0 is `{"ok":true, ...}`. Exit 1 is `{"ok":false,"error":"<code>"}`, where the code is
  the adapter's own (`password-wrong`, `password-weak`, `bad-relay-url`, `account-has-sync`, `relay-unreachable`, ...) or one of
  the headless phone's: `sql-failed`, `record-failed`, `delete-failed`, `post-failed`, `store-failed`, `keystore-failed`,
  `keystore-unreadable`. Exit 2 is `{"ok":false,"error":"usage"}` for a bad command, unreadable stdin or a missing field, with
  one line of reason on stderr. The reason names a field, never its value, and the stdin is never echoed.
- **stderr** is for logs only. It never holds the password, the recovery key, the token, the keystore blob or a record.

| Command | stdin | Reply, and what it does |
|---|---|---|
| `turn-on` | `{"relayUrl","token","password"}` | `{"ok":true,"recoveryKey"}`. `sync_turn_on`. Writes `keystore` atomically, mode 0600. The only reply that carries a secret. |
| `add-phone` | `{"relayUrl","token","password"?,"recoveryKey"?}` | `{"ok":true}`. `sync_add_phone`. Writes `keystore`. |
| `sync` | `{}` | `{"ok":true,"status"}`. `sync_now`: one run, then the status it leaves. |
| `decide` | `{"approve":true\|false}` | `{"ok":true,"status"}`. `sync_decide_hold`. |
| `status` | `{}` | `{"ok":true,"status"}`. `status_of`. |
| `turn-off` | `{}` | `{"ok":true}`. `turn_off`, then `keystore` is removed. |
| `sql` | `{"sql"}` | `{"ok":true}`. `execute_batch` on the phone's connection, so the sync triggers fire as they do for any write. |
| `upsert-record` | a `RecordInput` | `{"ok":true,"id"}`. `db::save_typed_record`, the record sheet's save (`save_record`). |
| `delete-record` | `{"id"}` | `{"ok":true}`. `commands::delete_record_in_db`. |
| `post-recurring` | `{"today":"YYYY-MM-DD"}` | `{"ok":true,"posted"}`. `db::post_due_recurring`. |
| `device-id` | `{}` | `{"ok":true,"deviceId"}`: the open session's device id, or else the stored state's. `null` when neither has one, which is a restored copy until it is added back. |
| `space-create` | `{"kind","name","myName","summaries"?}` | `{"ok":true,"spaceId","kind","name"}`. `sync_space_create`. |
| `spaces` | `{}` | `{"ok":true,"spaces"}`. `sync_spaces`. Works with no session open (a fresh phone answers an empty list). |
| `invite` | `{"spaceId","role"?,"history"?}` | `{"ok":true,"link","inviteId","role","history","expiresAt"}`. `sync_invite`. |
| `join-space` | `{"link","myName"}` | `{"ok":true,"spaceId","status","safetyCode"}`. `sync_join_space`. |
| `requests` | `{}` | `{"ok":true,"requests"}`. `sync_requests`. |
| `admit` | `{"inviteId","code"}` | `{"ok":true,"spaceId","inviteId","accountId"}`. `sync_admit`. |
| `decline` | `{"inviteId"}` | `{"ok":true,"inviteId","spaceId","deleted"}`. `sync_decline`. |
| `accept` | `{"spaceId","code"}` | `{"ok":true,"spaceId","kind","role","ledger"}`. `sync_accept`. |
| `members` | `{"spaceId"}` | `{"ok":true,"members"}`. `sync_members`. |
| `remove` | `{"spaceId","accountId","dryRun"?}` | `{"ok":true,"spaceId","accountId","name","n","epoch","resign"}`. `sync_remove`. With `dryRun: true`: `{"ok":true,"spaceId","accountId","dryRun":true,"records","skipped","unreadable"}`. |
| `leave` | `{"spaceId"}` | `{"ok":true,"spaceId","kind","n","ledgerMoved"}`. `sync_leave`: the leave entry's number, or the space's log head when no entry was posted, and whether the ledger moved home. |
| `set-role` | `{"spaceId","accountId","role"}` | `{"ok":true,"spaceId","accountId","from","to","n","newEpoch","resign"}`. `sync_set_role`: the role change's entry number, whether it starts a new epoch, and the re-sign it owed (`null` when none). |
| `summaries` | `{"spaceId","summaries"}` | `{"ok":true,"spaceId","summaries","deleted"}`. `sync_summaries`: the types the space now shares, in their canonical order, and how many live records of a switched-off type were tombstoned. A missing `summaries` is a usage error. |
| `shared` | `{}` | `{"ok":true,"shared"}`. `sync_shared`: the summary spaces this account reads, with their months and `invalid` counts, from the session alone. Needs a session: `no-sync-account` otherwise. |

The `token` of `turn-on` and `add-phone` must be given as a key, and its value is text, `null` or `""` (no token). `password`
and `recoveryKey` may be absent or `null`.

`sync`, `decide`, `turn-on` and `add-phone` call `commands::run_command`, `turn_on_command` and `add_phone_command`.
The sharing commands call the matching `share::commands::*_command`, and `spaces` and `members` call
`share::spaces_list` and `share::members` on the open session. `phone::run` therefore takes a
relay over `InviteRelay`, not only `RelayPort`.
`sync_now`, `sync_decide_hold`, `sync_turn_on` and `sync_add_phone` wrap the same functions, so a change to one reaches the
other. The relay each command reaches is built from the origin and the
token, as `HttpRelay::new` builds it in the app; the binary passes `HttpRelay::new`, and the tests pass an in-memory relay.

`cargo test --lib sync::adapter::phone` runs the phone's flows in-process over `TestRelay`: two phones over one relay, the
recovery key, a wrong or weak password, a copied database, the record and recurring commands, a held batch, turn-off, the
usage exits and an unreadable keystore. No test touches the network.

## Decided where the design was silent (PR 5b)

Each decision is in the code, and the test that holds it is named where one does.

- **Random source.** `OsRandom` draws from `rand_core`'s `OsRng`. A source that fails returns fewer bytes, which the
  core reports as `random-length`.
- **Clock.** `now_ms` is the wall clock in milliseconds. Only the adapter reads it; the engine gets it through `Env`.
- **Status.** The JSON is camelCase: `state`, `problem`, `reason` (`restored-copy`, with `needs-setup`), `held` (one
  `{author, count, deleted}` per held author, where `deleted` counts the held changes that delete their record; the
  device's own `sync.*` bookkeeping is held with its author's changes but not counted), `waiting`, `quarantined`,
  `reviewFlags`, `lastRunAt`, `relayHost`, `notice`, `warnings` (a run's warnings, by fixed code) and `applied` (the
  records the call wrote: a run's count, else 0). While a run holds the session, `sync_status` answers `syncing` without
  waiting for it.
- **Fixed codes.** A command fails with one of: `bad-relay-url`, `password-weak`, `account-has-sync`,
  `sync-already-on`, `no-sync-account`, `keys-held`, `space-missing`, `secret-missing`, `store-failed`,
  `setup-failed` (a key derivation that could not be joined off the runtime), `password-check-failed`,
  `random-length`, the relay's codes
  (`relay.rs`) and the setup's codes (`setup.rs`: `password-wrong`, `recovery-wrong`, `keys-corrupt`,
  `space-not-yours` and the rest). A relay's text never reaches an error.
- **Password.** `password.rs` holds the CLI's rule (`apps/cli/src/sync/keys/password.ts`): the password is normalised to
  NFC, has 12 to 1024 code points, and zxcvbn (`zxcvbn` 3.1.2, default features off) scores it 4 out of 4. Above 1024
  code points zxcvbn does not run, and the score is 0. zxcvbn reads only the first 100 characters of its input, so a
  longer password is scored on that prefix. `sync_turn_on` refuses `password-weak` before any relay call, and
  `sync_check_password` answers the same check for the meter. Neither the password nor zxcvbn's feedback is logged or
  returned. (`turn_on` tests `a_short_password_and_a_second_turn_on_are_refused_with_fixed_codes` and
  `a_twelve_character_weak_password_is_refused_before_anything_reaches_the_relay`; `password.rs` tests the score.)
- **Unlock.** A missing, malformed or unopenable keystore blob, a saved state that does not read, and a device id that
  the blob and the state do not share are all `restored-copy`: the engine state is dropped, the phone gets a new
  device id in the same transaction (`drop_restored`), and the status says `needs-setup`. `sync_unlock` takes `null` for a phone that kept no blob. (`a_phone_restored_from_a_copy_needs_setup_and_keeps_its_records`.)
- **Add this phone.** Refused with `sync-already-on` while the phone has a working state; allowed once the state was
  dropped. It joins the first space the account has. A relay that holds the account's keys back refuses it with
  `keys-held`, and makes no other call (`add_phone_is_refused_keys_held_and_the_relay_gets_no_other_call`).
- **A partial turn-on is resumed.** Keys on the relay with no space is the state a turn-on leaves when its space
  request fails after `PUT /v1/me/keys`. The next turn-on opens the bundle with the password the person typed, and
  makes the keys again under the same account root key and identity, with a new recovery key (the first was never
  shown) and a new space. The bundle is one version newer, so the relay takes it. A `stale-version` on that put means
  another device moved the account: `account-has-sync`. (`a_partial_turn_on_resumes_with_the_same_password_and_a_phone_added_with_the_new_key_syncs`.)
- **Turn-on read-back.** After `create_space`, the turn-on reads `me` again. A bundle other than the one this turn-on put
  means another phone set the account up first, so this phone saves nothing and gives `account-has-sync`. A read-back
  that fails proves nothing, and the keys and the space are already on the relay, so the turn-on goes on, saves and
  gives the recovery key (`a_turn_on_whose_read_back_fails_still_saves_and_gives_the_recovery_key`); the two-phone check
  is then skipped. If another phone resumed the same account in that window, the recovery key shown here may not open
  the bundle the account now holds (the account root key is the same). The read-back narrows the race between two phones; it does not close it (see Deferred). (`a_turn_on_that_finds_another_bundle_after_its_create_saves_nothing`,
  and its resumed form `a_resumed_turn_on_that_finds_another_bundle_after_its_create_saves_nothing`.)
- **Key derivation and secrets.** Argon2id runs in `spawn_blocking` for `turn_on`, the resume and both unlocks, so no
  runtime thread waits on it. The password, the recovery key and the token are wrapped in `Zeroizing` as the command
  receives them. The keystore blob's `ark` and `token` are read into `Zeroizing` as they are parsed: zeroize's `serde`
  feature is off, so the wrap happens in the deserializer.
- **The device record.** The engine's `sync.device` records are never mapped, held or flagged, so they are not counted
  in `reviewFlags`. A `devices-disagree` comparison answers its own requests (the device record's push) before it
  stops the run, so that push goes out in the run that found the disagreement.
- **Push rounds.** After a `409` the run pulls, as the engine asks, and prepares again. At most three stale rounds per
  run; the fourth stops the push quietly, and the next run sends again. The push phase ends when a prepare sends no
  batch, so a record that cannot be pushed yet cannot keep it going. (`a_stale_push_is_pulled_and_pushed_again_in_the_same_run`.)
- **Re-append.** One round per run: an `AppendLog` and the `FetchLog` after it. A second `AppendLog` ends the run with
  `relay-log-behind`. (`a_relay_that_stays_behind_ends_the_run_after_one_round_of_appends`.)
- **Superseded.** A `superseded` refusal is an ordinary verdict: the adapter neither flags it nor reports it.
  (`a_superseded_verdict_is_not_flagged_and_stops_nothing`.)
- **Holds.** The device's `sync.*` records are held with their author's changes, as the engine holds them, and are
  not counted in the status. Deny keeps the device's own versions and clears the holds. (`a_hold_is_counted_per_author_and_a_deny_clears_it`.) A
  decision made while `me` fails is kept on the phone, and the next run pushes or settles it
  (`an_approve_made_while_the_relay_is_unreachable_is_kept_and_the_next_run_settles_it`,
  `a_deny_made_while_the_relay_is_unreachable_is_kept_and_the_next_run_pushes_the_phones_versions`).
- **Daily copy.** The date is the phone's local date (`chrono::Local`). A failed copy sets the notice `copy-failed`, and the run goes on.
- **Flags.** Each run flags the rows the mapper skipped, with their reasons, and the LocalRefused records the engine
  returns. A flag is not cleared when its row becomes pushable (see Deferred).
- **Relay per run.** The session keeps the origin and the token in memory. Each run builds its `HttpRelay` from them,
  so no client outlives its run.
- **Store failure.** A failed commit reloads the saved state and stops the run with `store-failed`. The state is saved
  in the same transaction as the rows it covers, so a crash never leaves the cursor ahead of those rows.
  (`a_failed_commit_after_an_apply_leaves_the_rows_and_the_state_as_they_were`.)
- **Turn off.** `sync_turn_off` drops the row and the keys, and clears a lost state. The records, their clocks and
  the mapper's tables stay.
  (`turning_off_keeps_the_data_and_drops_the_keys`.)
- **Nothing readable reaches the relay.** Every byte the in-memory relay stores is searched for a record's memo and
  its amount (`nothing_readable_reaches_the_relay`).

- **Sharing commands.** Each is an async function over `RelayPort + InviteRelay` in `share/`, called by
  its Tauri command and its `sync-phone` command alike. A command with no session open is `no-sync-account`; a
  space this phone holds no row for is `space-unknown`; an `accept` with no remembered join is `join-missing`. The
  admit retry takes only `not-head` from `append_log` as its cue, and tries once more after re-reading the log. `sync_spaces` lists the personal space with null kind and name (it has no `sync.space` record) and one
  member (itself). (`three_accounts_share_a_household_ledger`, `a_summary_space_accepted_as_a_reader_moves_no_ledger`,
  `sharing_refusals_name_their_codes`.)
- **The creator's second phone.** `share::accept` refuses an account no `add` names, so the phone of the household's
  creator following its own `sync.ledger` pointer repeats accept's checks in the driver (genesis hash, membership
  under its own keys vouched by itself, every epoch opened) instead of calling it. An account an `add` brought in
  goes through `accept` itself. (`a_second_phone_of_the_creator_switches_its_ledger_by_the_pointer`.)
- **An empty ledger.** `ledger_is_empty` also reads `sync_field_clocks`: a seeded row the person edited keeps the
  floor as its base but carries the edit's clock as a field clock, and it is not a seeded row any more.

### Deferred

- **The whole state, written after every step.** The state JSON holds every record, so a large book costs a full
  write per step. The mapper's rows are written in the same transaction, so the cost is time, not correctness.
- **Flags that outlive their rows.** A row the mapper skipped keeps its flag when it later becomes pushable, until the
  person edits it. Clearing it needs a set-difference on each run; not in this PR.
- **`Input::Bundle`.** The run does not feed a served bundle to the engine. A bundle is read once, at unlock or join.
  - The stored `bundle_json` is never refreshed. The account step puts it back as it was stored, and a bundle the relay
    serves later is not kept.
  - `me.keys` is not fed to the engine in a run. The account step reads only `keys_held`.
  - Once a password change exists, the account step could put back a bundle with the old wrap, because the stored
    bundle is never refreshed.
- **The live socket and the hosted relay.** As in Scope above.
- **The relay creates the space and its reply is lost.** The phone then saves nothing. A later turn-on is refused
  `account-has-sync` only once `me.spaces` lists the space, and Add this phone works, but the person never saw the
  recovery key. Release 1 has no command to make a new one. On the hosted relay `me.spaces` can lag the create, so a
  quick retry can still make a second space.
- **Two phones that set up at once.** The read-back after `create_space` narrows the race between two phones setting up
  at the same moment, but does not close it: both may create a space before either re-reads `me`.
- **`move_old_floor` runs two UPDATE scans on every start.** It scans `sync_rows` and `sync_field_clocks` with no
  index on the clock it matches. Measured on a scratch database of 10,000 tags (10,140 `sync_rows`, no field clocks),
  one call took 5.5 to 6.2 ms in a debug build, over three calls. The code is unchanged.
