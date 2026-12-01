// The short label drawn inside a Wallet's badge when the account has no drawn mark.
// A known bank app draws its mark from walletMarks.ts (our own drawings, never a bank's
// logo; ADR 0010); this label is the fallback. An id with no label, cash included,
// draws the Wallet icon instead.

const BADGE_LABELS: Readonly<Record<string, string>> = {
  kbank: "K+",
  scb: "SCB",
  ktb: "KTB",
  bbl: "BBL",
  ttb: "ttb",
  gsb: "MyMo",
  bay: "KMA",
  truemoney: "TMN",
  make: "MAKE",
  paotang: "PT",
  cimb: "CIMB",
  uob: "UOB",
  clicx: "CLICX",
  kept: "Kept",
  dime: "DIME",
  kkp: "KKP",
  ghb: "GHB",
  baac: "BAAC",
  tisco: "TSC",
  lhb: "LHB",
};

/** The short mark for an account id, or null when the badge should draw the Wallet icon. */
export function walletBadgeLabel(id: string): string | null {
  return BADGE_LABELS[id] ?? null;
}

function channel(value: number): number {
  const scaled = value / 255;
  return scaled <= 0.03928 ? scaled / 12.92 : ((scaled + 0.055) / 1.055) ** 2.4;
}

/** WCAG relative luminance of a `#rrggbb` colour, 0 (black) to 1 (white). */
export function relativeLuminance(color: string): number {
  const match = /^#?([0-9a-f]{6})$/i.exec(color.trim());
  if (match === null) return 0;
  const hex = match[1]!;
  const red = Number.parseInt(hex.slice(0, 2), 16);
  const green = Number.parseInt(hex.slice(2, 4), 16);
  const blue = Number.parseInt(hex.slice(4, 6), 16);
  return 0.2126 * channel(red) + 0.7152 * channel(green) + 0.0722 * channel(blue);
}

/** Black text on a light badge colour, white on a dark one. */
export function walletBadgeTextColor(color: string): "#18181b" | "#ffffff" {
  return relativeLuminance(color) > 0.45 ? "#18181b" : "#ffffff";
}
