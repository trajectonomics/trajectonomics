// Which wallet a new record starts on. The wallet last used for a new spending or income record
// comes first, while it is still an enabled, non-investment wallet; otherwise Cash is the default
// while it is one of the person's wallets, and else the first wallet that is not an investment
// app, because a record is money in or out of a wallet, not a holding (ADR 0014, ADR 0017).

import { usableSlot, type SlotPocket } from "./rememberedSlots.ts";
import type { Account, WalletSlot } from "./types";

export function defaultRecordAccountId(accounts: Account[]): string {
  const cash = accounts.find((account) => account.id === "cash");
  if (cash !== undefined && cash.enabled) return "cash";
  // A card is a debt, not a place money starts from, so a new record never defaults to one.
  const first = accounts.find(
    (account) => account.enabled && account.kind !== "invest" && account.kind !== "card",
  );
  return first?.id ?? "cash";
}

/** The slot a new spending or income record starts on: the last one used, else `defaultRecordAccountId`. */
export function defaultRecordSlot(
  accounts: Account[],
  last: WalletSlot | null,
  pockets: readonly SlotPocket[],
): WalletSlot {
  const usable = last === null ? null : usableSlot(last, accounts, pockets);
  const account = usable?.accountId ? accounts.find((item) => item.id === usable.accountId) : undefined;
  if (usable !== null && account !== undefined && account.kind !== "invest" && account.kind !== "card") {
    return usable;
  }
  return { accountId: defaultRecordAccountId(accounts), pocketId: null };
}
