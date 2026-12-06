---
status: accepted
---

# A buy is a transfer into a holding

[ADR 0014](0014-investments-are-holdings-valued-from-their-newest-price.md) values a holding only
from what the person checks in their app, and left trades for later "as movements between checks,
the way records move a balance forward from its anchor". On 2026-12-03 the owner asked to record a
buy from Add record. This ADR adds buys. Sells stay a check: the person updates the units.

## Decision

### A buy is a record

A **buy** is a record of kind `transfer` with two new columns on `records`:

- `to_holding_id`: the holding bought;
- `units`: how many units, a canonical decimal above 0 with ADR 0014's grammar (`units_invalid`).

Its `account_id` and `pocket_id` are the slot the money came from. `NULL` means outside the app, for
example a credit card. The backend sets `to_account_id` to the holding's Wallet and `to_pocket_id`
to `NULL`; whatever the client sent for those is ignored. `amount_satang` is what was paid, fees
included.

`upsert_record` validates a record with `to_holding_id`:

- its kind is `transfer` (`buy_kind_invalid`);
- the holding exists (`unknown_holding`);
- the units are valid and above 0;
- it has no repeat (`buy_not_recurring`), because the units change with every buy.

`units` is stored only with `to_holding_id`. A buy may come from the cash slot of the holding's own
Wallet (THB in Bitkub buying BTC in Bitkub); that is not a transfer to the same slot. Editing a buy
may change anything, including its holding: every figure is derived, so the holding follows at once.
Deleting it removes it.

### Money

[ADR 0009](0009-wallet-balances-count-forward-from-a-balance-check.md)'s balance rule gains one
case: a buy subtracts from its source slot and **adds to no slot**, because the money became the
holding. An investment app's cash slot is not "in use" (ADR 0014) because of a buy into one of its
holdings. A buy is a transfer, so it is never spending or income in any total.

### Units, cost and value

Checks, buys and platform prices are ordered by one key `K = (local date, instant)`, the order ADR
0009 counts records in:

| Item | Local date | Instant |
|---|---|---|
| check | its `local_date` | its `set_at` |
| buy | its `local_date` | its `created_at` |
| platform price | the date of `price_as_of` in the device's time zone | `price_as_of` |

With `L` the latest check by `K`:

- A buy **counts** when `K(buy) > K(L)` and its local date has arrived. A buy before `L` is already
  inside the check.
- A buy's units and cost count whatever its source. A statement row's money still stays out of
  every balance.
- **units** = `L.units` + the counted buys' units, added exactly at 18 decimal places.
- **cost** = `L.cost` + the counted buys' amounts when `L.cost` is known; otherwise unknown.
- **Price candidates** are ADR 0014's two, plus every buy whose date has arrived and whose units are
  above 0, priced at amount ÷ units. The newest by `K` wins; on a tie the check wins, then the buy,
  then the platform.
- **value**:
  - 0 when the units are 0;
  - `L.value` exactly when `L` wins and no buy counts;
  - otherwise `round(units × winning price)`, as ADR 0014 computes it. A check or buy price is a
    ratio (`units × amount ÷ its units`, in `i128` at 8 places). Rounding is half up, and the
    result is unknown above the money limit.

So buying 0.01 BTC for 30,000 ฿ adds 0.01 BTC and 30,000 ฿ of cost, and values the whole holding at
3,000,000 ฿ per BTC until a newer check or platform price arrives.

### Buying something new

`buy_holding` records a buy into an existing holding, or into a new one described the way
`add_holding` takes it (Wallet, asset class, market, name). For a new holding, one SQLite
transaction writes:

1. the holding;
2. a starting check of 0 units, no value and cost 0, dated `0000-01-01` with `set_at` the time
   it is written. Every buy into the holding counts from it, whatever date the buy has now or
   is given later;
3. the buy record;
4. `enabled = 1` on its Wallet.

Removing a holding (ADR 0014) keeps its buy records. They stay transfers out of their source slot,
and show the Wallet's name with no holding.

### Recording one

Add record gets a fourth tab, **Invest**, beside Spending, Income and Transfers. It has:

- the amount paid, on the numpad;
- **Pay from**, a Wallet or Outside;
- **Buy**, which picks a holding or adds a new one (Wallet, asset class, market, name);
- **Units**, the date and a note.

It has no category and no repeat. A holding's update sheet gets a **Record a buy** button that
opens this tab with the holding chosen. The record row on Home shows the route "Pay from → Wallet ·
holding" and the units bought.

## Why not a buy that is only a check

A buy could write a new check (units + bought, cost + paid). But then the money side would need its
own record anyway, and editing or deleting the buy would leave a check that no longer matches.
As a record, a buy has one writer, and both the cash it took and the units it added stay derived,
which is ADR 0009's reason for anchors.

## Consequences

- `RecordItem` and `RecordInput` gain `toHoldingId` and `units`. The backup's `records` carry them.
  The CSV export is unchanged: a buy is a transfer row there.
- `HoldingItem.units` and `costSatang` now include counted buys.
- Sells, a buy repeated on a schedule (DCA), and recognising a slip that pays an investment app are
  later changes.
