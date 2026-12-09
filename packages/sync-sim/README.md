# `@trajectonomics/sync-sim`

A seeded simulator for sync. It runs 3 to 5 devices against the real relay core from `apps/relay` over a faulty network, all from one seed. It checks the invariants every tick, settles the run, then checks that the devices converge. It is test-only and private. The design is in [ADR 0008](../../docs/adr/0008-sync-is-tested-before-it-takes-money.md); the working notes for agents are in [AGENTS.md](AGENTS.md).

```sh
bun run check                                   # lint, typecheck, tests
bun run sim --seeds 1..200 --ticks 500          # run a range of seeds
bun run sim --seed 7 --ticks 500 --trace        # one run, one line per event
bun run sim --seed 1 --bug tie --shrink --out scenarios/tie.json
bun run sim --replay scenarios/tie-divergence.json
```

A failure prints `SEED=<n> TICKS=<t> FAIL <kind>: <detail>` and the command that reruns it. The kinds are `divergence`, `lost-edit`, `hold-not-reported`, `ledger-unbalanced`, `marker-at-relay`, `unauthorized-apply`, `log-does-not-replay`, `generation-changed`, `unknown-head`, `did-not-settle` and `exception`.

The planted bugs (`--bug tie`, `--bug drop-ack`) show the simulator catching what it is meant to catch. `drop-ack` is planted in the relay's storage: the relay acknowledges a change and does not keep it. Their shrunk traces are in [`scenarios/`](scenarios/).
