// A holding's own picture when the app has one, and a ticker badge when it does not (ADR 0015).
//
// Crypto: the coin's logo from spothq/cryptocurrency-icons (CC0-1.0), bundled in
// static/instrument-icons/crypto/ and listed in docs/design/instrument-icons/manifest.json.
// Funds: the fund house's app icon, which the app already ships as an investment-app icon
// (ADR 0011 and ADR 0014), matched on the fund code's prefix. Those are trademarks used to
// identify the person's own holding, so they follow the one USE_BANK_ICONS switch; the CC0 coin
// logos do not.
// Stocks have no bundled set of logos yet, so they and an unmatched crypto or fund draw a ticker.
// Gold keeps its asset-class icon.
//
// See docs/adr/0015-a-holding-shows-its-instruments-own-picture-when-one-is-configured.md.

import type { AssetClass } from "./types";
import { USE_BANK_ICONS } from "./bankIcons.ts";

/** Every coin the bundled set has a logo for, in the manifest's order. */
export const CRYPTO_ICON_SYMBOLS: readonly string[] = Object.freeze([
  "BTC",
  "ETH",
  "USDT",
  "BNB",
  "SOL",
  "XRP",
  "USDC",
  "ADA",
  "DOGE",
  "TRX",
  "AVAX",
  "DOT",
  "LINK",
  "MATIC",
  "LTC",
  "BCH",
  "UNI",
  "ATOM",
  "XLM",
  "ETC",
  "FIL",
  "DAI",
  "WBTC",
  "ALGO",
  "ICP",
  "VET",
  "SAND",
  "MANA",
  "APE",
  "CRV",
  "AAVE",
  "MKR",
  "COMP",
  "SNX",
  "GRT",
]);

/**
 * The fund houses whose icon the app bundles, longest prefix first, so `KKP…` never matches
 * `K-…` and `KT-…` never matches `K-…` (ADR 0015).
 */
export const FUND_HOUSE_PREFIXES: readonly { prefix: string; src: string }[] = Object.freeze([
  { prefix: "CIMB-PRINCIPAL", src: "/invest-icons/principalth.webp" },
  { prefix: "PRINCIPAL", src: "/invest-icons/principalth.webp" },
  { prefix: "TISCO", src: "/invest-icons/tiscofunds.webp" },
  { prefix: "ONE-", src: "/invest-icons/oneam.webp" },
  { prefix: "KKP", src: "/bank-icons/kkp.webp" },
  { prefix: "SCB", src: "/invest-icons/scbamfundclick.webp" },
  { prefix: "ES-", src: "/invest-icons/eastspring.webp" },
  { prefix: "UOB", src: "/invest-icons/uobam.webp" },
  { prefix: "K-", src: "/invest-icons/kmyfunds.webp" },
  { prefix: "KT", src: "/invest-icons/ktamfunds.webp" },
  { prefix: "KF", src: "/invest-icons/krungsrifunds.webp" },
  { prefix: "B-", src: "/invest-icons/bblam.webp" },
  { prefix: "LH", src: "/invest-icons/lhfund.webp" },
]);

const CRYPTO_SET: ReadonlySet<string> = new Set(CRYPTO_ICON_SYMBOLS);

/** What a holding row draws: a bundled image, a ticker badge, or its asset-class icon. */
export type InstrumentPicture =
  | { kind: "image"; src: string }
  | { kind: "ticker"; text: string }
  | { kind: "class" };

/** A symbol as the resolver compares it: upper-cased, with runs of whitespace collapsed. */
function fold(text: string): string {
  // A pasted en or em dash reads as the hyphen fund codes use (B–INNOTECH is B-INNOTECH).
  return text.replace(/[\u2013\u2014\u2212]/g, "-").replace(/\s+/g, " ").trim().toUpperCase();
}

/**
 * The ticker badge's text: the first run of letters and digits in the symbol, cut to 4
 * characters (`KUB`, `MYFUND` → `MYFU`), or the name's first character by code point when the
 * symbol has none (a Thai name). Empty when there is nothing to show.
 */
export function tickerText(symbol: string, name: string): string {
  const run = /[A-Z0-9]+/.exec(fold(symbol))?.[0];
  if (run) return run.slice(0, 4);
  return Array.from(fold(name))[0] ?? "";
}

/**
 * The holding's picture. `useBankIcons` is the USE_BANK_ICONS switch, taken as a parameter so a
 * test can turn the fund-house icons off without changing the constant: the bundled coin logos
 * are CC0 and never follow it.
 */
export function instrumentPicture(
  assetClass: AssetClass,
  symbol: string,
  name: string,
  useBankIcons: boolean = USE_BANK_ICONS,
): InstrumentPicture {
  // Gold has no ticker worth showing (ADR 0015).
  if (assetClass === "gold") return { kind: "class" };
  // A holding with no symbol yet (the add form, mid-typing) is resolved from its name instead.
  const code = fold(symbol) || fold(name);
  if (assetClass === "crypto" && CRYPTO_SET.has(code)) {
    return { kind: "image", src: `/instrument-icons/crypto/${code.toLowerCase()}.webp` };
  }
  if (assetClass === "fund" && useBankIcons) {
    const house = FUND_HOUSE_PREFIXES.find((entry) => code.startsWith(entry.prefix));
    if (house) return { kind: "image", src: house.src };
  }
  const text = tickerText(code, name);
  return text === "" ? { kind: "class" } : { kind: "ticker", text };
}
