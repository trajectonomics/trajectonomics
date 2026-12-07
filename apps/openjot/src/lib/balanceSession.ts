// The balance session (ADR 0021): the walk through every slot and holding, one ordinary check
// each, with its state in localStorage. Pure except the three storage helpers, so
// tests/unit/balance-session.test.mjs drives every rule in plain Node. The engine writes the
// checks; this module only decides what the next step is and what the summary says.

import type { WalletsPayload, HoldingItem } from "./types.ts";
import { sortWallets, type WalletSortMode } from "./walletSort.ts";

export const BALANCE_SESSION_KEY = "openjot_balance_session";
export const FEED_FRESH_DAYS = 7;
export const REOPEN_WITHIN_MS = 30 * 60 * 1000;

export type SessionItem =
  | { key: string; kind: "slot"; accountId: string; pocketId: string | null }
  | { key: string; kind: "holding"; accountId: string; holdingId: string };

export type StepOutcome = "updated" | "checked" | "skipped" | "gone";

export interface BalanceSession {
  version: 1;
  localDate: string; // YYYY-MM-DD when the session started
  startedAt: string; // ISO instant
  touchedAt: string; // ISO instant of the last action
  startTotalSatang: number; // payload.totalAssetsSatang at the start
  keys: string[]; // fixed at the start
  cursor: number; // 0..keys.length; keys.length is the end
  outcomes: Record<string, StepOutcome>;
  adjustmentIds: Record<string, string[]>; // ids of the spending or income adjustments each key's saves wrote
  returnToSummary: boolean; // the current step was opened from the summary
}

export type SessionAction =
  | { type: "saved"; outcome: "updated" | "checked"; adjustmentId: string | null; at: string }
  | { type: "skip"; at: string }
  | { type: "back"; at: string }
  | { type: "goto"; key: string; at: string }
  | { type: "resolve"; presentKeys: readonly string[]; at: string };

export function slotKey(accountId: string, pocketId: string | null): string {
  return `slot:${accountId}:${pocketId ?? "main"}`;
}

export function holdingKey(holdingId: string): string {
  return `holding:${holdingId}`;
}

/** The session's items in walk order: card wallets first, then the rest, each group in the saved sort. */
export function sessionItems(
  payload: WalletsPayload,
  sort: { mode: WalletSortMode; customOrder: readonly string[]; lang: "en" | "th" },
  now: Date,
): SessionItem[] {
  const sorted = sortWallets(payload.wallets, sort.mode, sort.customOrder, sort.lang);
  const ordered = [
    ...sorted.filter((wallet) => wallet.account.kind === "card"),
    ...sorted.filter((wallet) => wallet.account.kind !== "card"),
  ];
  const items: SessionItem[] = [];
  for (const wallet of ordered) {
    const accountId = wallet.account.id;
    if (!(wallet.account.kind === "invest" && !wallet.mainInUse)) {
      items.push({ key: slotKey(accountId, null), kind: "slot", accountId, pocketId: null });
    }
    for (const pocket of wallet.pockets) {
      if (pocket.archived) continue;
      items.push({ key: slotKey(accountId, pocket.id), kind: "slot", accountId, pocketId: pocket.id });
    }
    for (const holding of wallet.holdings) {
      if (holding.units === "0") continue;
      if (isFeedFresh(holding, now)) continue;
      items.push({ key: holdingKey(holding.id), kind: "holding", accountId, holdingId: holding.id });
    }
  }
  return items;
}

/** A price the feed set in the last `FEED_FRESH_DAYS` days: the feed already values it. */
function isFeedFresh(holding: HoldingItem, now: Date): boolean {
  if (holding.priceSource !== "feed" || holding.valueAsOf === null) return false;
  const asOf = Date.parse(holding.valueAsOf);
  if (Number.isNaN(asOf)) return false;
  return now.getTime() - asOf <= FEED_FRESH_DAYS * 24 * 60 * 60 * 1000;
}

function localDateOf(now: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function startSession(
  items: readonly SessionItem[],
  payload: WalletsPayload,
  now: Date,
): BalanceSession {
  const stamp = now.toISOString();
  return {
    version: 1,
    localDate: localDateOf(now),
    startedAt: stamp,
    touchedAt: stamp,
    startTotalSatang: payload.totalAssetsSatang,
    keys: items.map((item) => item.key),
    cursor: 0,
    outcomes: {},
    adjustmentIds: {},
    returnToSummary: false,
  };
}

function isChecked(outcome: StepOutcome | undefined): boolean {
  return outcome === "updated" || outcome === "checked";
}

/** The first key at or after `from` that is not gone, or the end. */
function nextLiveCursor(session: BalanceSession, from: number): number {
  let cursor = from;
  while (cursor < session.keys.length && session.outcomes[session.keys[cursor]!] === "gone") {
    cursor += 1;
  }
  return cursor;
}

/** The step after a save or a skip: back to the summary when the step was opened from it. */
function afterStep(session: BalanceSession, cursor: number): Pick<BalanceSession, "cursor" | "returnToSummary"> {
  if (session.returnToSummary) return { cursor: session.keys.length, returnToSummary: false };
  return { cursor: nextLiveCursor(session, cursor), returnToSummary: false };
}

export function reduceSession(session: BalanceSession, action: SessionAction): BalanceSession {
  const key = currentKey(session);
  switch (action.type) {
    case "saved": {
      if (key === null) return { ...session, touchedAt: action.at };
      const previous = session.outcomes[key];
      const outcome = action.outcome === "checked" && previous === "updated" ? "updated" : action.outcome;
      const outcomes = { ...session.outcomes, [key]: outcome };
      const adjustmentIds =
        action.adjustmentId === null
          ? session.adjustmentIds
          : { ...session.adjustmentIds, [key]: [...(session.adjustmentIds[key] ?? []), action.adjustmentId] };
      return {
        ...session,
        ...afterStep({ ...session, outcomes }, session.cursor + 1),
        outcomes,
        adjustmentIds,
        touchedAt: action.at,
      };
    }
    case "skip": {
      if (key === null) return { ...session, touchedAt: action.at };
      const previous = session.outcomes[key];
      const outcome = isChecked(previous) ? previous! : "skipped";
      const outcomes = { ...session.outcomes, [key]: outcome };
      return {
        ...session,
        ...afterStep({ ...session, outcomes }, session.cursor + 1),
        outcomes,
        touchedAt: action.at,
      };
    }
    case "back": {
      if (session.returnToSummary) {
        return { ...session, cursor: session.keys.length, returnToSummary: false, touchedAt: action.at };
      }
      let cursor = session.cursor - 1;
      while (cursor >= 0 && session.outcomes[session.keys[cursor]!] === "gone") cursor -= 1;
      if (cursor < 0) return { ...session, touchedAt: action.at };
      return { ...session, cursor, touchedAt: action.at };
    }
    case "goto": {
      const index = session.keys.indexOf(action.key);
      if (index === -1) return { ...session, touchedAt: action.at };
      return { ...session, cursor: index, returnToSummary: true, touchedAt: action.at };
    }
    case "resolve": {
      const present = new Set(action.presentKeys);
      const outcomes = { ...session.outcomes };
      for (const item of session.keys) {
        if (!present.has(item)) outcomes[item] = "gone";
      }
      const next: BalanceSession = { ...session, outcomes, touchedAt: action.at };
      if (session.returnToSummary && key !== null && outcomes[key] === "gone") {
        return { ...next, cursor: session.keys.length, returnToSummary: false };
      }
      return { ...next, cursor: nextLiveCursor(next, session.cursor) };
    }
  }
}

export function currentKey(session: BalanceSession): string | null {
  return session.cursor < session.keys.length ? session.keys[session.cursor]! : null;
}

/** The live item for a key, or `null` when the payload no longer holds it (it is then `gone`). */
export function itemForKey(key: string, payload: WalletsPayload): SessionItem | null {
  if (key.startsWith("holding:")) {
    const holdingId = key.slice("holding:".length);
    for (const wallet of payload.wallets) {
      if (wallet.holdings.some((holding) => holding.id === holdingId)) {
        return { key, kind: "holding", accountId: wallet.account.id, holdingId };
      }
    }
    return null;
  }
  const [, accountId = "", pocket = "main"] = key.split(":");
  const wallet = payload.wallets.find((candidate) => candidate.account.id === accountId);
  if (wallet === undefined) return null;
  if (pocket === "main") return { key, kind: "slot", accountId, pocketId: null };
  if (!wallet.pockets.some((candidate) => candidate.id === pocket)) return null;
  return { key, kind: "slot", accountId, pocketId: pocket };
}

/** The live balance a slot or a holding shows, signed for a card; `null` when unknown or gone. */
export function startValue(item: SessionItem, payload: WalletsPayload): number | null {
  const wallet = payload.wallets.find((candidate) => candidate.account.id === item.accountId);
  if (wallet === undefined) return null;
  if (item.kind === "holding") {
    return wallet.holdings.find((holding) => holding.id === item.holdingId)?.valueSatang ?? null;
  }
  if (item.pocketId === null) return wallet.main.balanceSatang;
  return wallet.pockets.find((pocket) => pocket.id === item.pocketId)?.balanceSatang ?? null;
}

/** `checked` when the value sent equals the live one, else `updated` (a first value is `updated`). */
export function stepOutcome(liveSatang: number | null, sentSatang: number): "updated" | "checked" {
  return liveSatang === sentSatang ? "checked" : "updated";
}

export function counterpartChecked(
  session: BalanceSession,
  accountId: string,
  pocketId: string | null,
): boolean {
  return isChecked(session.outcomes[slotKey(accountId, pocketId)]);
}

export function counterpartAdjustments(
  session: BalanceSession,
  accountId: string,
  pocketId: string | null,
): string[] {
  const key = slotKey(accountId, pocketId);
  return session.outcomes[key] === "updated" ? [...(session.adjustmentIds[key] ?? [])] : [];
}

/** Finished, with every step updated or checked: nothing to summarise, so the session closes at once. */
export function endsQuietly(session: BalanceSession): boolean {
  return (
    session.cursor >= session.keys.length &&
    session.keys.every((key) => isChecked(session.outcomes[key]))
  );
}

export function sessionSummary(
  session: BalanceSession,
  payload: WalletsPayload,
): {
  updated: number;
  checked: number;
  skipped: number;
  gone: number;
  totalChangeSatang: number;
  skippedKeys: string[];
} {
  const count = (outcome: StepOutcome) =>
    session.keys.filter((key) => session.outcomes[key] === outcome).length;
  return {
    updated: count("updated"),
    checked: count("checked"),
    skipped: count("skipped"),
    gone: count("gone"),
    totalChangeSatang: payload.totalAssetsSatang - session.startTotalSatang,
    skippedKeys: session.keys.filter((key) => session.outcomes[key] === "skipped"),
  };
}

export function heroAction(
  items: readonly SessionItem[],
  stored: BalanceSession | null,
): { kind: "start"; count: number } | { kind: "continue"; position: number; total: number } | null {
  if (items.length === 0) return null;
  if (stored !== null && stored.cursor < stored.keys.length) {
    return { kind: "continue", position: stored.cursor + 1, total: stored.keys.length };
  }
  return { kind: "start", count: items.length };
}

/**
 * The stored session, read only when it is today's, unfinished and well formed. Another day's,
 * a finished one, a malformed one and another version all read as none.
 */
export function loadSession(now: Date, storage?: Storage | null): BalanceSession | null {
  try {
    const raw = store(storage)?.getItem(BALANCE_SESSION_KEY) ?? null;
    if (raw === null) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isSession(parsed)) return null;
    if (!isOpenToday(parsed, now)) return null;
    return parsed;
  } catch {
    return null;
  }
}

/** Today's and unfinished: the only session a person can continue. */
function isOpenToday(session: BalanceSession, now: Date): boolean {
  return session.localDate === localDateOf(now) && session.cursor < session.keys.length;
}

/**
 * Whether the app should reopen this session on its own: today's, unfinished, and the last
 * action was within `REOPEN_WITHIN_MS` of now, either side. Past that the hero's Continue waits.
 */
export function shouldReopen(session: BalanceSession | null, now: Date): boolean {
  if (session === null || !isOpenToday(session, now)) return false;
  const touched = Date.parse(session.touchedAt);
  if (Number.isNaN(touched)) return false;
  return Math.abs(now.getTime() - touched) <= REOPEN_WITHIN_MS;
}

export function saveSession(session: BalanceSession, storage?: Storage | null): void {
  try {
    store(storage)?.setItem(BALANCE_SESSION_KEY, JSON.stringify(session));
  } catch {
    // A restricted store keeps this session's steps in SQLite only; the hero then starts over.
  }
}

export function clearSession(storage?: Storage | null): void {
  try {
    store(storage)?.removeItem(BALANCE_SESSION_KEY);
  } catch {
    // Nothing stored, nothing to clear.
  }
}

/**
 * The storage to read or write. `undefined` means the browser's own localStorage; an explicit
 * `null` means "nowhere", which the tests use and an SSR render gets anyway.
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

const OUTCOMES: readonly StepOutcome[] = ["updated", "checked", "skipped", "gone"];

function isSession(value: unknown): value is BalanceSession {
  if (typeof value !== "object" || value === null) return false;
  const session = value as Partial<BalanceSession>;
  if (session.version !== 1) return false;
  if (typeof session.localDate !== "string") return false;
  if (typeof session.startedAt !== "string" || typeof session.touchedAt !== "string") return false;
  if (typeof session.startTotalSatang !== "number") return false;
  if (!Array.isArray(session.keys) || !session.keys.every((key) => typeof key === "string")) return false;
  if (typeof session.cursor !== "number" || session.cursor < 0 || session.cursor > session.keys.length) {
    return false;
  }
  if (typeof session.outcomes !== "object" || session.outcomes === null) return false;
  if (!Object.values(session.outcomes).every((outcome) => OUTCOMES.includes(outcome))) return false;
  if (typeof session.adjustmentIds !== "object" || session.adjustmentIds === null) return false;
  if (typeof session.returnToSummary !== "boolean") return false;
  return true;
}
