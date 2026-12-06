# Plan and tax

A user stores a what-if Scenario from the ledger's own Baseline, writes Thailand's 2026 income-tax Levy on a labelled salary, then reads a financial-independence date and a tax-allowance report. Every figure names the Scenario and the as-of date that produced it.

## Sub-features

- `scenario-template` creates a Scenario prefilled from the Baseline, declaring every ledger account.
- `scenario-tax` writes the `th-2026-pit` Levy and labels a Flow for tax.
- `fi-date` reports the survival FI date with tax applied.
- `allowances` reports how much more a contribution allowance could take per tax year.

## How to get to it (user POV)

- Run `traj scenario apply base --template --as-of YYYY-MM-DD`.
- Run `traj scenario tax base --tax th-2026 --label <flow>=income.section40_1`.
- Run `traj fi --scenario base --as-of YYYY-MM-DD --horizon YYYY-MM-DD`.
- Run `traj projection allowances --scenario base --as-of YYYY-MM-DD --horizon YYYY-MM-DD --labels ... --step 10000`.

## Driving it with verify-traj

Preconditions:

- `traj init` has created the ledger; accounts `Opening` (equity), `Cash` (asset) and `Food` (expense) exist, and an opening transaction gives `Cash` a non-negative balance: `traj tx add --opening --from Opening --to Cash --amount 100000.00 --date 2026-01-01 --json`.
- The as-of date is `2026-01-01`, the first day of the Thai tax period, so no Carry-in is needed. The horizon is `2027-12-31`.

- **Create the plan.** Run `verify-traj.sh run --run "$RUN" --name plan -- scenario apply base --template --as-of 2026-01-01 --json`. Exit `0`; JSON has `status:"created"`, `scenario.name:"base"` and a `document.accounts` array declaring the ledger's real account ids.
- **Write the Levy.** Run `verify-traj.sh run --run "$RUN" --name tax -- scenario tax base --tax th-2026 --label salary=income.section40_1 --json`. Exit `0`; JSON has `status:"updated"`, `levy:"th-2026-pit"` and an `allowances` object that lists what was not stated. A second `scenario tax ... --dry-run` must leave the Levy unchanged.
- **Read the FI date.** Run `verify-traj.sh run --run "$RUN" --name fi -- fi --scenario base --as-of 2026-01-01 --horizon 2027-12-31 --json`. Exit `0`; JSON has `tax:"applied"`, `fi.fiDate` and `taxYears` whose entries carry `levy:"th-2026-pit"`, `due`, `owed` and `settlementDate`. The prefilled template has no Flow amounts, so `fi.fiDate` may equal the as-of date; report the value together with `scenario.contentHash` so the figure is traceable to the plan that produced it.
- **Read the allowance headroom.** Run `verify-traj.sh run --run "$RUN" --name allowances -- projection allowances --scenario base --as-of 2026-01-01 --horizon 2027-12-31 --labels allowance.retirement.rmf,allowance.thai_esg --step 10000 --json`. Exit `0`; JSON has the same `asOf`, `scenario.contentHash` and `tax:"applied"` as the FI read, plus `taxYears`. If it exits `3` with `UNDECLARED_BALANCE_ACCOUNT`, the Scenario does not declare an asset or liability in the ledger — recreate it with `--template --as-of` rather than weakening the journey.
- **Prove the plan changed.** Run `verify-traj.sh run --run "$RUN" --name scenario-show -- scenario show base --json`. Exit `0`; the `contentHash` equals the one printed by the `scenario tax` write, which proves the Levy was stored rather than only described in a reply.

## Gotchas

- Starting a projection inside a tax period needs `--carry-in` with every class the Levy reads ("rest": "0.00" for the empty ones). Starting at `2026-01-01` avoids it; do not silently move the as-of date and call the two experiments equivalent.
- A Scenario written from a hand-made document can omit a ledger account and then fail baseline construction with `UNDECLARED_BALANCE_ACCOUNT` (exit `3`). `scenario apply --template --as-of <date>` declares them for you.
- An overdrawn asset is an opening balance the projection keeps: net worth includes the negative amount. An overpaid loan is still refused with `NEGATIVE_AMOUNT` (exit `3`) before any projection. Do not report that refusal as a valid FI date.
- `--labels` order is the order allowances are filled; `RMF` then `ThaiESG` is not the same experiment as the reverse.
- A tax figure is a result of a named Scenario, a Levy and an as-of date. Never report a number from these commands without all three.
