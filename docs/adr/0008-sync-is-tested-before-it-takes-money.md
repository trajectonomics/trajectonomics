# ADR 0008: Sync is tested before it takes money

## Status

Proposed, 2026-12-07. Part of the sync design that
[ADR 0002](0002-sync-moves-encrypted-records-through-spaces.md) introduces. The launch gate is
#1386.

## Context

Sync is end-to-end encrypted, so we can never read a customer's data, and we can't repair it
after a bug either. Five failures are the ones a paying customer can't forgive and we can't undo:

1. **Lost data:** a bug writes something no device can decrypt, or a merge drops an edit.
2. **Leaked data:** plain text reaches the relay, its logs or our analytics.
3. **Devices that disagree** without anyone noticing.
4. **Locked out:** the password, the recovery key or the kit doesn't open the account.
5. **Billed wrong,** or cut off by mistake.

Sync also runs as two implementations (TypeScript in `packages/sync-core` and the `openretire`
CLI, Rust in OpenJot) against two relay builds (Bun on SQLite, and a Durable Object with R2), so
the tests have to hold all four to one behaviour.

## Decision

1. **Seven layers of tests**, each with its own issue:

   | # | Layer | Catches | Issue |
   |---|---|---|---|
   | 1 | Unit tests, 100% line coverage in sync-core | Logic bugs | done (#1354) |
   | 2 | Shared test vectors, read by both implementations | TypeScript and Rust disagreeing | done (#1354); Rust in #1355 |
   | 3 | A seeded simulator: devices, a relay and a faulty network | Lost edits, devices that disagree | #1380 |
   | 4 | Hostile-relay scenarios, one per row of ADR 0007 | Each attack in the threat model | #1381 |
   | 5 | Fuzzing, and a differential run of TypeScript against Rust | Crashes, accepting bad input, disagreements no vector named | #1382 |
   | 6 | End-to-end: OpenJot's engine, the CLI and both relay builds | What breaks only when the real apps meet | #1383 |
   | 7 | Production checks: a canary account and a plain-text marker search | What every test missed | #1384 |

2. **Engines are sans-I/O.** The relay's protocol core (#954) and each client's sync engine (#955,
   #1355) are state machines: `step(state, input) → [state, outputs]`, with the network, the
   clock and storage outside them. That lets one simulator drive the real code with a seed, and
   lets the scenario vectors drive both clients the same way.
3. **A failure is reproducible from a seed.** The simulator and the fuzzers draw everything from a
   seed and print it when they fail. A failure the simulator finds is shrunk and kept as a
   scenario vector, so both clients replay it from then on.
4. **Every threat-model row has a test or a reason.** ADR 0007's attacker rows carry ids (`T1` to
   `T18`). A guard in `tooling/guards` fails when a row has neither a scenario that names it nor
   a written reason it has none, or when a scenario names a row that doesn't exist.
5. **Released vectors are frozen** (#1385). After a sync release, a vector case may be added but
   never changed or removed, because a released client still reads what newer ones write. A
   change to released behaviour is a new suite or a new ADR.
6. **Devices check themselves.** A device decrypts its own ciphertext once before each push, and
   opens a new key wrap before it discards the old one. Either failure is reported as a fixed
   error code with no data in it.
7. **Three stages before money** (owner, 2026-12-07):
   1. The owner and family, on the hosted relay with their real data, for at least 4 weeks.
   2. A free public beta, for at least 4 weeks.
   3. Paid.

   Each stage starts only when its checklist in #1386 is done, and ends only with nothing lost,
   no devices disagreeing and the canary green.
8. **No outside audit for now** (owner, 2026-12-07). This replaces ADR 0007's plan for a
   third-party review before paying users. The protection instead is open source, independent
   reviews on several models for every sync pull request, and the layers above. A bug bounty is
   considered after the paid launch.

## Consequences

- Layers 3, 4 and 5 start now on sync-core's pure code. The simulator and the scenarios move
  onto the real engines once #954, #955 and #1355 have built them.
- #955 and #1355 gain three done-when items: the sans-I/O engine, every scenario vector passing,
  and the self-checks in decision 6.
- Nightly scheduled runs carry the large budgets (100,000 simulator seeds, 1,000,000 fuzz
  mutants, the differential run); a pull request runs a small budget inside `bun run check`.
- Without an outside audit, nothing outside the team checks the cryptography before it takes
  money. That risk is the owner's to carry, and it is stated here so a later reader knows it
  was a choice.
