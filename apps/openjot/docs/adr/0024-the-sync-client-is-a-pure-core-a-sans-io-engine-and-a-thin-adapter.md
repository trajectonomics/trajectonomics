---
status: accepted
date: 2026-12-08
---

# The sync client is a pure core, a sans-I/O engine and a thin adapter

## Status

Accepted, 2026-12-08 (owner: "do it all, do not ask me to confirm, finish this work"; #1355).
It builds root ADRs [0002](../../../../docs/adr/0002-sync-moves-encrypted-records-through-spaces.md),
[0003](../../../../docs/adr/0003-sync-keys-root-identity-and-space-keys.md),
[0006](../../../../docs/adr/0006-the-shared-ledger-both-apps-write-accounts-and-transactions.md)
and [0008](../../../../docs/adr/0008-sync-is-tested-before-it-takes-money.md) into OpenJot, on top
of the sync-ready tables of [ADR 0023](0023-sync-state-and-tombstones-live-beside-the-tables.md).
Choices marked **(reversible)** were made without the owner, and are listed on #1355.

## Context

Root ADR 0002 (decision 8) puts the OpenJot sync client in Rust in `src-tauri/src/sync/`, sharing
test vectors with `packages/sync-core`, not code. Root ADR 0008 (decision 2) makes the engine a
state machine, `step(state, input) → [state, outputs]`, with the network, the clock, randomness and
storage outside it, plus a stdio harness the simulator can drive. The client handles a password, a
recovery key and an account root key (ARK), and talks to a relay it must not trust.

## Decision

1. **Three layers under `src-tauri/src/sync/`.**
   - **`core/`** is a pure port of `packages/sync-core`: one Rust file per TypeScript module, the
     same function names in snake_case, and the same error codes (`errors.ts`), so a reviewer can
     read them side by side. It takes randomness through a `Random` trait and time as `now_ms`,
     and does no I/O. Input from a relay or a vector never panics: it returns an error. The clock
     stays in `sync/clock.rs` (#583), and `core` uses it from there.
   - **`engine/`** is the state machine. `step(state, input, env) → (state, outputs)`, where `env`
     carries `now_ms` and the random source. State, inputs and outputs are serde types with a
     JSON form, so the scenario runner, the stdio harness and the app drive one function. Its pull
     side follows sync-core's reference device (`scripts/vectors/scenario-*.ts`) verdict for verdict.
   - **The adapter** is the only layer with I/O: the relay client and its `live` socket, the
     mapper between OpenJot's tables and records, the keys held in memory, the daily copies, and
     the Tauri commands.
2. **The vectors are the contract.** The Rust tests read `packages/sync-core/vectors/` in place.
   A dispatcher mirrors `scripts/vectors/build.ts`'s `runCase(op, inputs)`, and every case's
   outputs must equal the committed ones. A guard test fails on any op under `vectors/` that the
   dispatcher does not handle, so a new vector cannot be skipped silently. RFC 9180's A.2.1
   known-answer test runs in the crate too. The `openjot` workflow also runs when
   `packages/sync-core/vectors/**` changes.
3. **Cryptography (root ADR 0003, decisions 2, 3 and 11).** One generation of RustCrypto crates,
   each pinned to an exact version. No hand-written primitive.
   - HPKE's ephemeral key comes from the caller's 32 bytes through `hpke`'s `gen_keypair`, which is
     `DeriveKeyPair` over the bytes its RNG yields; a one-shot RNG yields exactly those bytes.
   - Ed25519 verifies with `verify_strict`, and also refuses a public key whose encoding is not
     canonical (decompress, compress again, compare) or whose point has small order.
   - JCS is a short function over the crate's own JSON value: integers within ±(2^53 − 1) only,
     no floats, object keys sorted by UTF-16 code units as RFC 8785 says. A decrypted plaintext is
     parsed, canonicalised again and compared byte for byte, as `parseRecord` does, which refuses
     duplicate keys, `-0`, floats and whitespace. Every body and plaintext is read under root
     ADR 0011's one JSON reading rule (`core/json_read.rs`), with one nesting limit of 64 levels on
     both sides; it replaced serde_json's limit of 128 here (#1419).
   - Hex is written lowercase. Hex from a relay or another device is read lowercase only (root
     ADR 0011, decision 4); `from_hex` reads either case for trusted local input, as `fromHex`
     does. Base64url is unpadded and canonical only.
   - The ARK, identity private keys, space keys and index keys are held in `Zeroizing` buffers.
4. **Keys at rest (root ADR 0003, decision 8).** A Kotlin `SyncKeystore` keeps a non-exportable
   AES-256-GCM key in the Android Keystore, the way `PlatformAuth` keeps its refresh token. It
   wraps one small secret blob (the ARK, and a self-hosted relay's token), and the wrapped bytes
   live in the SharedPreferences file `openjot_sync`. The WebView passes the blob between Kotlin
   and Rust through the `MooJotAndroid` bridge; Rust keeps the ARK and the opened identity in
   memory only. SQLite holds no secret: space keys are stored as their key envelopes, sealed to
   the identity key, and opened at unlock. **(reversible)** The bridge path was chosen over JNI
   from Rust because the app already works this way and its WebView runs only bundled code.
5. **Relays (reversible).** Release 1 talks to a self-hosted relay by URL and `none`-mode token,
   and to the hosted relay through platform sign-in, with an access token for
   `https://sync.trajectonomics.com` from `PlatformAuth`. The platform path is wired but proved
   only once auth #1407 and the hosted relay #956 land; the two-phone proof uses `none` mode.
6. **The engine's rules beyond the reference device.**
   - **Push.** A pending record is encrypted with a fresh nonce, signed, then decrypted once and
     compared with its plaintext before it is sent (root ADR 0008, decision 6). A failure stops the
     push and reports a fixed code. `base_seq` is the last `seq` the device knows for the blind id,
     or 0. A push holds at most 500 changes and 4 MiB. A `409` marks the stale records; the engine
     pulls, merges and pushes them again.
   - **Hold.** The page with `more: false` decides the hold per author over the whole sync. Approve
     applies the held changes. Deny pushes the device's own versions again with clocks later than
     the held change's, `base_seq` set to the held change's `seq`, and `cause: restore`, because in
     release 1 the person owns their personal space. A deny by a member who is not an owner or admin
     carries no `restore` cause, so another device holds it in turn; release 1's personal space has
     only the owner, so this cannot happen there. A deny on a record the device does not hold pushes a
     tombstone that carries the held change's fields at their clocks, with `deleted` set to `true` at a fresh tick, so
     the relay keeps every field the other device holds and nothing is pushed back.
   - **Open sync limits (reversible, owner to decide).** An open sync holds at most 50,000 changed
     records; past that it ends `pull-too-large`, applies nothing, and puts back what its pages booked. A first pull, or a
     pull after a restore, that brings more than 50,000 records that differ from the device's can never finish under this
     cap; the owner may lift it.
     A change that would leave its record as it is is applied as it arrives and never held. A later
     change for the same blind id replaces the earlier one in the open sync, and the earlier one is
     refused as `superseded`, since the relay keeps only the latest change per blind id.
   - **Quarantine.** A change with a clock more than 24 hours ahead is kept, listed as "clock
     ahead", and released on a later step once the device's own time is within 24 hours of it.
   - **Generation.** A new `Sync-Generation` resets the cursor to 0 without making it a first pull,
     appends again the log entries the relay lacks, pushes again every record whose version it
     lacks, and never reads a missing record as deleted. A device appends an entry only with the
     envelopes it kept for it (the ones it wrote, or the account's envelope when it hashes to the
     entry's `envelopes_hash`, at join or on receipt); it stops at the first entry it cannot send, and
     stays due until a log shows the relay at its head. Once every entry is sent, it asks the adapter to fetch the whole
     log, so that log can show the head. The fetch always starts at the first entry: the relay reads `after` as
     "entries with `n > after`", so a fetch from a length would skip entries.
   - **Device comparison.** The `sync.device` record carries the device's point, state hash and
     generation, and is written and compared only under root ADR 0008 decision 6's conditions.
7. **Turning on Sync and adding a phone are pure operations in `core`**, with their randomness as an
   argument: the ARK, identity keys, password and recovery wraps, the signed bundle, the personal
   space's id, its `genesis` entry, epoch 1's keys and their envelope to the account itself. The
   password is NFC-normalised, at least 12 characters, and scores 4 with `zxcvbn`; the generated
   passphrase is six words from the EFF large word list (7,776 words). The recovery key is shown
   once, and two of its 14 groups, picked at random, must be typed back.
8. **The daily copy.** While Sync is on, the adapter writes `VACUUM INTO` a dated copy of the
   database once per local day, under the app's data directory, and keeps the newest 7. It is
   separate from Android backup (#579).
9. **The stdio harness** is the binary `sync-step` (`src/harness/sync_step.rs`, outside `src/bin/`
   so cargo doesn't discover it), behind the cargo feature `sync-harness` (`required-features`),
   so the app's builds never compile it. It reads one JSON `{state, keyring, input, env}` from
   stdin and writes `{state, keyring, outputs}`. The keyring travels in the harness's JSON only;
   the app never serialises it.

## Consequences

- AGENTS.md rule 4 changes: the sync client and the sync format are Rust in `src-tauri/src/sync/`
  (root ADR 0002, decision 8); the mapping from an OpenJot record to a shared-ledger record is
  Rust too, proved by shared vectors.
- The work lands as six pull requests: (1) the suite-1 core and its vectors, (2) the protocol core
  and the rest of the vectors, (3) the engine's pull side, the scenarios and the harness, (4) the
  engine's push side, holds, quarantine, generations, the device comparison and setup, (5) the
  adapter, and (6) the screens and the two-emulator proof.
- Tests, beyond the vectors and scenarios: the engine converges after a `409`; a failed self-check
  stops a push; hold approve and deny; deny's restore wins the merge; quarantine releases after
  time passes; a generation change neither loses nor deletes records; the device comparison
  writes only when its point moves; a phone offline for a while catches up; and a seeded run of
  two engines against an in-memory relay ends with equal state hashes. The mapper round-trips
  every synced table, keeps fields it does not know, never sends a device-local column, and
  turns satang into decimal strings and back.
