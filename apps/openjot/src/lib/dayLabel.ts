// The day gutter's printed label. The backend sends "Today" or an English weekday
// (Mon..Sun); a Thai UI prints its own short form so the gutter is entirely Thai.
// The gutter's `=== 'Today'` colour check keeps using the raw value, not this label.

import { t, type Lang } from "./i18n.ts";

const THAI_DAY: Record<string, string> = {
  Sun: "อา.",
  Mon: "จ.",
  Tue: "อ.",
  Wed: "พ.",
  Thu: "พฤ.",
  Fri: "ศ.",
  Sat: "ส.",
};

/** The day-gutter label for `dayOfWeek` in `lang`; an unknown value is printed unchanged. */
export function dayLabel(dayOfWeek: string, lang: Lang): string {
  if (dayOfWeek === "Today") return t(lang, "today");
  return lang === "th" ? THAI_DAY[dayOfWeek] ?? dayOfWeek : dayOfWeek;
}
