# Import a statement

A user downloads a CSV statement in the CLI's one template, imports it once, and re-importing the same file is a no-op because each row carries an idempotency key.

## Sub-features

- `import-template` prints the exact CSV header.
- `import-add` writes one transaction per new CSV row.
- `import-read` finds the imported row through the ledger list and its project dimension.
- `import-duplicate` reports a replayed `external_ref` as a duplicate and writes nothing.

## How to get to it (user POV)

- Run `traj tx import --template` to see the columns.
- Fill the template and run `traj tx import <file>`.
- Run `traj tx list --project <name>` to find the imported rows.
- Run the same import a second time.

## Driving it with verify-traj

Preconditions:

- `traj init` has created the ledger; accounts `Cash` (asset) and `Food` (expense) exist from [setup and accounts](./setup-and-accounts.md).
- The fixture exists at `skills/internal/skills/verify-traj/features/fixtures/statement.csv`, containing exactly:

  ```csv
  date,from,to,amount,memo,external_ref,project
  2026-03-05,Cash,Food,45.00,Lunch,stmt-0001,lunch
  ```

- No transaction has `external_ref` `stmt-0001`.

- **Print the template.** Run `verify-traj.sh run --run "$RUN" --name template -- tx import --template`. Exit `0`; stdout is the single header line `date,from,to,amount,memo,external_ref,project`. This path opens no data directory.
- **Import the file.** From the worktree root, run `verify-traj.sh run --run "$RUN" --name import -- tx import "$PWD/skills/internal/skills/verify-traj/features/fixtures/statement.csv" --json`. Exit `0`; JSON has `counts` of `{"added":1,"duplicate":0,"rejected":0}` and one row with `status:"added"`, `externalRef:"stmt-0001"` and `line:2`.
- **Read the side effect.** Run `verify-traj.sh run --run "$RUN" --name imported -- tx list --project lunch --json`. Exit `0`; the one transaction has `memo:"Lunch"` and both postings carry `dimensions.project:"lunch"`.
- **Re-import.** Run the same import command again with `--name reimport`. Exit `0`; the row's `status` is `"duplicate"`, `counts` is `{"added":0,"duplicate":1,"rejected":0}`, and the transaction `id` equals the first import's id. A final `tx list --project lunch --json` still has one transaction, which proves the replay wrote nothing.

## Gotchas

- The CSV column order and header are the contract; a renamed or reordered header is rejected rather than guessed.
- The accounts named in `from` and `to` must already exist. This fixture needs `Cash` and `Food` before the first import.
- `external_ref` is the idempotency key, not the date or the amount. Editing the memo alone still replays the same key as a duplicate.
- Pass the fixture by absolute path: `traj` resolves a relative file against the caller's working directory, which is not necessarily the worktree root.
- `--dry-run` reports the rows it would write; prove what it skipped with `tx list --json`, as in [record transactions](./record-transactions.md).
