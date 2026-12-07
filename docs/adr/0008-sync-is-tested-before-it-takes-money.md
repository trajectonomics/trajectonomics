# ADR 0008: Sync is tested before it takes money

## Status

Proposed, 2026-12-07. Part of the sync design that
[ADR 0002](0002-sync-moves-encrypted-records-through-spaces.md) introduces. The launch gate is
#1386.

## Context

Sync is end-to-end encrypted, so the relay can't read a customer's data, and we can't repair it
after a bug either. Five failures are the ones a paying customer can't forgive and we can't undo:

1. **Lost data:** a bug writes something no device can decrypt, or a merge drops an edit.
2. **Leaked data:** plain text reaches the relay, its logs or our analytics.
3. **Devices that disagree** without anyone noticing.
4. **Locked out:** the password, the recovery key or the kit doesn't open the account.
5. **Billed wrong,** or cut off by mistake.

Sync also runs as two implementations (TypeScript in `packages/sync-core` and the `openretire`
CLI, Rust in OpenJot) against two relay builds (Bun on SQLite, and a Durable Object with SQLite
storage), so the tests have to hold all four to one behaviour.

## Decision

1. **Seven layers of tests**, each with its own issue:

   | # | Layer | Catches | Issue |
   |---|---|---|---|
   | 1 | Unit tests, 100% line coverage in sync-core | Logic bugs | #1354 (in review: #1369, #1371, #1374) |
   | 2 | Shared test vectors, read by both implementations | TypeScript and Rust disagreeing | #1354; the Rust side in #1355 |
   | 3 | A seeded simulator: devices, a relay and a faulty network | Lost edits, devices that disagree | #1380 |
   | 4 | Hostile-relay scenarios, one or more per row of ADR 0007, or a written reason | Each attack in the threat model | #1381 |
   | 5 | Fuzzing, and a differential run of TypeScript against Rust | Crashes, accepting bad input, disagreements no vector named | #1382 |
   | 6 | End-to-end: the real clients and both relay builds, release by release | What breaks only when the real apps meet | #1383 |
   | 7 | Production checks: a canary account and a plain-text marker search | What every test missed | #1384 |

2. **The code under test takes its world as inputs.** The relay's protocol core is a request
   handler over a storage port (ADR 0002, decision 8), so the simulator gives it an in-memory
   store. Each client's sync engine (#955, #1355) is a state machine,
   `step(state, input) → [state, outputs]`, with the network, the clock, randomness and storage
   outside it. OpenJot's Rust engine also runs behind a stdio harness that takes one `step` input
   as JSON and returns its outputs. That lets one simulator drive the real code of both clients
   from a seed, mixing TypeScript and Rust devices in one run, and lets the scenario vectors
   drive both clients the same way.
3. **A failure is reproducible from a seed.** The simulator and the fuzzers draw everything from a
   seed and print it when they fail. A failure the simulator finds is shrunk and kept as a
   scenario vector, so both clients replay it from then on.
4. **Every threat-model row has a test or a reason.** ADR 0007's attacker rows carry ids (`T1` to
   `T18`). A guard in `tooling/guards` fails when a row has neither a scenario that names it nor
   a written reason it has none, or when a scenario names a row that doesn't exist.
5. **Released vectors are frozen** (#1385). After a sync release, a vector case may be added but
   never changed or removed, so a new build keeps every answer a released one gave. That alone
   doesn't prove an old client reads what a new one writes; the mixed-version journey in #1383
   does. A change to released behaviour is a new suite or a new ADR.
6. **Devices check themselves.**
   - A device decrypts its own ciphertext once before each push. If that fails, the push stops.
   - It opens a new key wrap before it discards the old one. If that fails, it keeps the old wrap.
   - Devices of one account compare their state. A device's point is the `seq` of the last
     change it applied that isn't a `sync.*` record, and its state hash is the SHA-256 of the JCS
     of its records that aren't `sync.*` (sync-core gains the function and a vector, #1380). A
     device writes both, with the space's storage generation (#954), into its `sync.device`
     record (ADR 0006) only when that `seq` moves, so the writes don't feed each other. It
     writes and compares only after a pull that follows its last push returns `more: false`,
     and only when it has no unpushed edits, no held pull and no quarantined clock. A device
     keeping a denied copy it can't push doesn't compare. A device that reaches another's `seq`
     in the same generation and finds a different hash reports that the devices disagree.

   Each failure shows in the app. Failures and successful comparisons are sent as fixed codes
   and counts, with no data in them, through the app's usage telemetry when that is on.
7. **Three stages before money** (owner, 2026-12-07):
   1. The owner and family, on the hosted relay with their real data, for at least 4 weeks.
   2. A free public beta, for at least 4 weeks.
   3. Paid.

   The stages run on release 1 (ADR 0002, decision 9: OpenJot on all of one person's phones).
   Releases 2 and 3 each pass stage 1 again before they reach paying users. A stage starts only
   when its checklist in #1386 is done. It ends only when the canary has stayed green, no device
   has reported a failure from decision 6, nobody has reported lost data, and every account with
   telemetry on and two or more devices in use that week sent a successful comparison that
   week.
8. **No outside audit for now** (owner, 2026-12-07). This replaces ADR 0007's plan for a
   third-party review before paying users. The protection instead is open source, a review of
   every sync pull request by a different AI model from its author, and the layers above. A bug
   bounty is considered after the paid launch.

## Consequences

- Layers 3, 4 and 5 start now on sync-core's pure code. The simulator and the scenarios move
  onto OpenJot's engine once #954 and #1355 have built it, and onto the CLI's once #955 has.
- #955 and #1355 gain three done-when items: the engine shape in decision 2, every scenario
  vector passing, and the self-checks in decision 6. #1355 also builds the stdio harness.
- A relay restored from an older backup must not lose records, log entries or key bundles that
  devices still hold, must not serve an older password wrap to a new device, and must not be read
  as "everything was deleted". The recovery rule is a protocol decision for #954; #1383 tests it.
- Nightly scheduled runs carry the large budgets (100,000 simulator seeds, 1,000,000 fuzz
  mutants, the differential run); a pull request runs a small budget inside `bun run check`.
- Without an outside audit, nothing outside the team checks the cryptography before it takes
  money. That risk is the owner's to carry, and it is stated here so a later reader knows it
  was a choice.
