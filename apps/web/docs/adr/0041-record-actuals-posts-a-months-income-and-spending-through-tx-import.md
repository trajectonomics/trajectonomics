# Record actuals posts a month's income and spending through `tx import`

On 2026-11-29 the owner decided that the Dashboard's Check in sends one month's income and spending as one Edit. The Edit is `record-actuals` ([ADR 0008](0008-the-dashboard-edits-scenarios-through-traj-on-loopback.md)); this ADR records why the write is `traj tx import -` and not many `tx add` calls.

## Decision

The server builds one CSV in the template `tx import` reads — `date,from,to,amount,memo,external_ref,project` — and sends it on stdin to `traj tx import -`. Each row is the same simple two-posting transaction `tx add` would build: an income entry runs from its category account to the Count against account; an expense entry runs from the Count against account to its category. The argv is constant (`tx import -`, plus `--dry-run` when previewing), so no id, amount or date the page sent ever becomes a flag. The page sends only ids, sides and the amount strings as typed; the server builds every CSV cell.

## Why not N calls of `tx add`

- **Atomic.** `tx add` writes one transaction per call, so N calls can leave a half-posted month if one fails or the server stops between them. `tx import` builds every row and writes them in one store batch: all of them or none. A refusal lists every bad row at its CSV line in `details.rows`, so the page can name them all.
- **No rollback write.** A preview runs the same import with `--dry-run`: the batch is built and reported, and the ids it minted are printed as null, but nothing is written and no Snapshot is read again. A rollback after N separate writes would still be a sequence of writes to undo; there is nothing to undo here.
- **Idempotent.** Each row carries `external_ref` = `dashboard:actuals:<YYYY-MM>:<category account id>`, built by the server from the date's month, which it has bounded to the As-of month. Re-saving the same amount is reported by the CLI as `duplicate`, in the successful result; saving a different amount is `external_ref_conflict`, in the error envelope. Both come back to the page as data with 200, and neither writes a second transaction.

## Checks before traj runs

The server answers 400 before starting `traj` when the held Snapshot has no chart of accounts, when an id is unknown, when Count against is not an open leaf asset account, when an entry's side differs from its account's type, when a currency differs from Count against's, or when the date is not a real day in the As-of month. A refusal from `traj` — on the dry run or on the write — is answered as data with 200, as every Edit does. The write path's guards (Host, Origin, session token, `application/json`, the 1 MiB body cap, one Edit at a time) are unchanged.

## Consequences

- The Edit's answer carries `imported`, the CLI's `tx import` result, beside the new Snapshot; a preview answers `imported` alone. The page carries it in the Edit session without touching the `record-values` result.
- The date is bounded to the As-of month, so a recorded actual can never post into a month the Snapshot did not read. A check-in early in a month therefore cannot record the month before; that waits for a later change.
- A month is recorded once. The CLI's duplicate test compares the stored row's date, memo and postings, so a second save with a changed amount, the same amount on another day, or the same category counted against another account is `external_ref_conflict`, and because the import is all or nothing, one conflicting row refuses the whole batch. The page names the conflicting rows (CSV line N is entry N − 2) and says how to change one: `traj tx amend` today, and a correcting Edit later.
- Count against is an open leaf asset. Spending put on a credit card (a liability) is out of scope for this Edit.
- The contract in `apps/web/src/lib/contract/import-result.ts` follows `traj schema tx import --json`; `scripts/contract.test.ts` fails when the CLI's answer changes.
