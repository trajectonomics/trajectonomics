# An asset's opening balance may be negative

Status: accepted.

ADR 0001 rounds growth half-up and says a balance is never negative, because `roundHalfUp` takes a non-negative numerator. ADR 0026 in the CLI then refused an overdrawn asset: stating it would have been a negative amount the engine rejected, and dropping or clamping it would have made the Baseline disagree with the Ledger. An overdraft is a real opening (cli ADR 0072: an asset may be negative). This ADR is the engine half of letting a projection keep it (#1115).

## Decision

- **An asset's Baseline `amount` may be negative.** `check()` accepts a safe-integer amount, negative included, when the balance's Account is an asset. A liability's amount stays the positive amount owed: a negative one is `NEGATIVE_AMOUNT`. A negative `basis` stays `NEGATIVE_AMOUNT`. An Account the Scenario does not declare is still `UNDECLARED_BALANCE_ACCOUNT`, and a negative amount on one the checker cannot tell is an asset stays `NEGATIVE_AMOUNT`.
- **Growth of a negative amount is the negation of growth of its magnitude.** `grow`, `deflate`, a price-path `inflateBy` and `deflateBy`, and nominal `interestOf` round half-up on the magnitude, which is half away from zero. A non-negative amount takes the same path as before, including the early return when the rate is 0 or the day count is 0. One year at 100% still turns 500 into 1,000 and turns −500 into −1,000. Nominal interest on a negative capitalised balance is the negation of the same interest.
- **A Return series follows the same rule when the holding starts negative.** The linear row formula is applied with that signed rounding. A non-negative holding that the formula nudges below zero still reports zero, and `earning` still stops at zero for that holding (ADR 0005). Withdrawing the whole of a non-negative balance mid-row still leaves nothing.

## Considered options

Refusing the negative amount in `check()`, as before, was rejected: the CLI already accepts the value at `account value` and `account add --file`, and the refusal then stops every projection. Clamping the opening to zero was rejected in ADR 0026 and stays rejected. Representing the overdraft as a liability was rejected: it is still the same asset account, overdrawn.

## Consequences

Existing projections of non-negative balances are unchanged, so the parity cases are not regenerated. An overpaid loan is still not a Baseline amount. An overdrawn asset holds nothing to take: a fee on it is not charged, and a planned sale or a transfer out of it moves nothing, so none of them can pay into the overdraft. A Levy share that reads a negative asset value is the signed scale it already had.
