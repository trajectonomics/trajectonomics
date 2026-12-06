// The wallet list's order, and the storage that remembers the person's choice. Pure except
// the four storage helpers, so tests/unit/wallet-sort.test.mjs drives every mode in plain
// Node. The list itself comes from the backend already sorted by known balance, then name
// (`get_wallets` in src-tauri/src/wallet.rs); these modes re-sort the payload in the app.

export type WalletSortMode = "balance_desc" | "balance_asc" | "name" | "custom";

/** The four choices the sort control offers, in the order it lists them. */
export const WALLET_SORT_MODES: readonly WalletSortMode[] = [
  "balance_desc",
  "balance_asc",
  "name",
  "custom",
];

// A new identifier, so it uses `openjot` rather than the `moojot` localStorage keys that
// predate the rename (rule 6 in AGENTS.md).
export const WALLET_SORT_KEY = "openjot_wallet_sort";
export const WALLET_ORDER_KEY = "openjot_wallet_order";

/** Highest balance first, the backend's own order and the one the list shipped with. */
export const DEFAULT_WALLET_SORT: WalletSortMode = "balance_desc";

/** What `sortWallets` needs of a wallet; a `WalletItem` fits. */
export interface SortableWallet {
  account: { id: string; nameEn: string; nameTh: string };
  balanceSatang: number | null;
}

export function isWalletSortMode(value: string | null | undefined): value is WalletSortMode {
  return (
    value === "balance_desc" || value === "balance_asc" || value === "name" || value === "custom"
  );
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

export function loadWalletSortMode(storage?: Storage | null): WalletSortMode {
  try {
    const raw = store(storage)?.getItem(WALLET_SORT_KEY) ?? null;
    return isWalletSortMode(raw) ? raw : DEFAULT_WALLET_SORT;
  } catch {
    return DEFAULT_WALLET_SORT;
  }
}

export function saveWalletSortMode(mode: WalletSortMode, storage?: Storage | null): void {
  try {
    store(storage)?.setItem(WALLET_SORT_KEY, mode);
  } catch {
    // A restricted store keeps this session's choice only.
  }
}

/** The saved custom order, deduplicated; an unreadable value reads as no order. */
export function loadWalletOrder(storage?: Storage | null): string[] {
  try {
    const raw = store(storage)?.getItem(WALLET_ORDER_KEY) ?? null;
    if (raw === null) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const ids: string[] = [];
    for (const value of parsed) {
      if (typeof value === "string" && !ids.includes(value)) ids.push(value);
    }
    return ids;
  } catch {
    return [];
  }
}

export function saveWalletOrder(ids: readonly string[], storage?: Storage | null): void {
  try {
    store(storage)?.setItem(WALLET_ORDER_KEY, JSON.stringify(ids));
  } catch {
    // A restricted store keeps this session's order only.
  }
}

/** Rust's tie-break: the English name, byte for byte as `name_en.cmp` sorts it. */
function byNameEn(left: SortableWallet, right: SortableWallet): number {
  if (left.account.nameEn < right.account.nameEn) return -1;
  if (left.account.nameEn > right.account.nameEn) return 1;
  return 0;
}

/** Known balances first in `direction` order, unknown ones last both ways, then by name. */
function byBalance(left: SortableWallet, right: SortableWallet, direction: 1 | -1): number {
  if (left.balanceSatang === null || right.balanceSatang === null) {
    if (left.balanceSatang === right.balanceSatang) return byNameEn(left, right);
    return left.balanceSatang === null ? 1 : -1;
  }
  if (left.balanceSatang !== right.balanceSatang) {
    return (left.balanceSatang - right.balanceSatang) * direction;
  }
  return byNameEn(left, right);
}

/** Alphabetical in the Language on screen, with the English name breaking a tie. */
function byName(
  left: SortableWallet,
  right: SortableWallet,
  lang: "en" | "th"
): number {
  const primary = (lang === "th" ? left.account.nameTh : left.account.nameEn).localeCompare(
    lang === "th" ? right.account.nameTh : right.account.nameEn,
    lang
  );
  return primary !== 0 ? primary : left.account.nameEn.localeCompare(right.account.nameEn, "en");
}

/**
 * The order the person's saved ids give, then every wallet the order does not name in its
 * input order. An id in the order that no wallet has is ignored.
 */
function byCustomOrder<T extends SortableWallet>(
  wallets: readonly T[],
  customOrder: readonly string[]
): T[] {
  const rank = new Map<string, number>();
  for (const id of customOrder) {
    if (!rank.has(id)) rank.set(id, rank.size);
  }
  const ordered: T[] = [];
  const rest: T[] = [];
  for (const wallet of wallets) {
    if (rank.has(wallet.account.id)) ordered.push(wallet);
    else rest.push(wallet);
  }
  ordered.sort((left, right) => rank.get(left.account.id)! - rank.get(right.account.id)!);
  return [...ordered, ...rest];
}

/**
 * The wallet list in the chosen order. Never mutates `wallets`; an unknown mode falls back
 * to the default rather than throwing, so a hand-edited storage value cannot blank the list.
 */
export function sortWallets<T extends SortableWallet>(
  wallets: readonly T[],
  mode: WalletSortMode,
  customOrder: readonly string[],
  lang: "en" | "th" = "en"
): T[] {
  if (mode === "custom") return byCustomOrder(wallets, customOrder);
  const sorted = [...wallets];
  if (mode === "name") {
    sorted.sort((left, right) => byName(left, right, lang));
  } else if (mode === "balance_asc") {
    sorted.sort((left, right) => byBalance(left, right, 1));
  } else {
    sorted.sort((left, right) => byBalance(left, right, -1));
  }
  return sorted;
}

/**
 * One wallet's id moved one step up (-1) or down (1). A move past either end, or an id
 * that is not in the list, leaves the order as it was.
 */
export function moveWalletOrder(
  currentIds: readonly string[],
  accountId: string,
  delta: -1 | 1
): string[] {
  const ids = [...currentIds];
  const from = ids.indexOf(accountId);
  if (from === -1) return ids;
  const to = from + delta;
  if (to < 0 || to >= ids.length) return ids;
  const [moved] = ids.splice(from, 1);
  ids.splice(to, 0, moved!);
  return ids;
}
