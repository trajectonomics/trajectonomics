# Record transactions

A user records a purchase between two accounts, sees it in the ledger list, reads the resulting balance back at a date, and checks that the Trial Balance agrees. A preview must leave the ledger untouched.

## Sub-features

- `tx-add` writes a dated transaction with two balanced postings.
- `tx-list` shows the stored transaction with its postings.
- `balance-read` states each account's balance and net worth at an as-of date.
- `trial-balance` asserts that debits equal credits.
- `tx-dry` reports a transaction and rolls the write back.

## How to get to it (user POV)

- Run `traj tx add --from <account> --to <account> --amount <decimal> --date YYYY-MM-DD`.
- Run `traj tx list` to read the ledger.
- Run `traj balance --as-of YYYY-MM-DD --trial-balance`.
- Run `traj tx add ... --dry-run` to preview before writing.

## Driving it with verify-traj

Preconditions:

- `traj init` has created the ledger; accounts `Cash` (asset) and `Food` (expense) exist from [setup and accounts](./setup-and-accounts.md).
- The ledger has no transaction dated `2026-03-01`.

- **Record a purchase.** Run `verify-traj.sh run --run "$RUN" --name record -- tx add --from Cash --to Food --amount 120.50 --date 2026-03-01 --json`. Exit `0`; JSON has `status:"added"`, `dryRun:false` and two `transaction.postings` of `"120.50"` and `"-120.50"` in THB.
- **Read it back.** Run `verify-traj.sh run --run "$RUN" --name list -- tx list --json`. Exit `0`; `transactions` has one entry with the transaction id from the add, `date:"2026-03-01"` and both postings. This is the side-effect proof — the add's own reply is not enough.
- **State the balance.** Run `verify-traj.sh run --run "$RUN" --name balance -- balance --as-of 2026-03-31 --trial-balance --json`. Exit `0`; `rows` has `Cash` at `"-120.50"` and `Food` at `"120.50"`, `netWorth[0]` is `{"currency":"THB","amount":"-120.50"}`, and `trialBalance.totals[0]` has equal `debit` and `credit` of `"120.50"`.
- **Preview another write.** Run `verify-traj.sh run --run "$RUN" --name dry -- tx add --from Cash --to Food --amount 10.00 --date 2026-03-02 --dry-run --json`. Exit `0`; JSON has `"dryRun":true`, `status:"added"` and a null transaction `id`. Run `tx list --json` again: it still holds one transaction, with no `2026-03-02` row. That observation, not the flag's name, is the proof that the preview rolled back.

## Gotchas

- A debit and a credit must balance in the same currency; a lopsided `--postings` document is rejected before a row is written.
- Cash is negative after this purchase. That is valid for `balance`, `report` and a projection: the overdraft is an opening asset balance and net worth includes it. An overpaid loan is still refused, as in [plan and tax](./plan-and-tax.md).
- `--external-ref` is the idempotency key: replaying the same key returns a duplicate instead of a second row. See [import a statement](./import-statement.md).
- `--as-of` is required on `balance` and `report networth`; a date before the first transaction is reported as `noTransactionsBefore:true`.
- The human form and `--json` differ in shape. Assert named JSON fields, not rendered line positions.
