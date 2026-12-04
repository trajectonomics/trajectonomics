# A projection states an overdrawn asset

Status: accepted. Not yet released.

`traj account value` accepts a negative value on an asset. Its help says an asset's value "may be negative", and ADR-0072 records the same rule: a liability's value is positive, and an asset may be negative. `traj account add --file` accepts one too, because a row's value is that same valuation. After either write, `baseline show`, `projection run`, the monthly rows and `fi` failed with `NEGATIVE_AMOUNT`, and `scenario apply <name> --template` was refused the same way, because the Baseline mapping refused any amount that would be negative once stated (ADR-0026). A person who types an overdraft on the Accounts screen could not make a plan (#1115).

## Decision

- **The Baseline states an overdrawn asset.** The Ledger's negative asset Balance is the engine's negative opening amount, in minor units, and `baseline show` prints it as a negative decimal. It is not dropped and not clamped: either would make the document disagree with the Ledger. Net worth includes it, so an asset of −5.00 is a net worth of −5.00.
- **The template and the projection run.** `scenario apply <name> --template --as-of` no longer refuses that Ledger. The document is unchanged — it still declares the account at a zero rate and does not copy the balance — and `projection run`, its monthly rows and `fi` then read the negative opening. At a zero rate the overdraft stays that amount. At a positive rate it grows as the negation of the same positive balance (sim ADR 0035).
- **An overpaid loan is still refused.** A liability is stated as the positive amount owed. A debit balance on a loan is negative once stated, the engine still rejects that, and the mapping still fails the whole Baseline with `NEGATIVE_AMOUNT`, naming the account and both amounts. A negative liability value at `account value` and `account add --file` stays `valuation_value_negative`.

## Considered options

Refusing the negative asset at `account value` and `account add`, and changing the help text, was rejected. ADR-0072 already allows it, `tx add --opening` already opens an overdrawn asset (ADR-0036), and the dead end was the projection, not the write. The sentence in ADR-0026 that the simulation cannot yet express an overdraft was the temporary limit, and it names this as the way out.

## Consequences

The Accounts screen can keep a negative asset and still save a plan. The Dashboard note that a Baseline `NEGATIVE_AMOUNT` is an overdrawn asset or an overpaid loan now describes only the overpaid loan. A zero balance is still omitted from the Baseline, and a positive one still projects as it did.
