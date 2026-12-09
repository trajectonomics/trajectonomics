# AGENTS.md: `@trajectonomics/sync-sim`

The sync simulator (ADR 0008, decision 3): devices, the real relay core from `apps/relay` and a faulty network, all driven by one seed, checked every tick and again once settled. It is test-only and private. Read the root [`AGENTS.md`](../../AGENTS.md) first, then [ADR 0008](../../docs/adr/0008-sync-is-tested-before-it-takes-money.md), decisions 2, 3 and 6, and [ADR 0002](../../docs/adr/0002-sync-moves-encrypted-records-through-spaces.md) for the relay and the hold.

## What it runs

- **World** (`world.ts`, `identities.ts`, `initial-log.ts`, `keys.ts`): 1 to 3 accounts, 3 to 5 devices (each account has one), 1 or 2 spaces. Each space has a signed genesis log (owner first, then `add`s) and the envelope each entry carries, so every device replays the same membership (ADR 0004).
- **Relay** (`relay*.ts`): the protocol core of `apps/relay` (`@trajectonomics/relay/core`), called through `handle(request, deps)` over its in-memory storage port (`@trajectonomics/relay/memory`). `relay.ts` holds the run's relay; `relay-answer.ts` holds `handleRelay`, one request's answer; `relay-setup.ts` creates the spaces (below); `relay-storage.ts` is the storage wrapper; `relay-decode.ts` decrypts a stored change for the oracle. The core verifies every signature, checks every `cause` with sync-core's `checkCause`, and applies the plan, the size cap and the hourly limit, so a push is refused for what the real relay would refuse it for.
- **Setup goes through the core**, before the first tick. Each space's genesis is `POST /v1/spaces` as its owner, and each later entry is `POST …/log` as that entry's author, with the envelope the entry's `envelopes_hash` covers. Any answer other than 201 or 200 throws, naming the space and the entry. The space's `Sync-Generation` comes from its genesis answer.
- **Storage wrapper** (`relay-storage.ts`): every change the core writes is acknowledged to the oracle (`onAccept`) before it is stored, scanned for the run's marker (`marker-at-relay`), then stored. The `drop-ack` bug lives here: the third change the run acknowledges is answered as stored and left out of storage. The wrapper keeps each space's `seq` from ever falling below the last one it acknowledged, so the next push gets a fresh `seq`.
- **Devices** (`device*.ts`): local edits, push, pull, log read, hold, deny, quarantine and clone, each as sync-core's pure functions take them. A device's request is the relay's message `{id, author, method, path, query, body}` (`device-request.ts`), and the relay answers `{id, status, body, generation}`.
- **Devices behind a seam** (`seam.ts`, `model-*.ts`): the generic code (events, the tick, the settle and the checks) reaches every device through `SimDevice` (`seam.ts`) and never its state. `model-seam.ts` is the model device, a `ModelSimDevice` that only delegates to `device*.ts`. The model's own logic is in `model-settle.ts`, `model-checks.ts` (the checks and the final view), `model-tick.ts` (a device's share of each tick) and `model-edit.ts`. A test that reads a model device's state gets it through `modelOf` (`fixture.ts`).
- **Network** (`network.ts`): each message's fate (drop 5%, duplicate 3%, delay 1 tick 60%, 2 ticks 25%, 3 to 4 ticks 15%) comes from `seeded(mix(seed, tick, device, direction, nth))`. A shrunk trace keeps the fates of the messages it keeps.
- **Events** (`events.ts`, `generate*.ts`, `execute*.ts`): one event per tick, drawn from the events stream and written into the trace with every choice it makes. `execute.ts` holds the executor table, one entry per kind.
- **Checks** (`checks-*.ts`): per tick, every log replays, no device applied a change from an author who does not write at its head, and the relay stores no marker. Once settled: every copy of a space hashes alike (`stateHash`), every acknowledged version is present at its clock or later (the oracle), every hold is reported, and every ledger transaction balances. The relay's view is the current changes the store holds.
- **Settle** (`settle.ts`): every device online and no faults, then up to 8 rounds of drain, decide (deny is drawn only in rounds 1 and 2) and a 50-hour clock shift.

## Design choices

- **Time is the tick.** `nowMs = BASE_MS + tick × 60 000 + drift`, with `BASE_MS` at 2026-01-01Z. The relay's clock is the tick with no drift. The sources contain no clock and no entropy: randomness comes from `stream(seed, salt)`, one per concern (the relay's generations take `SALT.relay`).
- **Traces replay exactly.** An event holds every choice it makes, so `runTrace` needs no generator, and the settle stream still comes from the seed.
- **Memos keep verdicts, and nothing else.** A device's signature is verified once per (key, signature, message), and a run pre-seeds the verdict of each change it signs. The relay verifies every signature for real: its core has no memo. A replay and a cause check are keyed by the hash of every log entry, so a change to any entry is a new key; one replay serves every device that holds the same entries, and a device's cached replay is kept until its log grows.
- **The drain serialises pushes while settling.** One device pushes at a time, and a device's clean pull counts only if it was sent after the latest push anywhere (`cleanEpoch` against the run's `epoch`). Without that, a device can be clean while another's push is still unseen.
- **A 409 drops the device's clean pull**, so the device pulls before it pushes again. While settling, a held pull or a quarantined clock blocks the space's pushes until the person or the clock resolves it; during the run a `push` event still pushes.
- **A log read is a request of its own.** A device with no log for a space reads it (`GET …/log`, with no `after`) before its first pull. A device whose pull page names a log head its log lacks drops the page without moving its cursor (`needsLog`), reads the log after its last entry, and pulls again from the same cursor. A head still unknown right after a whole log read is `unknown-head`: the relay keeps a change at a head its own log lacks. A log answer that says `more` is read on. No entry is appended after setup yet, so the `needsLog` path is exercised by its unit test only, until #1421's membership events land.
- **Refusals.** A push answered 402, 413 or 429 wrote nothing, so the device treats it as a lost answer: everything stays dirty and nothing advances. Any other push status that is not 200 or 409 throws, so a real refusal shows as an `exception`. A pull or a log read answered other than 200 throws.
- **Generations.** A device space records the `Sync-Generation` of its first answer that carries one. A later answer for that space with a different generation is `generation-changed` (`device-generation.ts`). The relay makes a new generation only when a space is restored, and no restore is simulated yet, so the check is tested by changing a space's generation in the store.

## Interpretations of the brief, and why

- **Creates are never held,** and neither is a version that leaves the local record as it is (the device's own push coming back, say). A held author's new records apply, because adding can't destroy anything (ADR 0002, decision 4). Only deletes and changes that change something are held and reported.
- **The oracle expects every writer's edit,** from the moment it is made, not only what the relay acknowledged: a merge that drops an unpushed edit is a `lost-edit` (ADR 0008, failure 1). Only devices that write in a space make local edits, as an app does not let a reader edit.
- **A held change applied anyway is counted by the checker,** independently of the device's own hold bookkeeping: a held change that `applyOne` merged, or a held record whose object changed in its page when no change that was not held touched it. A test drives `countSilent` directly, so after changing `admit`, replant a silent apply (apply a held change in its branch) and see `hold-not-reported` before trusting the check.
- **A denied version keeps the device's own value for each field.** A field only the held change carries keeps that change's value, except `deleted`: an absent `deleted` is a live record, so a deny restamps it `false` and does not re-assert the held deletion.
- **`firstPull` is the brief's rule**: the page's cursor is 0. A first pull's changes are creates, so it never holds in practice.
- **A quarantined change keeps its decrypted record.** A retry re-checks only its clocks, so a change refused for a clock a day ahead costs one comparison per tick, not a decryption.
- **The relay takes the author from the request** (`author`), which stands in for the platform token (ADR 0002, decision 6). The device's message carries it; the core's `caller` is that account.
- **A device marks a `restore` only as an owner or admin** (`device-hold.ts`), which is the rule `checkCause` enforces at the head (ADR 0002, decision 4; ADR 0004). A `restore` from anyone else is a `cause-refused` at the relay, which a device never sends.
- **No membership change yet.** Each space keeps its genesis membership, so a device never sends a numeric `cause` (a re-sign). A re-sign needs the membership machinery that #1421 adds (membership events, the re-sign and owner restore). The relay core gives every space a new generation on a restore, but this simulator restores nothing, so no generation changes in a run.

## Budget and tuning

Event weights live in `generate.ts`. They are tuned for the budget, and seeds and ticks are never changed to fit it. At the weights shipped here, 200 seeds × 500 ticks take about 30 s of wall time on this machine (`budget: 200 seeds × 500 ticks in 29.6 s` and `30.7 s` on two runs), against 10.3 s for the model relay this replaced. A CPU profile of seeds 1..60 (`bun --cpu-prof`) puts about 35% of the run in the relay core verifying each pushed signature (sync-core's noble Ed25519, about 1.5 ms each, which the model relay memoised) and about 9% in creating each run's spaces through the core (`createSpace` and `appendEntry` replay the log). The target is 30 s of wall time (#1380), so the budget sits on it; the budget test prints it and fails only above 60 s, so a loaded CI runner does not flake it. It also asserts that every event kind, hold, quarantine, 409 and real tie occurs at least 20 times across the budget (clones at least 10).

## Running and replaying

```sh
bun run check                          # lint, typecheck, the tests (the budget and the planted bugs included)
bun run sim --seeds 1..200 --ticks 500  # a range; prints SEED=… TICKS=… FAIL … for each failing seed
bun run sim --seed 1 --ticks 500 --trace                    # one run, one line per event
bun run sim --seed 1 --ticks 500 --bug tie                  # a planted bug (tie | drop-ack)
bun run sim --seed 1 --ticks 500 --bug tie --shrink --kind divergence --out scenarios/x.json
bun run sim --replay scenarios/tie-divergence.json          # replays; passes when every kind in `expect` fails
```

`scenarios/` holds the shrunk planted-bug traces. `scenarios.test.ts` replays each one, so a regression of the checks shows as a passing scenario that should fail, or a failing one that should pass. A saved trace names its `expect` kinds, and that list is every kind its replay fails with, not only the one it was shrunk for.

## Rules for changes here

- Keep every `src/` file pure: no clock, no entropy, no I/O except `cli.ts`, which alone reads `process.argv` and writes files.
- Never edit `apps/relay` from here. If the real relay refuses something a device should be allowed to send, or allows something it should refuse, report it with the request and the answer: the device is the thing to fix only when the relay is right (ADR 0002, decision 4).
- A new event kind gets a member in `events.ts`, a chooser in `generate*.ts` and an executor in `execute*.ts`, and must choose every value it needs. A replay of a trace must not depend on the generator.
- A new check is tested with a broken state that it must report (see `checks.test.ts` and `device-answers.test.ts`).
- The Biome rules (≤100 lines a source file, ≤200 a test file, cognitive complexity ≤10) are not loosened. Split the module instead.
