// Pure rules for the automatic slip scan on entry (cold launch and returning to
// the app). No Svelte, Tauri or DOM imports beyond localStorage in the two
// storage helpers, so tests/unit/autoScan.test.mjs can drive them in plain Node.

import { FIRST_SCAN_MONTHS } from "./onboarding.ts";
import { monthPeriod, periodForKey, type MonthPeriod } from "./period.ts";

/** The app does not scan again on every entry: ten minutes between auto scans. */
export const AUTO_SCAN_COOLDOWN_MS = 10 * 60 * 1000;

/** localStorage key, written by every successful album scan (manual or auto). */
export const LAST_SCAN_AT_KEY = "openjot_last_scan_at";

/** The last successful scan's timestamp in ms, or null when none was recorded. */
export function loadLastScanAt(): number | null {
  try {
    if (typeof window === "undefined") return null;
    const raw = window.localStorage.getItem(LAST_SCAN_AT_KEY);
    if (raw === null) return null;
    const value = Number(raw);
    return Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
}

/** Records a successful scan; storage restrictions never break the scan itself. */
export function saveLastScanAt(now: number): void {
  try {
    if (typeof window === "undefined") return;
    window.localStorage.setItem(LAST_SCAN_AT_KEY, String(now));
  } catch {
    // ignore storage restrictions
  }
}

/** Whether enough time has passed (or the clock moved back) to scan on entry. */
export function autoScanDue(lastAt: number | null, now: number): boolean {
  if (lastAt === null || !Number.isFinite(lastAt) || !Number.isFinite(now)) return true;
  if (lastAt > now) return true;
  return now - lastAt >= AUTO_SCAN_COOLDOWN_MS;
}

/**
 * Where an auto scan starts: the beginning of the newest already-scanned period,
 * no earlier than the oldest period the first-run tour would have scanned, and
 * the current period when nothing usable is recorded. Unix seconds, as the
 * Android scanner expects. Custom "Month starts on" days are honoured.
 */
export function autoScanSinceSec(scannedMonths: string[], monthStartDay: number, now: number): number {
  const today = new Date(now);
  const current = monthPeriod(0, monthStartDay, today);
  const floor = monthPeriod(-(FIRST_SCAN_MONTHS - 1), monthStartDay, today);
  let newest: MonthPeriod | null = null;

  for (const key of scannedMonths) {
    const period = periodForKey(key, monthStartDay);
    if (!period || period.start > current.start) continue;
    if (newest === null || period.start > newest.start) newest = period;
  }

  const start = newest === null ? current.start : newest.start < floor.start ? floor.start : newest.start;
  return Math.floor(start.getTime() / 1000);
}
