// Which wallet a new record starts on. Cash is the default only while it is one of the
// person's wallets; otherwise the first wallet that is not an investment app, because a
// record is money in or out of a wallet, not a holding (ADR 0014, ADR 0017).

import type { Account } from "./types";

export function defaultRecordAccountId(accounts: Account[]): string {
  const cash = accounts.find((account) => account.id === "cash");
  if (cash !== undefined && cash.enabled) return "cash";
  // A card is a debt, not a place money starts from, so a new record never defaults to one.
  const first = accounts.find(
    (account) => account.enabled && account.kind !== "invest" && account.kind !== "card",
  );
  return first?.id ?? "cash";
}
