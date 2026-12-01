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
    streakUnit: string;
    doneToday: string;
    keepItUp: string;
    comeBack: string;
    tapToStart: string;
  };
}

/** `{n}` in `comeBack` is the number of whole days since the last counted open. */
const LABELS = {
  en: {
    streakUnit: "day streak",
    doneToday: "See you tomorrow!",
    keepItUp: "Open OpenJot today to keep your streak",
    comeBack: "We miss you! {n} days away. Come back and jot.",
    tapToStart: "Tap to start your streak",
  },
  th: {
    streakUnit: "วันต่อเนื่อง",
    doneToday: "เจอกันพรุ่งนี้!",
    keepItUp: "เปิดแอปวันนี้เพื่อรักษาสถิตินะ",
    comeBack: "คิดถึงนะ! หายไป {n} วันแล้ว กลับมาจดกันเถอะ",
    tapToStart: "แตะเพื่อเริ่มสถิติ",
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
