// Each bank or wallet app's real icon, copied from its Google Play listing
// (144x144 WebP; the package, developer and source URL of each are in
// docs/design/bank-icons/manifest.json). They are trademarks of their owners,
// used only to identify the person's own accounts at that app (ADR 0011).
//
// The drawn marks in walletMarks.ts stay as the fallback for an unknown id or
// an icon that fails to load.
//
// Set USE_BANK_ICONS to false to fall back to our drawn marks everywhere at
// once (for example if a bank asks us to stop).
export const USE_BANK_ICONS = true;

export const BANK_ICON_IDS = [
  "kbank",
  "scb",
  "ktb",
  "bbl",
  "ttb",
  "gsb",
  "bay",
  "truemoney",
  "make",
  "paotang",
  "cimb",
  "uob",
  "clicx",
  "kept",
  "dime",
  "kkp",
  "ghb",
  "baac",
  "tisco",
  "lhb",
] as const;

const KNOWN = new Set<string>(BANK_ICON_IDS);

/** The bundled icon path for a known bank id, or null to draw our own mark instead. */
export function bankIconSrc(id: string): string | null {
  return USE_BANK_ICONS && KNOWN.has(id) ? `/bank-icons/${id}.webp` : null;
}
