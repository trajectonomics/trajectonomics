// What a pocket is called on screen. Rust names a pocket after the masked account
// number a slip taught it (`•••2218`) and keeps that name to find the pocket again
// (ADR 0018), so the stored name stays; the person reads "Pocket N" instead, and the
// digits stay on the row's second line. Pure: pockets and a language in, text out.

import { t, type Lang } from "./i18n.ts";
import type { PocketItem } from "./types";

const ACCOUNT_NUMBER_NAME = /^•••\d{3,4}$/;

/** True for a blank name or one that is only a masked account number (`•••2218`). */
export function isAccountNumberName(name: string): boolean {
  const trimmed = name.trim();
  return trimmed === "" || ACCOUNT_NUMBER_NAME.test(trimmed);
}

type OrderedPocket = Pick<PocketItem, "id" | "accountId" | "sortOrder" | "archived">;

/**
 * A stable 1-based number for every non-archived pocket in its wallet, by `sortOrder`
 * then id. Named pockets are numbered too, so renaming one never moves another's number.
 */
export function pocketOrdinals(pockets: readonly OrderedPocket[]): Map<string, number> {
  const byAccount = new Map<string, OrderedPocket[]>();
  for (const pocket of pockets) {
    if (pocket.archived) continue;
    const list = byAccount.get(pocket.accountId);
    if (list === undefined) byAccount.set(pocket.accountId, [pocket]);
    else list.push(pocket);
  }

  const ordinals = new Map<string, number>();
  for (const list of byAccount.values()) {
    list.sort(
      (left, right) =>
        left.sortOrder - right.sortOrder ||
        (left.id < right.id ? -1 : left.id > right.id ? 1 : 0),
    );
    list.forEach((pocket, index) => ordinals.set(pocket.id, index + 1));
  }
  return ordinals;
}

/** The name a person sees for a pocket: its own name, or "Pocket N" for a masked one. */
export function pocketLabel(name: string, ordinal: number | undefined, lang: Lang): string {
  if (!isAccountNumberName(name)) return name;
  if (ordinal === undefined) return t(lang, "pocketUnnumbered");
  return t(lang, "pocketNumbered").replace("{n}", String(ordinal));
}
