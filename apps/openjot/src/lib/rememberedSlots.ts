// The wallet choices the app remembers between records: the wallet a new record starts on,
// the transfer pair, the wallet a buy is paid from for each holding, and the wallet each person
// was last paid back into. Each is a small JSON value in localStorage under an `openjot_` key
// (rule 6 in AGENTS.md). A read or write that fails (no window, a full store, private mode)
// leaves the default in place.

import type { Account, WalletSlot } from "./types";

// A new identifier, so it uses `openjot` rather than the `moojot` localStorage keys.
export const LAST_RECORD_WALLET_KEY = "openjot_last_record_wallet";
export const LAST_TRANSFER_KEY = "openjot_last_transfer";
export const HOLDING_PAY_FROM_KEY = "openjot_holding_pay_from";
export const PAYBACK_WALLETS_KEY = "openjot_payback_wallets";

/** A pocket as the remembered slots need it. An archived pocket is not picked again. */
export interface SlotPocket {
  id: string;
  accountId: string;
  archived: boolean;
}

/** The two slots of a transfer: where the money comes from and where it goes. */
export interface TransferPair {
  from: WalletSlot;
  to: WalletSlot;
}

/**
 * The storage to read or write. `undefined` means the browser's own localStorage; an
 * explicit `null` means "nowhere", which the tests use and an SSR render gets anyway.
 */
function store(storage?: Storage | null): Storage | null {
  if (storage !== undefined) return storage;
  try {
    if (typeof window === "undefined") return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

function readJson(key: string, storage?: Storage | null): unknown {
  try {
    const raw = store(storage)?.getItem(key) ?? null;
    return raw === null ? null : JSON.parse(raw);
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown, storage?: Storage | null): void {
  try {
    store(storage)?.setItem(key, JSON.stringify(value));
  } catch {
    // The next record starts on the default, as it did before this was remembered.
  }
}

/** A stored slot, or `null` when the value is not one. */
export function parseSlot(value: unknown): WalletSlot | null {
  if (typeof value !== "object" || value === null) return null;
  const { accountId, pocketId } = value as Record<string, unknown>;
  if (accountId !== null && typeof accountId !== "string") return null;
  if (pocketId !== null && pocketId !== undefined && typeof pocketId !== "string") return null;
  return { accountId, pocketId: typeof pocketId === "string" ? pocketId : null };
}

/** The slots remembered under a key, by id. A value that is not a map keeps none. */
function readSlotMap(key: string, storage?: Storage | null): Record<string, WalletSlot> {
  const raw = readJson(key, storage);
  const map: Record<string, WalletSlot> = {};
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return map;
  for (const [id, value] of Object.entries(raw)) {
    const slot = parseSlot(value);
    if (slot !== null) map[id] = slot;
  }
  return map;
}

function lastSlotIn(key: string, id: string, storage?: Storage | null): WalletSlot | null {
  const map = readSlotMap(key, storage);
  return Object.hasOwn(map, id) ? map[id] : null;
}

function rememberSlotIn(key: string, id: string, slot: WalletSlot, storage?: Storage | null): void {
  const map = readSlotMap(key, storage);
  map[id] = slot;
  writeJson(key, map, storage);
}

/** The wallet the last new spending or income record was saved on, when it had one. */
export function lastRecordSlot(storage?: Storage | null): WalletSlot | null {
  const slot = parseSlot(readJson(LAST_RECORD_WALLET_KEY, storage));
  return slot !== null && slot.accountId !== null ? slot : null;
}

export function rememberLastRecordSlot(slot: WalletSlot, storage?: Storage | null): void {
  writeJson(LAST_RECORD_WALLET_KEY, slot, storage);
}

/** The pair the last new transfer was saved with. */
export function lastTransferPair(storage?: Storage | null): TransferPair | null {
  const raw = readJson(LAST_TRANSFER_KEY, storage);
  if (typeof raw !== "object" || raw === null) return null;
  const { from, to } = raw as Record<string, unknown>;
  const fromSlot = parseSlot(from);
  const toSlot = parseSlot(to);
  return fromSlot !== null && toSlot !== null ? { from: fromSlot, to: toSlot } : null;
}

export function rememberLastTransferPair(pair: TransferPair, storage?: Storage | null): void {
  writeJson(LAST_TRANSFER_KEY, pair, storage);
}

/** The wallet a buy into this holding was last paid from. `null` is Outside. */
export function holdingPayFrom(holdingId: string, storage?: Storage | null): WalletSlot | null {
  return lastSlotIn(HOLDING_PAY_FROM_KEY, holdingId, storage);
}

export function rememberHoldingPayFrom(
  holdingId: string,
  slot: WalletSlot,
  storage?: Storage | null,
): void {
  rememberSlotIn(HOLDING_PAY_FROM_KEY, holdingId, slot, storage);
}

/** The wallet this person was last paid back into, or `null` when none is remembered. */
export function lastPaybackSlot(personId: string, storage?: Storage | null): WalletSlot | null {
  return lastSlotIn(PAYBACK_WALLETS_KEY, personId, storage);
}

export function rememberPaybackSlot(
  personId: string,
  slot: WalletSlot,
  storage?: Storage | null,
): void {
  rememberSlotIn(PAYBACK_WALLETS_KEY, personId, slot, storage);
}

/**
 * The slot as it can be picked now: `null` when its wallet is off or gone; its pocket dropped
 * to the wallet's main slot when that pocket is gone or archived. Outside is always usable.
 */
export function usableSlot(
  slot: WalletSlot,
  accounts: readonly Account[],
  pockets: readonly SlotPocket[],
): WalletSlot | null {
  if (slot.accountId === null) return { accountId: null, pocketId: null };
  const account = accounts.find((candidate) => candidate.id === slot.accountId);
  if (account === undefined || !account.enabled) return null;
  const live =
    slot.pocketId !== null &&
    pockets.some(
      (pocket) =>
        pocket.id === slot.pocketId && pocket.accountId === slot.accountId && !pocket.archived,
    );
  return { accountId: slot.accountId, pocketId: live ? slot.pocketId : null };
}

/** A remembered slot whose wallet is still enabled (Outside always is), else `null`. Pockets are checked later, once wallets load. */
export function enabledSlot(slot: WalletSlot | null, accounts: readonly Account[]): WalletSlot | null {
  if (slot === null) return null;
  if (slot.accountId === null) return slot;
  return accounts.some((account) => account.id === slot.accountId && account.enabled) ? slot : null;
}

/**
 * The pair as a transfer can start on it now: both slots are usable, neither lost its pocket,
 * both are real wallets, and they are not the same slot. Otherwise `null`: the default applies.
 */
export function usableTransfer(
  pair: TransferPair,
  accounts: readonly Account[],
  pockets: readonly SlotPocket[],
): TransferPair | null {
  const from = usableSlot(pair.from, accounts, pockets);
  const to = usableSlot(pair.to, accounts, pockets);
  if (from === null || to === null || from.accountId === null || to.accountId === null) return null;
  if (from.pocketId !== pair.from.pocketId || to.pocketId !== pair.to.pocketId) return null;
  if (from.accountId === to.accountId && from.pocketId === to.pocketId) return null;
  return { from, to };
}

/**
 * The id of the holding a buy just created, found in the wallets it was written to. A new holding
 * has no id until the backend writes it, so it is matched by its wallet and its name.
 */
export function newHoldingId(
  wallets: readonly { holdings: readonly { id: string; accountId: string; name: string }[] }[],
  created: { accountId: string; name: string },
): string | null {
  const name = created.name.trim().toLowerCase();
  const match = wallets
    .flatMap((wallet) => wallet.holdings)
    .find((holding) => holding.accountId === created.accountId && holding.name.trim().toLowerCase() === name);
  return match?.id ?? null;
}
