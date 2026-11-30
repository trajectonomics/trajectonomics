---
status: accepted
---

# The Dashboard creates the ledger on a person's click

On a brand-new machine the desktop app runs `traj dashboard` and the first Snapshot read used to fail with `ledger_missing` (exit 4), so nothing was served. The owner decided on 2026-11-30 (issue #1092, option B) that the server keeps running and the page offers one write, `create-ledger`, which runs `traj init --json`. The Welcome page itself is later work; this record covers the server, that Edit and the Snapshot state it serves.

## Decision

- `traj dashboard` stops for every stage-one failure except exactly `ledger_missing`. With no ledger it serves a Snapshot in which `reads.accounts` holds that read's error envelope as data, the same way a later read's failure already stays in the Snapshot ([cli ADR 0041](../../../cli/docs/adr/0041-traj-dashboard-serves-the-dashboard-on-loopback.md)). No other read runs. `ledgerState(snapshot)` in `src/lib/snapshot/` returns `"missing"` exactly when that read's code is `ledger_missing`; the contract already accepts an error envelope in every Read, and a no-ledger fixture pins it.
- `create-ledger` joins the closed Edit list. Its argv is exactly `init --json`: no input, no dry run, and safe to repeat ([cli ADR 0039](../../../cli/docs/adr/0039-the-working-directory-runs-nothing-and-only-init-creates-a-ledger.md)). The server's write gates answer `409 no_ledger` for every other Edit and for `/reread` and `/what-if` while the ledger is absent (each first reads the Snapshot again, so a ledger made since is noticed, and a read that fails answers its own error as data with status 200), and `409 ledger_exists` for `create-ledger` once it is present, without running `init`. An `init` that answers `created:false` because an agent made the ledger first is a success, and the whole Snapshot is read again after either answer.
- The envelope's `details.database` names the absolute path of the `traj.db` `init` would create, so the page can show that path without parsing the message.

## Considered options

- **A: the shell runs `init` before the server starts.** Rejected: it breaks [cli ADR 0039](../../../cli/docs/adr/0039-the-working-directory-runs-nothing-and-only-init-creates-a-ledger.md), where only `init` creates a ledger, and with a `TRAJ_HOME` mismatch it silently creates an empty `~/.traj` instead of the ledger the person meant to open.
- **C: a desktop-only welcome page that runs `init` itself.** Rejected: it would be a second UI beside the Dashboard, and a second way to write the ledger through IPC, with its own guards to keep in step.

## Consequences

- The result and the one progress line of `traj dashboard` are unchanged; it simply no longer exits for a missing ledger. A stage-one refusal such as `default_home_refused` still stops it ([cli ADR 0053](../../../cli/docs/adr/0053-a-development-build-refuses-the-default-data-directory.md)).
- The no-ledger Snapshot holds error envelopes in reads that never ran. The page derives its state from `reads.accounts` alone, and the first successful `create-ledger` replaces the whole document with a real read.
- `traj dashboard` now runs a write through the same guarded loopback path as its other Edits; [cli ADR 0041](../../../cli/docs/adr/0041-traj-dashboard-serves-the-dashboard-on-loopback.md) and [cli ADR 0046](../../../cli/docs/adr/0046-traj-dashboard-edits-scenarios-on-loopback.md) record the amendment.
