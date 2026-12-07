# AGENTS.md: `@trajectonomics/sync-sim`

The sync simulator (ADR 0008, decision 3): devices, a model relay and a faulty network, all driven by one seed, checked every tick and again once settled. It is test-only and private. Read the root [`AGENTS.md`](../../AGENTS.md) first, then [ADR 0008](../../docs/adr/0008-sync-is-tested-before-it-takes-money.md), decisions 2, 3 and 6, and [ADR 0002](../../docs/adr/0002-sync-moves-encrypted-records-through-spaces.md) for the relay and the hold.

## What it runs

- **World** (`world.ts`, `identities.ts`, `initial-log.ts`, `keys.ts`): 1 to 3 accounts, 3 to 5 devices (each account has one), 1 or 2 spaces. Each space has a signed genesis log (owner first, then `add`s), so every device replays the same membership (ADR 0004).
- **Relay** (`relay*.ts`): the `/v1` push and pull bodies as sync-core's validators read them. A push is all or nothing, `base_seq` is checked (409 on a stale one), a `restore` cause is checked against the pusher's role, and every signature is verified. It keeps ciphertext, signatures and the log, and never a key. Every byte it stores is scanned for the run's marker.
- **Devices** (`device*.ts`): local edits, push, pull, hold, deny, quarantine and clone, each as sync-core's pure functions take them.
- **Network** (`network.ts`): each message's fate (drop 5%, duplicate 3%, delay 1 tick 60%, 2 ticks 25%, 3 to 4 ticks 15%) comes from `seeded(mix(seed, tick, device, direction, nth))`. A shrunk trace keeps the fates of the messages it keeps.
- **Events** (`events.ts`, `generate*.ts`, `execute*.ts`): one event per tick, drawn from the events stream and written into the trace with every choice it makes. `execute.ts` holds the executor table, one entry per kind.
- **Checks** (`checks-*.ts`): per tick, every log replays, no device applied a change from an author who does not write at its head, and the relay stores no marker. Once settled: every copy of a space hashes alike (`stateHash`), every acknowledged version is present at its clock or later (the oracle), every hold is reported, and every ledger transaction balances.
- **Settle** (`settle.ts`): every device online and no faults, then up to 8 rounds of drain, decide (deny is drawn only in rounds 1 and 2) and a 50-hour clock shift.

## Design choices

- **Time is the tick.** `nowMs = BASE_MS + tick × 60 000 + drift`, with `BASE_MS` at 2026-01-01Z. The sources contain no clock and no entropy: randomness comes from `stream(seed, salt)`, one per concern.
- **Traces replay exactly.** An event holds every choice it makes, so `runTrace` needs no generator, and the settle stream still comes from the seed.
- **Memos keep verdicts, and nothing else.** A signature is verified once per (key, signature, message), and a run pre-seeds the verdict of each change it signs. A replay and a cause check are keyed by the hash of every log entry, so a change to any entry is a new key; one replay serves every device that holds the same entries, and a device's cached replay is kept until its log grows. Each memo key holds everything its verdict depends on.
- **The drain serialises pushes while settling.** One device pushes at a time, and a device's clean pull counts only if it was sent after the latest push anywhere (`cleanEpoch` against the run's `epoch`). Without that, a device can be clean while another's push is still unseen.
- **A 409 drops the device's clean pull**, so the device pulls before it pushes again. While settling, a held pull or a quarantined clock blocks the space's pushes until the person or the clock resolves it; during the run a `push` event still pushes.

## Interpretations of the brief, and why

- **Creates are never held,** and neither is a version that leaves the local record as it is (the device's own push coming back, say). A held author's new records apply, because adding can't destroy anything (ADR 0002, decision 4). Only deletes and changes that change something are held and reported.
- **The oracle expects every writer's edit,** from the moment it is made, not only what the relay acknowledged: a merge that drops an unpushed edit is a `lost-edit` (ADR 0008, failure 1). Only devices that write in a space make local edits, as an app does not let a reader edit.
- **A held change applied anyway is counted by the checker,** independently of the device's own hold bookkeeping: a held change that `applyOne` merged, or a held record whose object changed in its page when no change that was not held touched it. A test drives `countSilent` directly, so after changing `admit`, replant a silent apply (apply a held change in its branch) and see `hold-not-reported` before trusting the check.
- **A denied version keeps the device's own value for each field.** A field only the held change carries keeps that change's value, except `deleted`: an absent `deleted` is a live record, so a deny restamps it `false` and does not re-assert the held deletion.
- **`firstPull` is the brief's rule**: the page's cursor is 0. A first pull's changes are creates, so it never holds in practice.
- **A quarantined change keeps its decrypted record.** A retry re-checks only its clocks, so a change refused for a clock a day ahead costs one comparison per tick, not a decryption.
- **The relay takes the author from the request** (`author`), which stands in for the platform token (ADR 0002, decision 6). The pull and the log share one message (`logAfter`), so the simulator does not need a separate `GET …/log`.
- **No membership change yet.** Each space keeps its genesis membership, and the relay refuses a numeric `cause` (`unsupported-cause`), since a re-sign needs the log machinery that #1421 adds (membership events, the re-sign and owner restore).

## Budget and tuning

Event weights live in `generate.ts`. They are tuned for the budget, and seeds and ticks are never changed to fit it. At the weights shipped here, 200 seeds × 500 ticks take about 19 s of user CPU on this machine (wall time is higher when other work runs on it). The target is 30 s of wall time (#1380); the budget test prints it and fails only above 60 s, so a loaded CI runner does not flake it. It also asserts that every event kind, hold, quarantine, 409 and real tie occurs at least 20 times across the budget (clones at least 10).

## Running and replaying

```sh
bun run check                          # lint, typecheck, the tests (the budget and the planted bugs included)
bun run sim --seeds 1..200 --ticks 500  # a range; prints SEED=… TICKS=… FAIL … for each failing seed
bun run sim --seed 1 --ticks 500 --trace                    # one run, one line per event
bun run sim --seed 1 --ticks 500 --bug tie                  # a planted bug (tie | drop-ack)
bun run sim --seed 1 --ticks 500 --bug tie --shrink --kind divergence --out scenarios/x.json
bun run sim --replay scenarios/tie-divergence.json          # replays; passes when every kind in `expect` fails
```

`scenarios/` holds the shrunk planted-bug traces. `scenarios.test.ts` replays each one, so a regression of the checks shows as a passing scenario that should fail, or a failing one that should pass. A saved trace names its `expect` kinds.

## Rules for changes here

- Keep every `src/` file pure: no clock, no entropy, no I/O except `cli.ts`, which alone reads `process.argv` and writes files.
- A new event kind gets a member in `events.ts`, a chooser in `generate*.ts` and an executor in `execute*.ts`, and must choose every value it needs. A replay of a trace must not depend on the generator.
- A new check is tested with a broken state that it must report (see `checks.test.ts`).
- The Biome rules (≤100 lines a source file, ≤200 a test file, cognitive complexity ≤10) are not loosened. Split the module instead.
