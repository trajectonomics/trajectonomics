// The investment rules a screen shares: the four asset classes and how each is drawn, the
// units and baht parsers the add and update sheets use, and the gain a holding shows.
//
// The backend owns the real rules (src-tauri/src/holdings.rs). These helpers only prepare a
// person's typing and format what the backend already worked out.
//
// See docs/adr/0013-investments-are-holdings-valued-from-their-newest-price.md.

import type { IconName } from "@trajectonomics/brand/current/icons.mjs";
import type { AssetClass } from "./types";

export const ASSET_CLASSES: readonly AssetClass[] = Object.freeze(["fund", "stock", "crypto", "gold"]);

/** The badge icon of each asset class, and the fallback when an app's own icon cannot load. */
export const ASSET_CLASS_ICON: Readonly<Record<AssetClass, IconName>> = Object.freeze({
  fund: "chart-pie",
  stock: "chart-line",
  crypto: "hand-coins",
  gold: "scale",
});

/** The badge colour behind an asset-class icon. */
export const ASSET_CLASS_COLOR: Readonly<Record<AssetClass, string>> = Object.freeze({
  fund: "#6366F1",
  stock: "#0EA5E9",
  crypto: "#F59E0B",
  gold: "#CA8A04",
});

/** At most 1,000,000,000,000 units, as the backend accepts. */
const MAX_UNITS = 1_000_000_000_000n;
const UNITS_SCALE = 8;
/** At most 100,000,000,000,000 satang, as the backend accepts. */
const MAX_AMOUNT_SATANG = 100_000_000_000_000n;

const UNITS_PATTERN = /^[0-9]+(\.[0-9]+)?$/;

/** A units field's text with the commas and spaces the person may type taken out. */
export function cleanUnitsInput(text: string): string {
  return text.replace(/[,\s]/g, "");
}

/**
 * Canonical units text (`"007.50"` becomes `"7.5"`, `"0"` stays `"0"`), or null when the text
 * is not a units string the backend accepts. The grammar is `^[0-9]+(\.[0-9]+)?$`, at most 13
 * integer digits, 18 fraction digits and 1,000,000,000,000 units.
 */
export function parseUnitsInput(text: string): string | null {
  const cleaned = cleanUnitsInput(text);
  if (!UNITS_PATTERN.test(cleaned)) return null;
  const [integerPart, fractionPart = ""] = cleaned.split(".") as [string, string?];
  const significant = integerPart.replace(/^0+/, "");
  // The digit limit counts what was typed, leading zeros included (ADR 0013).
  if (integerPart.length > 13 || fractionPart.length > 18) return null;
  const whole = significant === "" ? 0n : BigInt(significant);
  const padded = (fractionPart + "0".repeat(UNITS_SCALE)).slice(0, UNITS_SCALE);
  const scaled = whole * 10n ** BigInt(UNITS_SCALE) + BigInt(padded);
  if (scaled > MAX_UNITS * 10n ** BigInt(UNITS_SCALE)) return null;
  const canonicalFraction = fractionPart.replace(/0+$/, "");
  const canonicalInteger = significant === "" ? "0" : significant;
  return canonicalFraction === "" ? canonicalInteger : `${canonicalInteger}.${canonicalFraction}`;
}

/**
 * Baht text as whole satang, rounded half up when more than two fraction digits are typed, or
 * null when the text is not an amount from 0 to 100,000,000,000,000 satang.
 */
export function parseBahtInput(text: string): number | null {
  const cleaned = cleanUnitsInput(text);
  if (!UNITS_PATTERN.test(cleaned)) return null;
  const [integerPart, fractionPart = ""] = cleaned.split(".") as [string, string?];
  const significant = integerPart.replace(/^0+/, "");
  if (significant.length > 13 || fractionPart.length > 18) return null;
  const whole = significant === "" ? 0n : BigInt(significant);
  const padded = (fractionPart + "000").slice(0, 3);
  let satang = whole * 100n + BigInt(padded.slice(0, 2));
  if (padded[2]! >= "5") satang += 1n;
  if (satang > MAX_AMOUNT_SATANG) return null;
  return Number(satang);
}

/** Canonical units text with thousands separators, e.g. `"1250.5"` -> `"1,250.5"`. */
export function formatUnits(units: string): string {
  const [integerPart, fractionPart] = units.split(".");
  const grouped = (integerPart ?? "0").replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return fractionPart === undefined ? grouped : `${grouped}.${fractionPart}`;
}

/** Value minus cost as a percentage of cost, or null when either is unknown or cost is 0. */
export function gainPercent(valueSatang: number | null, costSatang: number | null): number | null {
  if (valueSatang === null || costSatang === null || costSatang === 0) return null;
  return ((valueSatang - costSatang) / costSatang) * 100;
}
