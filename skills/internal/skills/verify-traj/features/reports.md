# Reports

A user asks what the ledger is worth at a date and what income minus expenses was over a period. Both reports are reads: they must agree with the balances and the Trial Balance without changing the ledger.

## Sub-features

- `networth-at-date` states the assets and liabilities behind net worth at an as-of date.
- `pnl-period` states income minus expenses for a period, optionally narrowed to a project.
- `report-cross-check` agrees with `balance` and the Trial Balance from the same data.

## How to get to it (user POV)

- Run `traj report networth --as-of YYYY-MM-DD`.
- Run `traj report pnl --until YYYY-MM-DD`, optionally with `--since` and `--project`.
- Run `traj balance --as-of YYYY-MM-DD --trial-balance` to cross-check.

## Driving it with verify-traj

Preconditions:

- The ledger holds the `2026-03-01` purchase from [record transactions](./record-transactions.md): `Cash` at `"-120.50"`, `Food` at `"120.50"` as of `2026-03-31`.

- **Net worth at a date.** Run `verify-traj.sh run --run "$RUN" --name networth -- report networth --as-of 2026-03-31 --json`. Exit `0`; `rows` contains `Cash` with `amount:"-120.50"`, `totals[0]` is `{"currency":"THB","amount":"-120.50"}`, and `firstTransactionDate` is `"2026-03-01"`.
- **Profit and loss.** Run `verify-traj.sh run --run "$RUN" --name pnl -- report pnl --until 2026-03-31 --json`. Exit `0`; `rows` contains `Food` with `type:"expense"` and `amount:"120.50"`, while `totals[0].amount` is `"-120.50"`. The expense's positive row and the negative total are the same figure seen from two sides; name both when reporting it.
- **Cross-check.** Run `verify-traj.sh run --run "$RUN" --name cross -- balance --as-of 2026-03-31 --trial-balance --json`. Exit `0`; `netWorth[0].amount` equals the net worth total above and `trialBalance.totals[0]` has `debit` equal to `credit`. A report that disagrees with this read is a failure, not a formatting difference.
- **Narrow by project.** If the statement from [import a statement](./import-statement.md) was imported, run `report pnl --since 2026-03-01 --until 2026-03-31 --project lunch --json`. Exit `0`; its `rows` contain only the `lunch` posting's account. Without the import, this step is `inconclusive` with the reason "no project-dimensioned transaction" — do not report the unfiltered P&L in its place.

## Gotchas

- `--as-of` is required for `report networth` unless `--monthly` is used; `report pnl` requires `--until` and treats `--since` as optional.
- `--project` filters postings, not whole transactions. A transaction with both a filtered and an unfiltered posting returns only the matching side.
- A negative `netWorth` here is correct: this scratch ledger was never given an opening balance. Do not "fix" it by changing the report; add the opening transaction instead.
- Both reports are pure reads. If a report changes the ledger, suspect the observation (a stale `--run`, a different `TRAJ_HOME`) before the system.
