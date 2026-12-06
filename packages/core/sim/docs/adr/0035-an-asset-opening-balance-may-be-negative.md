# An asset's opening balance may be negative

Status: accepted.

ADR 0001 rounds growth half-up and says a balance is never negative, because `roundHalfUp` takes a non-negative numerator. ADR 0026 in the CLI then refused an overdrawn asset: stating it would have been a negative amount the engine rejected, and dropping or clamping it would have made the Baseline disagree with the Ledger. An overdraft is a real opening (cli ADR 0072: an asset may be negative). This ADR is the engine half of letting a projection keep it (#1115).

## Decision

- **An asset's Baseline `amount` may be negative.** `check()` accepts a safe-integer amount, negative included, when the balance's Account is an asset. A liability's amount stays the positive amount owed: a negative one is `NEGATIVE_AMOUNT`. A negative `basis` stays `NEGATIVE_AMOUNT`. An Account the Scenario does not declare is still `UNDECLARED_BALANCE_ACCOUNT`, and a negative amount on one the checker cannot tell is an asset stays `NEGATIVE_AMOUNT`.
- **Growth of a negative amount is the negation of growth of its magnitude.** `grow`, `deflate`, a price-path `inflateBy` and `deflateBy`, and nominal `interestOf` round half-up on the magnitude, which is half away from zero. A non-negative amount takes the same path as before, including the early return when the rate is 0 or the day count is 0. One year at 100% still turns 500 into 1,000 and turns −500 into −1,000. Nominal interest on a negative capitalised balance is the negation of the same interest.
- **An overdraft takes no return on a Return series.** On a Return series, and so on every Market path, a negative amount stays as it is for each row and earns 0. The fixed-rate path is different: it keeps the negation above, which is interest on the overdraft. A non-negative holding that the row formula nudges below zero still reports zero (ADR 0005).
- **Money may go into an overdraft.** A move may leave an asset below zero only when the result is not lower than the balance before it: surplus, a Contribution, a purchase, an employer share or a transfer in. A move that would take an asset below zero and below its previous balance is still refused. On a nominal Account such an inflow does not capitalise the running period early. On a Return series only the money that lifts the balance above zero starts earning.
- **Cost basis counts only what ends above zero.** Money into an overdrawn gain-tracked asset adds basis for the part that lifts the balance above zero, and none while the balance stays below. An untaxed transfer carries that same share of the basis it moved.
- **Nothing comes out of an overdraft.** A fee is not charged and a payout is 0. A spending rule whose portfolio sums below zero fixes its year on a portfolio of 0, so it spends nothing. A planned sale or a transfer out moves nothing. A Derived transfer, sale or payout that reads its own source, when that asset is at or below zero on the date, is not evaluated: it moves nothing and is no `NEGATIVE_AMOUNT`. A liability that owes nothing still lends.
- **An overdraft is not undrawable money.** The FI answer's undrawable money sums only the positive values of the assets that are locked or absent from `withdraw`.

## Considered options

Refusing the negative amount in `check()`, as before, was rejected: the CLI already accepts the value at `account value` and `account add --file`, and the refusal then stops every projection. Clamping the opening to zero was rejected in ADR 0026 and stays rejected. Representing the overdraft as a liability was rejected: it is still the same asset account, overdrawn.

## Consequences

Existing projections of non-negative balances are unchanged, so the parity cases are not regenerated. An overpaid loan is still not a Baseline amount. A Levy share that reads a negative asset value is the signed scale it already had.
