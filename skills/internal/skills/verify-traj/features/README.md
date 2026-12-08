# traj verification map

This directory is the maintained source for proving the user-facing behavior of the `traj` CLI. Read this index before driving, then use the matching feature file as the recipe. A proof of one convenient entry point is incomplete when the map lists others.

## Baseline preconditions

- From the worktree root, call the helper at `skills/internal/skills/verify-traj/scripts/verify-traj.sh`. Its `launch` prints `RUN=<path>`; pass that path as `--run "$RUN"` to every later subcommand.
- The helper sets `DO_NOT_TRACK=1` and `TRAJ_HOME=<RUN>/home` on every `traj` process. The home is made under `~/.cache/traj-verify` at launch, is checked non-empty, and is never `$HOME/.traj`. Refuse to drive any run whose marker or home is missing.
- Run `doctor` once after `launch`. It prints `ROOT`, `BIN`, `traj --version`, `TRAJ_HOME` and `DO_NOT_TRACK`. It does not run `traj doctor`: that command writes a probe file and opens the database.
- Start a ledger with `traj init`. Charts of accounts and the opening balance are per-run state; each feature file says what it needs beyond the empty ledger.
- Files named in a recipe are passed by absolute path under this folder (`features/fixtures/`), from the worktree root.

## Driving conventions

- One `verify-traj.sh run` per step, sharing the same `RUN`; use `--name <slug>` so the transcript filename says the step. Add `--json` when you need to assert a field, and read the transcript's `EXIT:` line when a step is meant to fail.
- Treat every command as literal. Keep quoted names, amounts, dates and external refs unchanged.
- Do not call a `traj` from `PATH`, and do not set `TRAJ_HOME` by hand. The helper owns both.
- Never weaken a journey to make it pass. If a precondition is missing, report `inconclusive` with the command and the reason, and put the reason in that feature's `Gotchas`.

## Proof and skip reporting

- Capture the action and the resulting state, not just a command's own reply: the transcript holds the command, stdout, stderr and exit code; a second read holds the stored value.
- A mutation proves its side effect with a read-only second view — `traj tx list --json`, `traj account list --json`, `traj balance --as-of ... --trial-balance --json` — not with the write's response alone.
- A `--dry-run` proves what it skipped by observing the ledger before and after, not by trusting the flag's name.
- Record the feature ID and the entry point used with every artifact in the pull request's `## Verification` section. A path you could not reach is `inconclusive`, never verified through a different path.
- `cleanup` removes only `<RUN>/home`; `evidence/` survives. Confirm the transcripts are still there after cleanup.

## Feature entry contract

Each feature file starts with an H1 title and one paragraph describing the user-visible behavior. It then uses exactly four H2 sections in this order:

1. `Sub-features` lists short IDs with one line for each behavior.
2. `How to get to it (user POV)` lists every user entry point.
3. `Driving it with verify-traj` starts with `Preconditions:` and uses labeled bullets that pair each user action with an exact command and observable result.
4. `Gotchas` lists traps that can waste or invalidate a verification run.

Every driven step ends in an observable end state: an exact output line or a named `--json` field. Keep implementation details out of the map. Name only user paths, stable handles, required state, commands and observable proof.

## Features

- [Setup and accounts](./setup-and-accounts.md) covers init, adding and listing accounts, and a dry-run close.
- [Record transactions](./record-transactions.md) covers a transaction, reading its balance back and the trial balance.
- [Import a statement](./import-statement.md) covers the CSV template, one import, the idempotency key and a re-import no-op.
- [Reports](./reports.md) covers net worth and profit and loss at a date.
- [Plan and tax](./plan-and-tax.md) covers a prefilled Scenario, the Thai Levy, an FI date and a tax-allowance report.
- [Sync](./sync.md) covers two devices of one account: sync init and join, a push and a pull, then identical exports from both.
