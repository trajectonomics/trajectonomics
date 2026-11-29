# Setup and accounts

A user creates a ledger, builds a chart of accounts by name, sees it listed, and previews an archive without losing the account.

## Sub-features

- `init-create` creates the empty database under the scratch `TRAJ_HOME`.
- `account-add` writes an account with a type and currency.
- `account-list` shows every account by name with its id and type.
- `account-close-dry` reports the archive and rolls it back.

## How to get to it (user POV)

- Run `traj init` in an empty data directory.
- Run `traj account add <name> --type <type> --currency THB`.
- Run `traj account list`.
- Run `traj account close <name> --dry-run` to see the archive before doing it.

## Driving it with verify-traj

Preconditions:

- `launch` printed a `RUN` and `doctor` passed; `TRAJ_HOME` is the run's scratch `home/`.
- The scratch ledger is empty: no `traj.db` yet.

- **Create the ledger.** Run `verify-traj.sh run --run "$RUN" --name init -- init`. Exit `0`; stdout names `directory: <RUN>/home`, `database: <RUN>/home/traj.db` and `created: true`.
- **Add an asset.** Run `verify-traj.sh run --run "$RUN" --name add-cash -- account add Cash --type asset --currency THB --json`. Exit `0`; JSON has `"dryRun":false` and `account` with `name:"Cash"`, `type:"asset"`, `currency:"THB"` and a non-null `id`.
- **Add an expense.** Run `verify-traj.sh run --run "$RUN" --name add-food -- account add Food --type expense --currency THB --json`. Exit `0`; `account.type` is `"expense"` and `account.name` is `"Food"`.
- **Read the chart back.** Run `verify-traj.sh run --run "$RUN" --name list -- account list --json`. Exit `0`; the `accounts` array contains both `Cash` and `Food` with the ids the adds returned.
- **Preview a close.** Run `verify-traj.sh run --run "$RUN" --name close-dry -- account close Food --dry-run --json`. Exit `0`; JSON has `"dryRun":true`, `status:"archived"` and a non-null `account.archivedAt`. A second `account list --json` still shows `Food` with `archivedAt:null`, which proves the write was rolled back.

## Gotchas

- `traj init` refuses an existing ledger; a second init is not a reset. Use a fresh `launch` for a clean baseline.
- Adding an existing account name exits `5` with an error envelope on stderr, not stdout. Assert `EXIT: 5` in the transcript.
- `--dry-run` reports a changed row, so its reply alone is not proof that nothing was written. Always read the chart back.
- An account's `id` is generated at write time. Read it from the add's JSON or the list; do not hard-code one in an assertion.
