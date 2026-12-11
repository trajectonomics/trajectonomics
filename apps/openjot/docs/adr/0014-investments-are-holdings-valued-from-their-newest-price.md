---
status: accepted
---

# Investments are holdings valued from their newest price

People in Thailand hold funds, stocks, crypto and gold in investment apps (Bitkub, InnovestX,
Finnomena, Webull TH, Gold Now and others) and in bank apps that sell funds (K PLUS, Dime). The
Wallet tab's Total assets leaves all of it out. This ADR adds investments to Wallets. It extends
[ADR 0009](0009-wallet-balances-count-forward-from-a-balance-check.md) and does not change its
balance rule for money.

The platform (trajectonomics.com) will publish prices later. The app must work without it, with
no account and no network, so every value can come from the person, and a price from the
platform only replaces one when it is newer.

## Terms

- **Investment app**: a Wallet whose `accounts.kind` is `invest`. The registry is
  `src-tauri/src/invest_apps.rs`; each app's Play listing, developer and icon source are in
  `docs/design/invest-icons/manifest.json`. They are seeded with `enabled = 0` and enabled when
  the person adds one, so 59 apps never crowd the record wallet picker, the record filter or the
  slip-scanning bank list.
- **Holding**: one asset in one Wallet, of one **asset class**: `fund`, `stock`, `crypto` or
  `gold`. A stock also has a **market**, `th` (SET and mai) or `us`. Any Wallet of kind `bank`,
  `wallet` or `invest` can hold holdings; `cash` cannot. Dime! is two Wallets sharing a colour
  and icon: `dime` the bank for cash and slips, and `dimeinvest` ("DIME Invest") the investment
  app for stock and fund holdings (#1483). The names differ because ledger account names are
  unique across types.
- **Holding check**: "at `<set_at>`, this holding was `<units>` units, the app said it was worth
  `<value>`, and it cost `<cost>` in total". Value and cost are optional. Checks are append-only,
  like Balance anchors.
- **Price**: baht per unit of one instrument, either implied by a holding check (value ÷ units)
  or published by the platform.

## Decision

### Storage

```sql
CREATE TABLE IF NOT EXISTS holdings (
    id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL,
    asset_class TEXT NOT NULL,   -- fund | stock | crypto | gold
    market TEXT,                 -- th | us for a stock, NULL otherwise
    name TEXT NOT NULL,          -- as typed, trimmed, 1 to 40 characters
    symbol TEXT NOT NULL,        -- the name upper-cased, inner whitespace collapsed to one space
    created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS holding_checks (
    id TEXT PRIMARY KEY,
    holding_id TEXT NOT NULL,
    units TEXT NOT NULL,         -- canonical decimal
    value_satang INTEGER,        -- NULL when not given
    cost_satang INTEGER,         -- NULL when not given
    local_date TEXT NOT NULL,
    set_at TEXT NOT NULL         -- RFC 3339 with offset
);
CREATE INDEX IF NOT EXISTS idx_holding_checks ON holding_checks(holding_id, set_at);
CREATE TABLE IF NOT EXISTS instrument_prices (
    instrument_key TEXT PRIMARY KEY,
    price_thb TEXT NOT NULL,     -- canonical decimal, baht per unit
    price_as_of TEXT NOT NULL,   -- RFC 3339 with offset
    fetched_at TEXT NOT NULL
);
```

The **instrument key** is `fund:<SYMBOL>`, `crypto:<SYMBOL>`, `gold:<SYMBOL>`,
`stock:th:<SYMBOL>` or `stock:us:<SYMBOL>`. One Wallet cannot hold two holdings with the same
key (`holding_taken`).

### Units are exact decimals

Units are text, never floating point: what the person typed is what is stored. A units string is
`^[0-9]+(\.[0-9]+)?$` after the app removes commas and spaces, with at most 13 integer digits, 18
fraction digits and a value of at most 1,000,000,000,000 (`units_invalid` otherwise). The
canonical form drops leading zeros (keeping one before the point) and trailing fraction zeros.
`0` is allowed: a holding that was sold out is worth 0. A non-zero amount below 0.00000001 is
refused (`units_invalid`), because at 8 decimal places it would read as sold out.

Arithmetic reads units and prices as `i128` at 8 decimal places, truncating any further digits
(BTC's smallest unit is 10⁻⁸; the error is below one satang for any real holding). Value and cost
are whole satang from 0 to 100,000,000,000,000 (`amount_invalid` otherwise). A platform price is
at most 1,000,000,000 baht per unit. Within these limits no product overflows `i128`; the code
still uses checked arithmetic, and an overflow, or a computed value above the money limit, makes
the value unknown rather than wrong.

### A holding's value

At read time, with `L` the holding's latest check by parsed `set_at` instant:

1. If `L.units` is 0, the value is 0.
2. Otherwise the candidates are the **check price**, from the latest check `C` (by instant) with
   a value and more than 0 units, and the **platform price** for the holding's instrument key.
   The newer candidate wins; on equal instants the check wins.
3. The value is:
   - `L.value_satang` exactly, when the winner is `L` itself;
   - `round(L.units × C.value_satang ÷ C.units)`, when the winner is an older check `C`;
   - `round(L.units × price_thb × 100)`, when the winner is the platform price;
   - unknown, when there is no candidate.

Rounding is half up to the satang (every amount here is non-negative). The result carries
`valueAsOf` (the winning candidate's instant) and the cost from `L`. The gain is value minus cost
when both are known. Cost is not carried forward from older checks: the update sheet fills it in,
so leaving it empty means "I don't know".

So a person who bought more units and typed only the new units keeps a known value at the last
price they saw, and a later platform price replaces it the moment it is newer.

### Wallet totals

ADR 0009's totals gain holdings:

- A Wallet's balance is the sum of its known slots and its known holding values, or unknown when
  none is known. It is complete when every counted slot and every holding is known.
- An investment app's main slot is its **cash** (labelled Cash, not Main). It counts toward the
  sum, completeness and the card only once it is in use: it has an anchor, or a record other than
  a card-statement line moves money from or to it with no pocket. Many investment apps hold no
  cash, and an unused cash slot must not ask for a balance. Main slots of other kinds always
  count, as before.
- A Wallet with a holding has activity and is listed.
- The payload's `investedSatang` sums the known holding values of the listed Wallets, and Total
  assets includes them. The Wallet tab's header splits Total assets into cash and investments.

### Writes

`add_holding` writes the holding, its first check and `accounts.enabled = 1` in one SQLite
transaction. `update_holding` may rename the holding (re-checking the key) and always appends a
check. `remove_holding` deletes the holding and its checks in one transaction; records are never
touched. An investment app is enabled only by its first saved holding, never by opening the add
form, and `remove_holding` hides it again (`enabled = 0`) when it is left with no holding,
anchor, pocket or record, so an app the person tried and dropped leaves every picker. Removing a Wallet only hides it (ADR 0009), so its holdings come back with it. The
backup JSON gains `holdings` and `holdingChecks`; `instrument_prices` is a public cache and is
left out.

## The price feed (for the platform)

The app reads prices from static JSON files the platform publishes, and this section is the
contract. The client is `src-tauri/src/prices.rs`: it checks every asset class a holding uses at
most once every 6 hours, stores each file's newest prices and the file itself, and refreshes on
startup and whenever the Wallet tab is shown. A class the platform answers 404 for is remembered
as checked, so it is asked again only when its 6 hours are up. A network failure writes nothing
and is tried again after an hour at the earliest; a success is not remembered beyond the 6-hour
check, since an Android process can stay alive for days. The "Update investment prices" switch in Info turns all of it off:
no request is made while it is off. The stored files also supply the add-holding form's symbol
suggestions, merged after the bundled catalogue so the app's own names win.

- `GET <base>/openjot/prices/v1/<assetClass>.json`, where `<assetClass>` is `fund`, `stock`,
  `crypto` or `gold`. Plain GET, no cookies, no identifiers, cacheable by a CDN.
- The app downloads whole files, only for the asset classes the person holds with a symbol, and
  at most once every 6 hours per file. It never sends what it holds, how much, or any ID, so the
  platform learns only that someone opened the app. A setting turns the fetch off.
- Body:

  ```json
  {
    "schema": 1,
    "assetClass": "stock",
    "builtAt": "2026-12-03T17:05:00+07:00",
    "instruments": [
      {
        "symbol": "PTT",
        "market": "th",
        "nameEn": "PTT PCL",
        "nameTh": "ปตท.",
        "priceThb": "33.25",
        "priceAsOf": "2026-12-03T16:40:00+07:00"
      }
    ]
  }
  ```

- `symbol` is canonical and upper-case: a fund's SEC abbreviated name (`K-USA-A(A)`), a SET or
  mai ticker with `"market": "th"`, a US ticker with `"market": "us"`, a crypto ticker (`BTC`),
  and for gold `GOLD965` (baht per baht-weight of 96.5% gold, the Gold Traders Association's
  buy-back price) or `GOLD9999G` (baht per gram of 99.99% gold). `market` is present only for
  stocks.
- `priceThb` is the price in baht as a decimal string with at most 8 fraction digits; the
  platform converts USD prices at its own rate. It is the price the holder could sell at: the
  last trade for a stock or crypto, the latest NAV for a fund, the buy-back price for gold.
- `priceAsOf` is when that price was true (a fund's NAV date, a market's close), not when the
  file was built. The app stores a row only when its `priceAsOf` is newer than the one it has,
  and drops any row that breaks the grammar.
- The same files give the add-holding form its symbol suggestions.

The platform serves `crypto.json` from Bitkub's public THB ticker through the OpenJot Worker,
refreshed at most every 15 minutes; the other classes return 404 until they are served.

## Why not a trade ledger

A ledger of buys and sells (units, price and fees per trade) would compute units, cost and gain
without asking. But every app shows the person their current units and value, people buy
through many apps the app never sees, and one missed trade makes every later figure wrong with
no way to tell which. A check of what the app shows is always right when it is made, can be
corrected by checking again, and needs one writer, which is ADR 0009's reasoning for balances.
Trades can come later as movements between checks, the way records move a balance forward from
its anchor.

## Why prices are baht only

The person reads value in baht in most Thai apps; Dime and IBKR show US dollars. Storing a
currency per holding needs an exchange rate the app does not have offline. With the platform feed
a US stock needs only its units, because the feed's price is already in baht. Until then a person
with US holdings types their baht value. A native-currency display is a later change.

## Consequences

- `tests/unit/invest-apps.test.mjs` checks that `src/lib/investApps.ts` lists exactly the
  registry's ids and that every one has `static/invest-icons/<id>.webp`. The icons are each
  app's Play icon (ADR 0011's decision, under the same `USE_BANK_ICONS` switch), built by
  `scripts/invest-icons.py` from the manifest, and named in the third-party notices. When an icon
  is missing or fails to load, the badge draws the app's asset-class icon on its colour.
- Every UI list of accounts outside the Wallet tab hides investment apps the person has not
  added; the slip-scanning bank list hides them always.
- Analytics events for holdings are not added here: the privacy policy lists every event, and
  adding one changes it.
