// Counted UI labels: English has a one form and a many form, while Thai has no plural
// form, so both of its keys hold the same text. `transferCount.ts` keeps the day card's
// own label; this is the shared helper for the rest.

import { t, type I18nKey, type Lang } from "./i18n.ts";

/**
 * The label for a count: the one key for exactly one, the many key otherwise. `{n}` and
 * `{count}` become the number, and `vars` fills any other placeholder.
 */
export function countLabel(
  count: number,
  lang: Lang,
  one: I18nKey,
  many: I18nKey,
  vars: Record<string, string> = {},
): string {
  let text = t(lang, count === 1 ? one : many);
  const filled: Record<string, string> = {
    n: String(count),
    count: String(count),
    ...vars,
  };
  for (const [name, value] of Object.entries(filled)) {
    text = text.replaceAll(`{${name}}`, value);
  }
  return text;
}

/** The Home banner after old slips were re-read and had slips attached to them. */
export function slipRereadAttachedToast(
  updated: number,
  transfers: number,
  lang: Lang,
): string {
  return [
    countLabel(updated, lang, "slipRereadDoneOne", "slipRereadDone"),
    t(lang, "slipRereadTransfers").replace("{n}", String(transfers)),
    t(lang, "slipRereadAttached"),
  ].join(" · ");
}

/** The Info banner after re-reading old slips, including the non-slip rows it removed. */
export function slipRereadRemovedToast(
  updated: number,
  transfers: number,
  removed: number,
  lang: Lang,
): string {
  return [
    countLabel(updated, lang, "slipRereadDoneOne", "slipRereadDone"),
    t(lang, "slipRereadTransfers").replace("{n}", String(transfers)),
    countLabel(removed, lang, "slipRereadRemovedOne", "slipRereadRemoved"),
  ].join(" · ");
}
