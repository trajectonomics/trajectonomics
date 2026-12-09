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
├── mod.rs        SyncService: the one owner of the engine state, the keys and the relay settings,
│                 behind one Mutex, so one sync runs at a time
├── json.rs       the one reader for JSON from a relay
├── relay.rs      RelayPort (the seven calls) · HttpRelay (reqwest) · status → outcome
├── store.rs      the device-only table sync_engine: engine state, bundle, relay URL, account id
├── keys.rs       the secrets in memory, and the keystore blob's format
├── driver.rs     one sync run
├── copy.rs       the daily copy
└── commands.rs   the Tauri commands
```

## The JSON reader (`json.rs`)

Every relay body is read by one function, `read_relay_json(&[u8]) -> Result<JsonValue, &'static str>`. It
reads JSON the way the TypeScript clients' `JSON.parse` does, so both clients judge the same bytes
the same way (#1419).

- **Direct to `JsonValue`.** It implements serde's `Visitor` for core's `JsonValue` and never builds a
  `serde_json::Value`. With serde_json's `raw_value` feature (Tauri turns it on), `Value` reads an
  object whose one key is `$serde_json::private::RawValue` as raw JSON text. The reader refuses that
  key.
- **Numbers as JavaScript reads them.** Each number becomes an `f64`. A value that is a whole number
  within ±(2^53 − 1) is `Int`; any other value is `Float`, and the core refuses it later.
- **Repeated keys:** the last value wins.
- **Limits:** the body is at most 8 MiB and the nesting at most 64 levels (the engine's
  `MAX_VALUE_DEPTH`). Past either, the body is refused.
- **A lone surrogate** (`"\ud800"`) refuses the whole body, because serde_json cannot read one. The
  TypeScript clients refuse only the field. Only a hostile relay sends one.

The adapter hands the engine `to_serde(&value)`, a `serde_json::Value` built in code, which no hostile
key can steer.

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
  `Authorization: Bearer <token>`. It returns each reply with its `Sync-Generation` header.
- **Before sending:** every request body is checked with core's wire validators (`wire_push`,
  `wire_log`, `wire_pull`).
- **On reply:** every body is read by `json.rs` and checked by core's validators (`wire_pull_response`
  and the rest). A body that fails is `relay-bad-reply`, never a value.

Status mapping:

| Answer | Outcome |
|---|---|
| 2xx | the decoded reply |
| 409 on push | `stale(ids)`, then the engine's `push-stale` |
| 401, 403 | `relay-unauthorized` |
| 404 on a space | `space-missing` |
| 410 | the engine's `space-deleted` |
| 5xx, a timeout, or no connection | the engine's `unavailable`; the run stops with `relay-unreachable` |

A relay's own error word is never shown and never stored.

The tests use a `RelayPort` over the engine's in-memory `TestRelay`. Make that relay `pub(crate)` under
`#[cfg(test)]` so the adapter's tests can reach it.

## What is stored (`store.rs`)

- **A new device-only table**, `sync_engine`, with one row: the engine state JSON, the signed bundle
  JSON, the relay URL, the account id and the time of the last finished run. Register it in
  `tables.rs` `DEVICE_ONLY` and list it in `docs/sync-tables.md`.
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
`409` or an acceptance, settles them. Each run also starts with empty `warnings`.

1. **Daily copy**, if one is due (below). A failure sets `copy-failed` in the status and the run goes
   on.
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
       state from `sync_engine` and stop the run with `store-failed`. So a crash never leaves the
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
5. **Push.**
   - `prepare-push` gives `Request::Push { body }`. Call `relay.push`.
   - On success, send `push-accepted` with the seqs.
   - On a `409`, send `push-stale`, run the pull the engine asks for, and prepare again. Allow at most
     three such rounds in one run.
   - When the request fails in transport, send `push-abort` and stop.
   - A `Problem` that comes with a batch, and `too-large` on its own, is a warning in `warnings`: the records
     that can go still go. Any other problem stops the run.
   - Save the state after every step.
6. **Compare.** After a run that pushed, the run pulls to `more: false` and then sends `compare`. The compare
   writes this device's `sync.device` record and asks for it to be pushed, so that push goes out in the same
   run. A `devices-disagree` puts the status into `problem` with that code.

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
| `sync_status` | `off`, `locked`, `idle`, `syncing`, `held`, `problem` or `needs-setup`, with counts (held per author, waiting, quarantined, review flags), the last finished run's time and the relay's host. No data. |
| `sync_turn_on { relay_url, token, password }` | `me` first; an account that already has keys is refused `account-has-sync`, and the screens offer "add this phone" instead. Then `setup::turn_on`, `put_keys` with the bundle, `create_space` with the genesis and its envelope, then save. Returns `{ recovery_key, keystore_blob }`. |
| `sync_add_phone { relay_url, token, password? , recovery_key? }` | `me` for the bundle and the space; unlock with whichever secret was given; `read_log` with every page and envelope; `setup::join`; save. Returns `{ keystore_blob }`. |
| `sync_unlock { keystore_blob }` | Opens the keys at start, or reports `needs-setup` (`restored-copy`). |
| `sync_now` | One run. Returns the status. |
| `sync_decide_hold { approve }` | Sends `approve` or `deny`, then runs. |
| `sync_turn_off` | Drops the keys and the `sync_engine` row. The data, its clocks and the mapper's tables stay. The screens then clear the keystore blob. |
| `sync_check_password { password }` | The Sync screens' password meter: `{ length, score, ok }` for the password, by the rule under Password. It runs on a blocking thread and stores nothing; a failed thread rejects with `password-check-failed`. |
| `sync_generate_passphrase` | Six words from the EFF large word list (`passphrase.rs`), drawn from the OS random source, joined by single spaces. |

Each command gets a case in `src/lib/demo/commands.ts` and `HANDLED_COMMANDS`, plus a mock in
`tests/screenshots/fixture.mjs` (AGENTS.md rule 9). The Demo answers `sync_status` with `off`, and the
other commands with a fixed code `demo`.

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
- **Crash safety:** a failed commit after `Apply` leaves the stored state and the rows consistent, and
  the next run brings the same rows.
- **A restored copy:** a blob whose device id differs gives `needs-setup` (`restored-copy`).
- **Nothing readable reaches the relay.** After a run, search every byte the `TestRelay` stored for a
  record's memo text and its amount as text. Neither is there. This is the issue's "Done when" grep,
  done in a test.
- **One HTTP test, `#[ignore]` by default:** `sync::adapter::tests::the_exchange_over_the_http_relay_converges`.
  It needs `RELAY_URL` and `RELAY_TOKEN` and fails without them. Start the relay in `apps/relay` with
  `bun src/bun/cli.ts serve`, with `RELAY_DATA` set to a scratch directory, `RELAY_PORT`, and a `RELAY_TOKEN` of
  32 characters at least. Then run `cargo test --lib -- --ignored --exact` with the test's path, and `RELAY_URL`
  set to the relay's origin. The test removes nothing from the relay's directory; delete the scratch directory
  when done.

## Decided where the design was silent (PR 5b)

Each decision is in the code, and the test that holds it is named where one does.

- **Random source.** `OsRandom` draws from `rand_core`'s `OsRng`. A source that fails returns fewer bytes, which the
  core reports as `random-length`.
- **Clock.** `now_ms` is the wall clock in milliseconds. Only the adapter reads it; the engine gets it through `Env`.
- **Status.** The JSON is camelCase: `state`, `problem`, `reason` (`restored-copy`, with `needs-setup`), `held` (one
  `{author, count}` per held author; the device's own `sync.*` bookkeeping is held with its author's changes but not
  counted), `waiting`, `quarantined`, `reviewFlags`, `lastRunAt`, `relayHost`, `notice` and `warnings` (a run's warnings, by fixed code). While a run holds the
  session, `sync_status` answers `syncing` without waiting for it.
- **Fixed codes.** A command fails with one of: `bad-relay-url`, `password-weak`, `account-has-sync`,
  `sync-already-on`, `no-sync-account`, `space-missing`, `secret-missing`, `store-failed`, `password-check-failed`, `random-length`, the relay's codes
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
  dropped. It joins the first space the account has.
- **Push rounds.** After a `409` the run pulls, as the engine asks, and prepares again. At most three stale rounds per
  run; the fourth stops the push quietly, and the next run sends again. The push phase ends when a prepare sends no
  batch, so a record that cannot be pushed yet cannot keep it going. (`a_stale_push_is_pulled_and_pushed_again_in_the_same_run`.)
- **Re-append.** One round per run: an `AppendLog` and the `FetchLog` after it. A second `AppendLog` ends the run with
  `relay-log-behind`. (`a_relay_that_stays_behind_ends_the_run_after_one_round_of_appends`.)
- **Superseded.** A `superseded` refusal is an ordinary verdict: the adapter neither flags it nor reports it.
  (`a_superseded_verdict_is_not_flagged_and_stops_nothing`.)
- **Holds.** The device's `sync.*` records are held with their author's changes, as the engine holds them, and are
  not counted in the status. Deny keeps the device's own versions and clears the holds. (`a_hold_is_counted_per_author_and_a_deny_clears_it`.)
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

### Deferred

- **Keys after a relay restore.** A run does not read `keys_held` from the relay's `me` reply, so a relay restored
  from a backup that lost the account's key bundle is not put back by sync. The CLI's `me-step` makes that check
  before it syncs. Not in this PR.
- **Argon2id off the async runtime.** Key derivation is not run with `spawn_blocking`, so a slow derivation holds a
  runtime thread. Not in this PR.
- **Zeroizing the arguments.** `sync_turn_on` takes the password as a plain `String`, and `BlobWire` holds `ark` and
  `token` as plain `String`s. Both should be `Zeroizing` end to end. Not in this PR.
- **A partial turn-on.** `PUT /v1/me/keys` and `POST /v1/spaces` are two calls. If the second fails after the first,
  the account has keys and no space, and a later turn-on is refused `account-has-sync`. The fix is a retry that finds
  keys without a space, which needs the password again. Not in this PR.
- **The whole state, written after every step.** The state JSON holds every record, so a large book costs a full
  write per step. The mapper's rows are written in the same transaction, so the cost is time, not correctness.
- **Flags that outlive their rows.** A row the mapper skipped keeps its flag when it later becomes pushable, until the
  person edits it. Clearing it needs a set-difference on each run; not in this PR.
- **`Input::Bundle`.** The run does not feed a served bundle to the engine. A bundle is read once, at unlock or join.
- **The live socket and the hosted relay.** As in Scope above.
- **`sync.device` is flagged.** The device record is flagged `unmapped`, and the flag is counted in the status' review
  flags. The record is device bookkeeping and should be neither flagged nor counted. Not in this PR.
- **The device record waits a run after `devices-disagree`.** On `devices-disagree`, the device record's batch is built
  but not sent until the next run. Not in this PR.
