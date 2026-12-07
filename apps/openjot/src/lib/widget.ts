// Home-screen widget (#81). The app writes this snapshot after each open and Android draws it
// (MooWidget.kt), so the widget never reads the database itself.

import type { OpenStreak } from "./openStreak.ts";

export interface WidgetSnapshot {
  /** The local day of the last counted open, YYYY-MM-DD. */
  date: string;
  /** Days in a row OpenJot has been opened, ending on `date`. */
  streakDays: number;
  theme: string;
  labels: {
    /**
     * No longer drawn (the status line says what to do). MooWidget.kt still checks for this key
     * to tell a snapshot that counts opens from one written before the open streak, so it stays.
     */
    streakUnit: string;
    doneToday: string;
    keepItUp: string;
    comeBack: string;
    tapToStart: string;
    /** The Add and Scan buttons' descriptions, and the launcher shortcuts' names (#1339). */
    add: string;
    scan: string;
  };
}

/** `{n}` in `comeBack` is the number of whole days since the last counted open. */
const LABELS = {
  en: {
    streakUnit: "day streak",
    doneToday: "See you tomorrow!",
    keepItUp: "Open today to keep it!",
    comeBack: "{n} days away. Come back!",
    tapToStart: "Tap to start!",
    add: "Add",
    scan: "Scan",
  },
  th: {
    streakUnit: "วันต่อเนื่อง",
    doneToday: "เจอกันพรุ่งนี้!",
    keepItUp: "เปิดวันนี้นะ อย่าให้หลุด!",
    comeBack: "หายไป {n} วันแล้ว กลับมานะ!",
    tapToStart: "แตะเพื่อเริ่ม!",
    add: "เพิ่ม",
    scan: "สแกน",
  },
} as const;

/** The widget's only content: the open streak. `streak` is null before the first recorded open. */
export function widgetSnapshot(
  streak: OpenStreak | null,
  options: { lang: "en" | "th"; theme: string }
): WidgetSnapshot {
  return {
    date: streak?.last ?? "",
    streakDays: streak?.days ?? 0,
    theme: options.theme,
    labels: { ...LABELS[options.lang] },
  };
}

/**
 * What the old widget buttons asked for: open the new-record sheet, or scan slips. The widget is
 * one tap target now, but an install that still has the old layout can send these, so the app-side
 * handling stays.
 */
export type WidgetAction = "add" | "scan";

export function parseWidgetAction(value: unknown): WidgetAction | null {
  return value === "add" || value === "scan" ? value : null;
}

/** How many home-screen widgets are placed. 0 in the browser, the Demo and when the bridge is missing. */
export function widgetCount(): number {
  try {
    const count =
      typeof window === "undefined" ? undefined : window.MooJotAndroid?.widgetCount?.();
    return typeof count === "number" && Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
  } catch {
    return 0;
  }
}

/**
 * Asks Android to pin the widget. False when the launcher cannot pin, in the Demo and in the browser.
 * A false answer means the sheet should show the manual steps.
 */
export function requestPinWidget(): boolean {
  try {
    return (
      typeof window !== "undefined" && window.MooJotAndroid?.requestPinWidget?.() === true
    );
  } catch {
    return false;
  }
}
