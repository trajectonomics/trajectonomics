// The day card's transfer count, with a singular form: "1 Transfer", "2 Transfers".
// The tab label's `transfers` key stays the plain noun.

import { t, type Lang } from "./i18n.ts";

/** The day card's transfer count label: singular for exactly one, plural otherwise. */
export function transferCountLabel(count: number, lang: Lang): string {
  if (count === 1) return t(lang, "transferCountOne");
  return t(lang, "transferCountMany").replace("{count}", String(count));
}
