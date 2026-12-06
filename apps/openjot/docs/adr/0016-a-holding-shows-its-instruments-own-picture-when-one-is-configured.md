---
status: accepted
---

# A holding shows its instrument's own picture when one is configured

[ADR 0014](0014-investments-are-holdings-valued-from-their-newest-price.md) draws every holding
with its asset-class icon, so BTC and ETH look the same. The owner asked on 2026-12-03 for each
stock, fund and crypto to show its own picture when the app has one, and a fallback when it
does not.

## Decision

`src/lib/instrumentIcons.ts` resolves a holding (asset class, market, symbol) to one of three
pictures, in this order:

1. **A configured image.**
   - **Crypto:** the coin's logo from [spothq/cryptocurrency-icons](https://github.com/spothq/cryptocurrency-icons)
     at tag v0.18.1 (CC0-1.0), bundled as `static/instrument-icons/crypto/<symbol>.webp`. The list
     and its source are in `docs/design/instrument-icons/manifest.json`, and
     `scripts/instrument-icons.py` builds the files. Coins the set lacks (KUB, SIX, JFIN, SHIB and
     most coins newer than 2022) fall through.
   - **Funds:** the fund house's app icon, which the app already bundles (ADR 0011 and ADR 0014),
     matched on the fund code's prefix, longest first: `K-` K-My Funds, `KKP` KKP, `KT` KTAM,
     `KF` Krungsri, `SCB` SCBAM, `B-` BBLAM, `PRINCIPAL` and `CIMB-PRINCIPAL` Principal, `UOB`
     UOBAM, `TISCO` TISCO, `ES-` Eastspring, `ONE-` ONEAM, `LH` LH Fund. These are trademarks used
     to identify the person's own holding, so they follow the same `USE_BANK_ICONS` switch.
   - **Stocks:** none yet. No freely licensed set of SET and US company logos exists, so stock
     logos wait for the platform (below).
2. **A ticker badge**, for a stock, crypto or fund with no image: the first run of letters and
   digits in the symbol, at most 4 characters (`PTT`, `AAPL`, `KUB`), or the name's first character
   when it has none (a Thai name), on the asset class's colour. The Wallet sheet's larger badge
   shows up to 4 characters; the small badge on a Wallet card and in the add form shows only the
   first, an initial beside the full name, because 4 characters in 20 pixels cannot be read.
3. **The asset-class icon**, for gold, which has no ticker worth showing.

A bundled image that fails to load falls back to the ticker badge, like a Wallet badge falls back
to its drawn mark.

## Later: pictures from the platform

The platform may publish a picture pack per asset class beside the price files (ADR 0014,
"The price feed"), which would also give stocks their logos. It must be fetched the same way as
prices: whole files, only for classes the person holds, never one picture at a time, because a
request per instrument would tell the server what the person holds. A pack's picture is used
before the bundled one when both exist.

## Consequences

- `tests/unit/instrument-icons.test.mjs` checks the resolver's order and prefixes, and that every
  crypto symbol in the manifest has its file.
- The holding rows on the Wallet tab and in the Wallet sheet, and the add-holding form's name
  field, draw this picture. The update form keeps the asset-class icon beside the class name.
- `THIRD_PARTY_NOTICES.md` credits the CC0 crypto set.
