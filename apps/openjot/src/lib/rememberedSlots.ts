// The wallet choices the app remembers between records: the wallet a new record starts on,
// and later the transfer pair and the pay-from wallet of each holding. Each is a small JSON
// value in localStorage under an `openjot_` key (rule 6 in AGENTS.md). A read or write that
// fails (no window, a full store, private mode) leaves the default in place.

import type { Account, WalletSlot } from "./types";

// A new identifier, so it uses `openjot` rather than the `moojot` localStorage keys.
export const LAST_RECORD_WALLET_KEY = "openjot_last_record_wallet";
export const PAYBACK_WALLETS_KEY = "openjot_payback_wallets";

/** A pocket as the remembered slots need it. An archived pocket is not picked again. */
export interface SlotPocket {
  id: string;
  accountId: string;
  archived: boolean;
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
    // The next record starts on the default wallet, as it did before this was remembered.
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

/** The wallet the last new spending or income record was saved on, when it had one. */
export function lastRecordSlot(storage?: Storage | null): WalletSlot | null {
  const slot = parseSlot(readJson(LAST_RECORD_WALLET_KEY, storage));
  return slot !== null && slot.accountId !== null ? slot : null;
}

export function rememberLastRecordSlot(slot: WalletSlot, storage?: Storage | null): void {
  writeJson(LAST_RECORD_WALLET_KEY, slot, storage);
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

/** The slots remembered under each key, by id (a person's id for the payback map). */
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

/** The wallet this person was last paid back into, or `null` when none is remembered. */
export function lastPaybackSlot(personId: string, storage?: Storage | null): WalletSlot | null {
  const map = readSlotMap(PAYBACK_WALLETS_KEY, storage);
  return Object.hasOwn(map, personId) ? map[personId] : null;
}

export function rememberPaybackSlot(
  personId: string,
  slot: WalletSlot,
  storage?: Storage | null,
): void {
  const map = readSlotMap(PAYBACK_WALLETS_KEY, storage);
  map[personId] = slot;
  writeJson(PAYBACK_WALLETS_KEY, map, storage);
}

/** A remembered slot whose wallet is still enabled (Outside always is), else `null`. Pockets are checked later, once wallets load. */
export function enabledSlot(slot: WalletSlot | null, accounts: readonly Account[]): WalletSlot | null {
  if (slot === null) return null;
  if (slot.accountId === null) return slot;
  return accounts.some((account) => account.id === slot.accountId && account.enabled) ? slot : null;
}
