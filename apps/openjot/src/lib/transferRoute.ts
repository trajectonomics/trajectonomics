// What one side of a transfer row draws: the wallet's badge and, for a sub-wallet,
// the pocket's icon disc. A side with no wallet (money from or to outside the app)
// keeps its name as text, and a transfer between two slots of the same wallet still
// draws both sides, so the move reads at a glance. A buy names the holding it went
// into after its Wallet (ADR 0017). Pure: records and lists in.

import { pocketLook, type PocketLook } from "./pocketLook.ts";
import { pocketLabel, pocketOrdinals } from "./pocketName.ts";
import type { Account, HoldingItem, PocketItem, RecordItem } from "./types";

/** The sub-wallet a side draws, in the pocket's own style. */
export interface TransferRoutePocket extends PocketLook {
  id: string;
  name: string;
}

export interface TransferRouteSide {
  /** The wallet whose badge this side draws; null when the record names no wallet. */
  account: Account | null;
  /** The pocket's icon disc, or null for the wallet's main slot. */
  pocket: TransferRoutePocket | null;
  /** The wallet and pocket names, or the text a side with no wallet shows. */
  name: string;
}

/** What a buy row adds under its route: the holding and the units it bought. */
export interface TransferRouteBuy {
  holding: HoldingItem;
  units: string;
}

export interface TransferRoute {
  from: TransferRouteSide;
  to: TransferRouteSide;
  /** Set on a buy whose holding still exists; null on every other record. */
  buy: TransferRouteBuy | null;
}

/** The parts of a record a transfer row reads, so a display-only record still works. */
export type TransferRouteRecord = Pick<
  RecordItem,
  | "accountId"
  | "pocketId"
  | "toAccountId"
  | "toPocketId"
  | "toHoldingId"
  | "units"
  | "payeeRaw"
  | "note"
  | "receiverAcctLast4"
>;

/**
 * The record's own text names the other side of the transfer, so it stands in for
 * whichever side has no wallet; `outsideLabel` covers a transfer with no text. A buy's
 * money comes from a Wallet or from Outside, never from its note.
 */
function sideText(record: TransferRouteRecord, outsideLabel: string, isBuy: boolean): string {
  if (isBuy) return outsideLabel;
  return record.payeeRaw?.trim() || record.note?.trim() || outsideLabel;
}

function side(
  accountId: string | null,
  pocketId: string | null,
  accounts: readonly Account[],
  pockets: readonly PocketItem[],
  ordinals: Map<string, number>,
  lang: "en" | "th",
  fallbackText: string,
): TransferRouteSide {
  const account = accountId === null ? null : (accounts.find((item) => item.id === accountId) ?? null);
  if (account === null) return { account: null, pocket: null, name: fallbackText };
  const walletName = lang === "th" ? account.nameTh : account.nameEn;
  // A pocket belongs to its wallet; a stale id from another wallet draws nothing.
  const pocket =
    pocketId === null
      ? null
      : (pockets.find((item) => item.id === pocketId && item.accountId === account.id) ?? null);
  if (pocket === null) return { account, pocket: null, name: walletName };
  const pocketName = pocketLabel(pocket.name, ordinals.get(pocket.id), lang);
  return {
    account,
    pocket: { id: pocket.id, name: pocketName, ...pocketLook(pocket, account) },
    name: `${walletName} · ${pocketName}`,
  };
}

/**
 * The two sides of a transfer record, in drawing order. Both sides are drawn even
 * when they name the same wallet, because a move between its main slot and a pocket
 * is still a move the row must show. A buy's destination is the holding's Wallet,
 * followed by the holding's name when it still exists; a removed holding leaves the
 * Wallet name alone.
 */
export function transferRoute(
  record: TransferRouteRecord,
  accounts: readonly Account[],
  pockets: readonly PocketItem[],
  holdings: readonly HoldingItem[],
  lang: "en" | "th",
  outsideLabel: string,
): TransferRoute {
  const toHoldingId = record.toHoldingId ?? null;
  const isBuy = toHoldingId !== null && toHoldingId !== "";
  const text = sideText(record, outsideLabel, isBuy);
  const ordinals = pocketOrdinals(pockets);
  const from = side(record.accountId, record.pocketId, accounts, pockets, ordinals, lang, text);
  let toSide = side(
    record.toAccountId,
    record.toPocketId,
    accounts,
    pockets,
    ordinals,
    lang,
    text,
  );
  // A transfer to outside that names the receiver's digits says which account it was, so
  // the person can open the record and pick the wallet it belongs to (ADR 0018).
  const toLast4 = record.receiverAcctLast4 ?? null;
  if (!isBuy && toSide.account === null && toLast4 !== null && toLast4 !== "") {
    toSide = { ...toSide, name: `${outsideLabel} · •••${toLast4}` };
  }
  const holding = isBuy
    ? (holdings.find(
        (item) => item.id === toHoldingId && item.accountId === toSide.account?.id,
      ) ?? null)
    : null;
  const units = record.units ?? null;
  return {
    from,
    to: holding === null ? toSide : { ...toSide, name: `${toSide.name} · ${holding.name}` },
    buy: holding !== null && units ? { holding, units } : null,
  };
}
