// The Demo's wallet engine: a TypeScript port of src-tauri/src/wallet.rs. It follows the same
// rule (balances are carried forward from each slot's latest check, and only records created
// after that check move them) against the in-memory Demo state.

import type {
  Account,
  AddHoldingInput,
  AssetClass,
  HoldingItem,
  PocketItem,
  ReconcileBalanceInput,
  ReconcileGuess,
  RecordItem,
  SlotBalance,
  UpdateHoldingInput,
  WalletsPayload,
  WalletItem,
} from "../types";
import { ASSET_CLASSES } from "../holdings.ts";
import {
  demoStamp,
  localDate,
  type DemoAnchor,
  type DemoHolding,
  type DemoHoldingCheck,
  type DemoPocket,
  type DemoState,
} from "./data.ts";
import { outstandingOf, writePaybackRecord, writeRepaymentRecord } from "./debts.ts";
import { debtDirection } from "../debts.ts";

const ADJUSTMENT_NOTE = "Balance adjustment";

/** The exact-decimal limits the backend enforces (ADR 0014). */
const UNITS_SCALE = 8;
const UNITS_FACTOR = 100_000_000n;
const PRICE_DENOMINATOR = 100_000_000_000_000n;
const MAX_UNITS = 1_000_000_000_000n;
const MAX_AMOUNT_SATANG = 100_000_000_000_000;

/**
 * The date a new holding's starting check carries: before every record date, so every buy
 * into the holding counts from it, whatever date the buy has now or is given later.
 */
export const BEFORE_EVERY_DATE = "0000-01-01";

export function isWalletAccount(account: Account): boolean {
  return (
    account.kind === "bank" ||
    account.kind === "wallet" ||
    account.kind === "cash" ||
    account.kind === "invest"
  );
}

function isCardAccount(state: DemoState, accountId: string | null): boolean {
  return state.accounts.some((account) => account.id === accountId && account.kind === "card");
}

function instant(stamp: string): number {
  const parsed = Date.parse(stamp);
  return Number.isNaN(parsed) ? 0 : parsed;
}

/** One millisecond after an ISO stamp, so an anchor wins over its record. */
function oneMillisecondAfter(stamp: string): string {
  return new Date(instant(stamp) + 1).toISOString();
}

function latestAnchor(
  state: DemoState,
  accountId: string,
  pocketId: string | null,
  checkedOnly = false,
): DemoAnchor | null {
  let latest: DemoAnchor | null = null;
  for (const anchor of state.balanceAnchors) {
    if (anchor.accountId !== accountId || anchor.pocketId !== pocketId) continue;
    if (checkedOnly && anchor.kept) continue;
    if (latest === null || instant(anchor.setAt) > instant(latest.setAt)) latest = anchor;
  }
  return latest;
}

/** The day a check adjustment's window starts from (wallet.rs `adjustment_window_start`). */
function adjustmentWindowStart(
  state: DemoState,
  accountId: string,
  pocketId: string | null,
  localDate: string,
): string {
  let earlier: DemoAnchor | null = null;
  for (const anchor of state.balanceAnchors) {
    if (anchor.accountId !== accountId || anchor.pocketId !== pocketId || anchor.kept) continue;
    if (anchor.localDate >= localDate) continue;
    if (
      earlier === null ||
      anchor.localDate > earlier.localDate ||
      (anchor.localDate === earlier.localDate && instant(anchor.setAt) > instant(earlier.setAt))
    ) {
      earlier = anchor;
    }
  }
  return earlier?.localDate ?? localDate;
}

function hasDebtLinks(state: DemoState, recordId: string): boolean {
  return (
    state.debts.some((debt) => debt.recordId === recordId) ||
    state.debtPayments.some((payment) => payment.recordId === recordId)
  );
}

/** Shrinks the adjustments a session's steps wrote on a transfer's counterpart (ADR 0021), as wallet.rs does. */
function shrinkCounterpartAdjustments(
  state: DemoState,
  ids: readonly string[],
  counterpartId: string,
  counterpartPocketId: string | null,
  kind: "spending" | "income",
  localDate: string,
  transfer: number,
): void {
  const found = ids
    .map((id) => state.records.find((record) => record.id === id))
    .filter(
      (record): record is RecordItem =>
        record !== undefined &&
        state.adjustsSince[record.id] !== undefined &&
        record.kind === kind &&
        record.accountId === counterpartId &&
        (record.pocketId ?? null) === counterpartPocketId &&
        record.localDate === localDate &&
        !hasDebtLinks(state, record.id),
    )
    .sort((a, b) => instant(a.createdAt) - instant(b.createdAt));
  let left = transfer;
  for (const record of found) {
    if (left <= 0) break;
    const shrink = Math.min(record.amountSatang, left);
    left -= shrink;
    if (shrink === record.amountSatang) {
      state.records.splice(state.records.indexOf(record), 1);
      delete state.adjustsSince[record.id];
    } else {
      record.amountSatang -= shrink;
    }
  }
}

function countsFrom(anchor: DemoAnchor, record: RecordItem): boolean {
  if (record.localDate > anchor.localDate) return true;
  if (record.localDate < anchor.localDate) return false;
  return instant(record.createdAt) > instant(anchor.setAt);
}

function balanceForward(
  state: DemoState,
  anchor: DemoAnchor,
  accountId: string,
  pocketId: string | null,
  today: string,
): number {
  let balance = anchor.balanceSatang;
  for (const record of state.records) {
    if (record.localDate > today) continue;
    // A statement line moves a balance only when a card is on one side of it (ADR 0020 section 3).
    if (
      record.source === "pdf_statement" &&
      !isCardAccount(state, record.accountId) &&
      !isCardAccount(state, record.toAccountId)
    ) {
      continue;
    }
    if (!countsFrom(anchor, record)) continue;
    const fromSlot = record.accountId === accountId && record.pocketId === pocketId;
    const toSlot = record.toAccountId === accountId && record.toPocketId === pocketId;
    if (record.kind === "spending" && fromSlot) balance -= record.amountSatang;
    if (record.kind === "income" && fromSlot) balance += record.amountSatang;
    if (record.kind === "transfer") {
      if (fromSlot) balance -= record.amountSatang;
      // A buy's target side is the holding, not a slot of the wallet (ADR 0017).
      if (record.toHoldingId == null && toSlot) balance += record.amountSatang;
    }
  }
  return balance;
}

export function slotBalance(
  state: DemoState,
  accountId: string,
  pocketId: string | null,
  today: string,
): SlotBalance {
  const anchor = latestAnchor(state, accountId, pocketId);
  if (anchor === null) return { balanceSatang: null, checkedAt: null };
  // "Last checked" is the person's check, never a kept anchor (ADR 0020 section 5).
  const checked = latestAnchor(state, accountId, pocketId, true);
  return {
    balanceSatang: balanceForward(state, anchor, accountId, pocketId, today),
    checkedAt: checked?.setAt ?? null,
  };
}

function pocketItem(state: DemoState, pocket: DemoPocket, today: string): PocketItem {
  const slot = slotBalance(state, pocket.accountId, pocket.id, today);
  return {
    id: pocket.id,
    accountId: pocket.accountId,
    name: pocket.name,
    sortOrder: pocket.sortOrder,
    archived: pocket.archived,
    icon: pocket.icon,
    color: pocket.color,
    accountLast4s: state.ownBankAccounts
      .filter((account) => account.accountId === pocket.accountId && account.pocketId === pocket.id)
      .map((account) => account.last4),
    balanceSatang: slot.balanceSatang,
    checkedAt: slot.checkedAt,
  };
}

/**
 * A decimal as canonical text and as a BigInt at 8 places, or null when it breaks the grammar
 * (`^[0-9]+(\.[0-9]+)?$`, the digit and value limits). The TypeScript port of
 * `src-tauri/src/holdings.rs`'s parser.
 */
function parseDecimal(
  text: string,
  maxIntegerDigits: number,
  maxValue: bigint,
): { canonical: string; scaled: bigint } | null {
  if (!/^[0-9]+(\.[0-9]+)?$/.test(text)) return null;
  const [integerPart, fractionPart = ""] = text.split(".") as [string, string?];
  const significant = integerPart.replace(/^0+/, "");
  // The digit limit counts what was typed, leading zeros included (ADR 0014).
  if (integerPart.length > maxIntegerDigits || fractionPart.length > 18) return null;
  const whole = significant === "" ? 0n : BigInt(significant);
  const padded = (fractionPart + "0".repeat(UNITS_SCALE)).slice(0, UNITS_SCALE);
  const scaled = whole * UNITS_FACTOR + BigInt(padded);
  if (scaled > maxValue * UNITS_FACTOR) return null;
  const canonicalFraction = fractionPart.replace(/0+$/, "");
  const canonicalInteger = significant === "" ? "0" : significant;
  return {
    canonical: canonicalFraction === "" ? canonicalInteger : `${canonicalInteger}.${canonicalFraction}`,
    scaled,
  };
}

function parseUnitsText(text: string): string | null {
  const parsed = parseDecimal(text, 13, MAX_UNITS);
  // A non-zero amount below 0.00000001 is refused, as the backend does, not read as sold out.
  if (parsed === null || (parsed.scaled === 0n && parsed.canonical !== "0")) return null;
  return parsed.canonical;
}

/** The units grammar check and canonical text, shared with the Demo's buy command. */
export function cleanUnits(text: string): string | null {
  return parseUnitsText(text);
}

function unitsAtScale(text: string): bigint | null {
  return parseDecimal(text, 13, MAX_UNITS)?.scaled ?? null;
}

/** Units at the exact 18 places ADR 0017 adds them with (the grammar keeps at most 18). */
const UNITS_EXACT_FACTOR = 1_000_000_000_000_000_000n;

function unitsAt18(text: string): bigint | null {
  const match = /^([0-9]+)(?:\.([0-9]+))?$/.exec(text);
  if (match === null) return null;
  const [, integerPart = "", fractionPart = ""] = match;
  if (integerPart.length > 13 || fractionPart.length > 18) return null;
  const whole = BigInt(integerPart);
  const padded = (fractionPart + "0".repeat(18)).slice(0, 18);
  return whole * UNITS_EXACT_FACTOR + BigInt(padded);
}

function unitsText(scaled: bigint): string {
  const whole = scaled / UNITS_EXACT_FACTOR;
  const fraction = scaled % UNITS_EXACT_FACTOR;
  if (fraction === 0n) return whole.toString();
  const digits = fraction.toString().padStart(18, "0").replace(/0+$/, "");
  return `${whole}.${digits}`;
}

/** Rounds `numerator / denominator` half up, or null when it would overflow a safe amount. */
function roundHalfUp(numerator: bigint, denominator: bigint): number | null {
  if (numerator < 0n || denominator <= 0n) return null;
  const rounded = (numerator * 2n + denominator) / (denominator * 2n);
  // The backend calls a value past a holding's largest amount unknown, not wrong.
  return rounded > BigInt(MAX_AMOUNT_SATANG) ? null : Number(rounded);
}

function checksFor(state: DemoState, holdingId: string): DemoHoldingCheck[] {
  return state.holdingChecks
    .filter((check) => check.holdingId === holdingId)
    .sort((a, b) => instant(a.setAt) - instant(b.setAt) || a.id.localeCompare(b.id));
}

/** The latest check by ADR 0017's key `K = (local date, instant)`; a tie goes to the later row. */
function latestCheck(checks: DemoHoldingCheck[]): DemoHoldingCheck | null {
  let latest: DemoHoldingCheck | null = null;
  for (const check of checks) {
    if (
      latest === null ||
      check.localDate > latest.localDate ||
      (check.localDate === latest.localDate && instant(check.setAt) >= instant(latest.setAt))
    ) {
      latest = check;
    }
  }
  return latest;
}

/** One buy, reduced to what the value rule needs (ADR 0017). */
interface DemoBuyRow {
  units: string;
  amountSatang: number;
  localDate: string;
  createdAt: string;
}

function buysFor(state: DemoState, holdingId: string): DemoBuyRow[] {
  const buys: DemoBuyRow[] = [];
  for (const record of state.records) {
    if (record.toHoldingId !== holdingId || record.units == null) continue;
    buys.push({
      units: record.units,
      amountSatang: record.amountSatang,
      localDate: record.localDate,
      createdAt: record.createdAt,
    });
  }
  return buys;
}

/** True when `(dateA, instantA)` is later than `(dateB, instantB)` (ADR 0017's K). */
function keyAfter(
  dateA: string,
  instantA: number,
  dateB: string,
  instantB: number,
): boolean {
  return dateA > dateB || (dateA === dateB && instantA > instantB);
}

interface HoldingValue {
  valueSatang: number | null;
  valueAsOf: string | null;
  priceSource: "check" | "buy" | null;
  units: string;
  costSatang: number | null;
}

/**
 * A holding's value, units and cost, exactly ADR 0017's rule over ADR 0014's: the latest
 * check by K, plus the buys after it on days that have arrived, priced by the newest check
 * or buy (a check wins a tie), with the value rounded at 8 places.
 */
function holdingValue(
  checks: DemoHoldingCheck[],
  buys: readonly DemoBuyRow[],
  today: string,
): HoldingValue {
  const unknown = (units: string, costSatang: number | null): HoldingValue => ({
    valueSatang: null,
    valueAsOf: null,
    priceSource: null,
    units,
    costSatang,
  });
  const latest = latestCheck(checks);
  if (latest === null) return unknown("0", null);
  let totalUnits = unitsAt18(latest.units);
  if (totalUnits === null) return unknown(latest.units, null);

  let counted = 0;
  let countedAmounts = 0;
  for (const buy of buys) {
    if (buy.localDate > today) continue;
    if (
      !keyAfter(
        buy.localDate,
        instant(buy.createdAt),
        latest.localDate,
        instant(latest.setAt),
      )
    ) {
      continue;
    }
    counted += 1;
    countedAmounts += buy.amountSatang;
    const units = unitsAt18(buy.units);
    if (units !== null) totalUnits += units;
  }
  const costSatang =
    latest.costSatang === null ? null : latest.costSatang + countedAmounts;
  const units = unitsText(totalUnits);
  if (totalUnits === 0n) {
    return {
      valueSatang: 0,
      valueAsOf: latest.setAt,
      priceSource: "check",
      units,
      costSatang,
    };
  }

  type Key = [string, number, number, number];
  const later = (a: Key, b: Key): boolean =>
    a[0] > b[0] ||
    (a[0] === b[0] &&
      (a[1] > b[1] ||
        (a[1] === b[1] && (a[2] > b[2] || (a[2] === b[2] && a[3] > b[3])))));
  type Candidate =
    | { kind: "check"; check: DemoHoldingCheck; key: Key }
    | { kind: "buy"; buy: DemoBuyRow; key: Key };
  let best: Candidate | null = null;
  for (let index = 0; index < checks.length; index += 1) {
    const check = checks[index] as DemoHoldingCheck;
    if (check.valueSatang === null) continue;
    if ((unitsAt18(check.units) ?? 0n) === 0n) continue;
    const key: Key = [check.localDate, instant(check.setAt), 2, index];
    if (best === null || later(key, best.key)) best = { kind: "check", check, key };
  }
  for (let index = 0; index < buys.length; index += 1) {
    const buy = buys[index] as DemoBuyRow;
    if (buy.localDate > today) continue;
    if ((unitsAt18(buy.units) ?? 0n) === 0n) continue;
    const key: Key = [buy.localDate, instant(buy.createdAt), 1, index];
    if (best === null || later(key, best.key)) best = { kind: "buy", buy, key };
  }
  if (best === null) return unknown(units, costSatang);

  const units8 = totalUnits / 10_000_000_000n;
  if (best.kind === "check") {
    const { check } = best;
    if (check === latest && counted === 0 && check.valueSatang !== null) {
      return {
        valueSatang: check.valueSatang,
        valueAsOf: check.setAt,
        priceSource: "check",
        units,
        costSatang,
      };
    }
    const candidateUnits = unitsAtScale(check.units);
    if (candidateUnits === null || check.valueSatang === null) {
      return unknown(units, costSatang);
    }
    const value = roundHalfUp(units8 * BigInt(check.valueSatang), candidateUnits);
    if (value === null) return unknown(units, costSatang);
    return {
      valueSatang: value,
      valueAsOf: check.setAt,
      priceSource: "check",
      units,
      costSatang,
    };
  }

  const { buy } = best;
  const candidateUnits = unitsAtScale(buy.units);
  if (candidateUnits === null) return unknown(units, costSatang);
  const value = roundHalfUp(units8 * BigInt(buy.amountSatang), candidateUnits);
  if (value === null) return unknown(units, costSatang);
  return {
    valueSatang: value,
    valueAsOf: buy.createdAt,
    priceSource: "buy",
    units,
    costSatang,
  };
}

function holdingItem(state: DemoState, holding: DemoHolding, today: string): HoldingItem {
  const checks = checksFor(state, holding.id);
  const value = holdingValue(checks, buysFor(state, holding.id), today);
  const latest = latestCheck(checks);
  const costSatang = value.costSatang;
  return {
    id: holding.id,
    accountId: holding.accountId,
    assetClass: holding.assetClass,
    market: holding.market,
    name: holding.name,
    symbol: holding.symbol,
    units: value.units,
    valueSatang: value.valueSatang,
    valueAsOf: value.valueAsOf,
    priceSource: value.priceSource,
    costSatang,
    gainSatang:
      value.valueSatang === null || costSatang === null ? null : value.valueSatang - costSatang,
    checkedAt: latest?.setAt ?? holding.createdAt,
  };
}

/** True when a record moves money on the wallet's main slot, as the backend decides. */
function mainSlotUsed(state: DemoState, accountId: string): boolean {
  return state.records.some((record) => {
    if (record.source === "pdf_statement") return false;
    if (record.kind === "spending" || record.kind === "income") {
      return record.accountId === accountId && record.pocketId === null;
    }
    if (record.kind === "transfer") {
      return (
        (record.accountId === accountId && record.pocketId === null) ||
        (record.toHoldingId == null &&
          record.toAccountId === accountId &&
          record.toPocketId === null)
      );
    }
    return false;
  });
}

/** The same list `get_wallets` answers from the real backend. */
export function walletsPayload(state: DemoState, today: string): WalletsPayload {
  const wallets: WalletItem[] = [];
  const shown = new Set<string>();
  for (const account of state.accounts) {
    // A card is listed once it is enabled, by its first check (ADR 0020 section 1).
    if (!(isWalletAccount(account) || account.kind === "card") || !account.enabled) continue;
    // The backend's order: known value, largest first, unknown last, then name.
    const holdings = state.holdings
      .filter((holding) => holding.accountId === account.id)
      .map((holding) => holdingItem(state, holding, today))
      .sort(
        (a, b) =>
          (b.valueSatang ?? -1) - (a.valueSatang ?? -1) || a.name.localeCompare(b.name),
      );
    const hasActivity =
      state.records.some(
        (record) =>
          record.source !== "pdf_statement" &&
          (record.accountId === account.id || record.toAccountId === account.id),
      ) ||
      state.balanceAnchors.some((anchor) => anchor.accountId === account.id) ||
      state.pockets.some((pocket) => pocket.accountId === account.id) ||
      holdings.length > 0;
    if (!hasActivity) continue;

    const main = slotBalance(state, account.id, null, today);
    // An investment app's main slot is its cash, which counts only once it is in use.
    const mainInUse =
      account.kind !== "invest" || main.checkedAt !== null || mainSlotUsed(state, account.id);
    let knownTotal = 0;
    let knownAny = false;
    let isComplete = true;
    if (mainInUse) {
      if (main.balanceSatang === null) {
        isComplete = false;
      } else {
        knownTotal += main.balanceSatang;
        knownAny = true;
      }
    }

    const pockets = state.pockets
      .filter((pocket) => pocket.accountId === account.id && !pocket.archived)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name))
      .map((pocket) => {
        const item = pocketItem(state, pocket, today);
        if (item.balanceSatang === null) {
          isComplete = false;
        } else {
          knownTotal += item.balanceSatang;
          knownAny = true;
        }
        return item;
      });

    for (const holding of holdings) {
      if (holding.valueSatang === null) {
        isComplete = false;
      } else {
        knownTotal += holding.valueSatang;
        knownAny = true;
      }
    }

    shown.add(account.id);
    wallets.push({
      account,
      balanceSatang: knownAny ? knownTotal : null,
      isComplete,
      main,
      mainInUse,
      accountLast4s: state.ownBankAccounts
        .filter((own) => own.accountId === account.id && own.pocketId === null)
        .map((own) => own.last4),
      pockets,
      holdings,
    });
  }

  wallets.sort((a, b) => {
    const left = a.balanceSatang ?? Number.NEGATIVE_INFINITY;
    const right = b.balanceSatang ?? Number.NEGATIVE_INFINITY;
    return right - left || a.account.nameEn.localeCompare(b.account.nameEn);
  });

  const totalAssetsSatang = wallets.reduce(
    (sum, wallet) => (wallet.balanceSatang === null ? sum : sum + wallet.balanceSatang),
    0,
  );
  const investedSatang = wallets.reduce(
    (sum, wallet) =>
      sum +
      wallet.holdings.reduce(
        (holdingSum, holding) =>
          holding.valueSatang === null ? holdingSum : holdingSum + holding.valueSatang,
        0,
      ),
    0,
  );
  // What the listed cards owe: their known balances with the sign flipped (ADR 0020 section 4).
  const owedSatang =
    0 -
    wallets.reduce(
      (sum, wallet) =>
        wallet.account.kind === "card" && wallet.balanceSatang !== null
          ? sum + wallet.balanceSatang
          : sum,
      0,
    );
  return {
    totalAssetsSatang,
    investedSatang,
    owedSatang,
    unsetCount: wallets.filter((wallet) => !wallet.isComplete).length,
    wallets,
    availableAccounts: state.accounts.filter(
      (account) => (isWalletAccount(account) || account.kind === "card") && !shown.has(account.id),
    ),
  };
}

function cleanPocketName(name: string): string {
  const trimmed = name.trim();
  if (trimmed.length === 0 || [...trimmed].length > 40) throw new Error("pocket_name_invalid");
  return trimmed;
}

/** The same icon rule as wallet.rs: 1-32 chars of `[a-z0-9-]`, or null. */
function cleanPocketIcon(icon: string | null): string | null {
  if (icon === null) return null;
  const trimmed = icon.trim();
  if (trimmed.length === 0 || [...trimmed].length > 32 || !/^[a-z0-9-]+$/.test(trimmed)) {
    throw new Error("invalid_icon");
  }
  return trimmed;
}

/** The same colour rule as wallet.rs: `#RRGGBB`, or null. */
function cleanPocketColor(color: string | null): string | null {
  if (color === null) return null;
  const trimmed = color.trim();
  if (!/^#[0-9a-fA-F]{6}$/.test(trimmed)) throw new Error("invalid_color");
  return trimmed;
}

function ensureNameFree(state: DemoState, accountId: string, name: string, excludeId?: string): void {
  const taken = state.pockets.some(
    (pocket) =>
      pocket.accountId === accountId &&
      !pocket.archived &&
      pocket.id !== excludeId &&
      pocket.name.toLowerCase() === name.toLowerCase(),
  );
  if (taken) throw new Error("pocket_name_taken");
}

function findPocket(state: DemoState, id: string): DemoPocket {
  const pocket = state.pockets.find((candidate) => candidate.id === id);
  if (pocket === undefined) throw new Error("unknown_pocket");
  return pocket;
}

function findWallet(state: DemoState, accountId: string): Account {
  const account = state.accounts.find((candidate) => candidate.id === accountId);
  if (account === undefined || !isWalletAccount(account)) throw new Error("unknown_account");
  return account;
}

function findWalletOrCard(state: DemoState, accountId: string): Account {
  const account = state.accounts.find((candidate) => candidate.id === accountId);
  if (account === undefined || (!isWalletAccount(account) && account.kind !== "card")) {
    throw new Error("unknown_account");
  }
  return account;
}

export function createPocket(
  state: DemoState,
  accountId: string,
  name: string,
  icon: string | null,
  color: string | null,
  now: Date,
): PocketItem {
  const account = findWallet(state, accountId);
  const clean = cleanPocketName(name);
  const cleanIcon = cleanPocketIcon(icon);
  const cleanColor = cleanPocketColor(color);
  ensureNameFree(state, account.id, clean);
  const stamp = demoStamp(now);
  const pocket: DemoPocket = {
    id: `pocket-demo-${state.nextId++}`,
    accountId: account.id,
    name: clean,
    sortOrder: Math.max(0, ...state.pockets.filter((p) => p.accountId === account.id).map((p) => p.sortOrder)) + 1,
    archived: false,
    createdAt: stamp,
    icon: cleanIcon,
    color: cleanColor,
  };
  state.pockets.push(pocket);
  state.balanceAnchors.push({
    id: `anchor-demo-${state.nextId++}`,
    accountId: account.id,
    pocketId: pocket.id,
    balanceSatang: 0,
    localDate: localDate(now),
    setAt: stamp,
    kept: false,
  });
  account.enabled = true;
  return pocketItem(state, pocket, localDate(now));
}

export function renamePocket(state: DemoState, id: string, name: string, today: string): PocketItem {
  const pocket = findPocket(state, id);
  const clean = cleanPocketName(name);
  ensureNameFree(state, pocket.accountId, clean, id);
  pocket.name = clean;
  return pocketItem(state, pocket, today);
}

/** Edits a pocket's name, icon and colour together, like the Rust `update_pocket`. */
export function updatePocket(
  state: DemoState,
  id: string,
  name: string,
  icon: string | null,
  color: string | null,
  today: string,
): PocketItem {
  const pocket = findPocket(state, id);
  const clean = cleanPocketName(name);
  const cleanIcon = cleanPocketIcon(icon);
  const cleanColor = cleanPocketColor(color);
  ensureNameFree(state, pocket.accountId, clean, id);
  pocket.name = clean;
  pocket.icon = cleanIcon;
  pocket.color = cleanColor;
  return pocketItem(state, pocket, today);
}

export function archivePocket(state: DemoState, id: string, today: string): void {
  const pocket = findPocket(state, id);
  if (pocket.archived) return;
  const slot = slotBalance(state, pocket.accountId, pocket.id, today);
  if (slot.balanceSatang !== null && slot.balanceSatang !== 0) throw new Error("pocket_not_empty");
  // Same rule as wallet.rs: money still scheduled into or out of the pocket keeps it.
  const touches = (r: { pocketId: string | null; toPocketId: string | null }) =>
    r.pocketId === pocket.id || r.toPocketId === pocket.id;
  if (state.recurringRules.some(touches) || state.records.some((r) => r.localDate > today && touches(r))) {
    throw new Error("pocket_has_scheduled");
  }
  pocket.archived = true;
}

/** Hides a wallet; its records and checks stay, so adding it back brings the balance with it. */
export function removeWallet(state: DemoState, accountId: string, today: string): void {
  const account = findWalletOrCard(state, accountId);
  // A card that owes money, or is in credit, stays listed (wallet.rs remove_wallet); at 0 or unchecked it goes.
  if (account.kind === "card" && (slotBalance(state, account.id, null, today).balanceSatang ?? 0) !== 0) {
    throw new Error("card_has_balance");
  }
  const touches = (r: { accountId: string | null; toAccountId: string | null }) =>
    r.accountId === account.id || r.toAccountId === account.id;
  if (state.recurringRules.some(touches) || state.records.some((r) => r.localDate > today && touches(r))) {
    throw new Error("wallet_has_scheduled");
  }
  account.enabled = false;
}

/** Hides a pocket, first emptying a non-empty one into its wallet's main slot. */
export function removePocket(state: DemoState, id: string, moveToMain: boolean, now: Date): void {
  const pocket = findPocket(state, id);
  if (pocket.archived) return;
  const today = localDate(now);
  const slot = slotBalance(state, pocket.accountId, pocket.id, today);
  const balance = slot.balanceSatang ?? 0;
  if (balance !== 0 && !moveToMain) throw new Error("pocket_not_empty");
  // An unchecked main slot is left out of the wallet total, so money moved there would vanish.
  if (balance !== 0 && slotBalance(state, pocket.accountId, null, today).balanceSatang === null) {
    throw new Error("main_unchecked");
  }
  const touches = (r: { pocketId: string | null; toPocketId: string | null }) =>
    r.pocketId === pocket.id || r.toPocketId === pocket.id;
  if (state.recurringRules.some(touches) || state.records.some((r) => r.localDate > today && touches(r))) {
    throw new Error("pocket_has_scheduled");
  }

  if (balance !== 0) {
    const hhmm = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
    state.records.push({
      id: `rec-demo-${state.nextId++}`,
      kind: "transfer",
      amountSatang: Math.abs(balance),
      currency: "THB",
      localDate: today,
      localTime: hhmm,
      accountId: pocket.accountId,
      categoryId: null,
      payeeRaw: null,
      note:
        state.settings.language === "th"
          ? `ย้ายเงินออกตอนลบ ${pocket.name}`
          : `Moved out when ${pocket.name} was removed`,
      source: "manual",
      parseStatus: "ok",
      isReviewed: true,
      recurringRuleId: null,
      tagIds: [],
      slipRef: null,
      slipQrRaw: null,
      slipOcrText: null,
      slipImagePath: null,
      createdAt: demoStamp(now),
      pocketId: balance > 0 ? pocket.id : null,
      toAccountId: pocket.accountId,
      toPocketId: balance > 0 ? null : pocket.id,
      countsAsIncome: true,
    });
    state.records.sort((a, b) =>
      a.localDate === b.localDate
        ? (b.localTime ?? "").localeCompare(a.localTime ?? "")
        : b.localDate.localeCompare(a.localDate),
    );
  }
  pocket.archived = true;
}

function sinceDate(today: string): string {
  const date = new Date(`${today}T00:00:00`);
  date.setDate(date.getDate() - 90);
  return localDate(date);
}

function idOrder(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function mostUsedCategory(
  state: DemoState,
  kind: "spending" | "income",
  since: string,
  accountId: string | null,
): string | null {
  const counts = new Map<string, number>();
  for (const record of state.records) {
    if (record.kind !== kind || record.categoryId === null || record.localDate < since) continue;
    if (accountId !== null && record.accountId !== accountId) continue;
    const category = state.categories.find((candidate) => candidate.id === record.categoryId);
    if (category === undefined || category.archived) continue;
    counts.set(record.categoryId, (counts.get(record.categoryId) ?? 0) + 1);
  }
  const best = [...counts.entries()].sort((left, right) => right[1] - left[1] || idOrder(left[0], right[0]))[0];
  return best?.[0] ?? null;
}

/** The same selections wallet.rs learns for ReconcileSheet, from the last 90 days. */
export function reconcileGuess(
  state: DemoState,
  accountId: string,
  pocketId: string | null,
  today: string,
): ReconcileGuess {
  const account = findWalletOrCard(state, accountId);
  if (pocketId !== null) {
    const pocket = findPocket(state, pocketId);
    if (pocket.accountId !== account.id) throw new Error("unknown_pocket");
  }
  const since = sinceDate(today);

  let counterpartAccountId: string | null = null;
  if (pocketId !== null) {
    counterpartAccountId = account.id;
  } else {
    const transfers = new Map<string, number>();
    for (const record of state.records) {
      if (record.kind !== "transfer" || record.localDate < since) continue;
      let other: string | null = null;
      if (record.accountId === account.id && record.toAccountId !== null) other = record.toAccountId;
      else if (record.toAccountId === account.id && record.accountId !== null) other = record.accountId;
      if (other === null) continue;
      transfers.set(other, (transfers.get(other) ?? 0) + 1);
    }
    const bestTransfer = [...transfers.entries()].sort(
      (left, right) => right[1] - left[1] || idOrder(left[0], right[0]),
    )[0];
    if (bestTransfer !== undefined) {
      counterpartAccountId = bestTransfer[0];
    } else {
      const busiest = state.accounts
        .filter((candidate) => isWalletAccount(candidate) && candidate.enabled && candidate.id !== account.id)
        .map((candidate) => {
          const uses = state.records.filter(
            (record) =>
              record.localDate >= since &&
              (record.accountId === candidate.id || record.toAccountId === candidate.id),
          ).length;
          return [candidate.id, uses] as const;
        })
        .filter(([, uses]) => uses > 0)
        .sort((left, right) => right[1] - left[1] || idOrder(left[0], right[0]));
      counterpartAccountId = busiest[0]?.[0] ?? null;
    }
  }

  return {
    spendingCategoryId: mostUsedCategory(state, "spending", since, account.id),
    incomeCategoryId: mostUsedCategory(state, "income", since, account.id),
    counterpartAccountId,
    counterpartPocketId: null,
  };
}

export function reconcileBalance(
  state: DemoState,
  input: ReconcileBalanceInput,
  now: Date,
): WalletsPayload {
  // A card is checked like a wallet (ADR 0020 section 5); pockets and holdings still refuse one.
  const found = state.accounts.find((candidate) => candidate.id === input.accountId);
  const account = found?.kind === "card" ? found : findWallet(state, input.accountId);
  // A card's balance may be a credit (ADR 0020 section 5); no other wallet's may be negative.
  if (input.actualSatang < 0 && account.kind !== "card") throw new Error("negative_balance");
  if (account.kind === "card" && (input.paybacks ?? []).length > 0) throw new Error("invalid_payback");
  const pocketId = input.pocketId === "" ? null : input.pocketId;
  if (pocketId !== null) {
    const pocket = findPocket(state, pocketId);
    if (pocket.accountId !== account.id) throw new Error("unknown_pocket");
  }

  const today = localDate(now);
  const anchor = latestAnchor(state, account.id, pocketId);
  const computed = anchor === null ? null : balanceForward(state, anchor, account.id, pocketId, today);
  const expected = input.expectedSatang ?? null;
  if (expected !== null && computed !== expected) throw new Error("balance_changed");
  const adjustmentId = input.adjustmentId ?? "";
  if (adjustmentId !== "" && state.records.some((record) => record.id === adjustmentId)) {
    throw new Error("adjustment_id_taken");
  }
  let recordStamp: string | null = null;
  const hhmm = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;

  if (computed === null) {
    if ((input.paybacks ?? []).length > 0) throw new Error("invalid_payback");
    // The first balance check only sets the starting point.
    account.enabled = true;
  } else {
    const diff = input.actualSatang - computed;
    let remainder = diff;
    if ((input.paybacks ?? []).length > 0) {
      // A positive difference settles what is owed to the person; a negative one settles
      // what the person owes (ADR 0015).
      if (diff === 0) throw new Error("invalid_payback");
      const direction = diff > 0 ? "owedToYou" : "youOwe";
      let paid = 0;
      const groups: { personId: string; payments: { debtId: string; amountSatang: number }[] }[] = [];
      const listed = input.paybacks ?? [];
      for (const payback of listed) {
        // The same debt twice could be paid past what it owes (as in wallet.rs).
        if (listed.filter((other) => other.debtId === payback.debtId).length > 1) {
          throw new Error("invalid_payback");
        }
        const debt = state.debts.find((candidate) => candidate.id === payback.debtId);
        if (debt === undefined) throw new Error("unknown_debt");
        if (debtDirection(debt.kind) !== direction) throw new Error("invalid_payback");
        if (payback.amountSatang <= 0 || payback.amountSatang > outstandingOf(state, debt)) {
          throw new Error("invalid_payback");
        }
        paid += payback.amountSatang;
        const group = groups.find((candidate) => candidate.personId === debt.personId);
        if (group === undefined) {
          groups.push({
            personId: debt.personId,
            payments: [{ debtId: debt.id, amountSatang: payback.amountSatang }],
          });
        } else {
          group.payments.push({ debtId: debt.id, amountSatang: payback.amountSatang });
        }
      }
      if (paid > Math.abs(diff)) throw new Error("paybacks_exceed_difference");
      for (const group of groups) {
        const amount = group.payments.reduce((sum, payment) => sum + payment.amountSatang, 0);
        const record =
          diff < 0
            ? writeRepaymentRecord(
                state,
                group.personId,
                amount,
                group.payments,
                account.id,
                pocketId,
                input.localDate,
                now,
              )
            : writePaybackRecord(
                state,
                group.personId,
                amount,
                group.payments,
                account.id,
                pocketId,
                input.localDate,
                now,
              );
        recordStamp = record.createdAt;
      }
      // `paid` is a magnitude: it moves a positive remainder down, a negative one further.
      remainder = diff < 0 ? diff + paid : diff - paid;
    }
    if (remainder !== 0) {
      const resolution = input.resolution;
      if (resolution === null) throw new Error("resolution_required");
      const kind = resolution.kind;
      const allowed = remainder < 0 ? kind === "spending" || kind === "transfer" : kind === "income" || kind === "transfer";
      if (!allowed) throw new Error("resolution_kind_invalid");

      const counterpartAccountId = resolution.counterpartAccountId === "" ? null : resolution.counterpartAccountId;
      const counterpartPocketId = resolution.counterpartPocketId === "" ? null : resolution.counterpartPocketId;
      if (counterpartAccountId !== null) {
        if (!state.accounts.some((candidate) => candidate.id === counterpartAccountId)) {
          throw new Error("unknown_account");
        }
      } else if (counterpartPocketId !== null) {
        throw new Error("unknown_pocket");
      }
      if (counterpartPocketId !== null) {
        const pocket = findPocket(state, counterpartPocketId);
        if (pocket.accountId !== counterpartAccountId) throw new Error("unknown_pocket");
      }

      recordStamp = demoStamp(now);
      const isTransfer = kind === "transfer";
      const fromAccount = isTransfer && remainder > 0 ? counterpartAccountId : account.id;
      const fromPocket = isTransfer && remainder > 0 ? counterpartPocketId : pocketId;
      const toAccount = isTransfer ? (remainder < 0 ? counterpartAccountId : account.id) : null;
      const toPocket = isTransfer ? (remainder < 0 ? counterpartPocketId : pocketId) : null;
      const note = resolution.note === null || resolution.note.trim() === "" ? ADJUSTMENT_NOTE : resolution.note;

      if (isTransfer && fromAccount === toAccount && fromPocket === toPocket) {
        throw new Error("transfer_same_slot");
      }

      // A counterpart the session already confirmed keeps its balance from before this transfer
      // (ADR 0021), read before the transfer record is written.
      const counterpartAnchor =
        isTransfer && input.counterpartAlreadyChecked === true && counterpartAccountId !== null
          ? latestAnchor(state, counterpartAccountId, counterpartPocketId)
          : null;
      const counterpartHeld =
        counterpartAnchor === null || counterpartAccountId === null
          ? null
          : balanceForward(state, counterpartAnchor, counterpartAccountId, counterpartPocketId, today);

      const windowStart = adjustmentWindowStart(state, account.id, pocketId, input.localDate);
      const recordId = adjustmentId !== "" ? adjustmentId : `rec-demo-${state.nextId++}`;
      state.adjustsSince[recordId] = windowStart;
      state.records.push({
        id: recordId,
        kind,
        amountSatang: Math.abs(remainder),
        currency: "THB",
        localDate: input.localDate,
        localTime: hhmm,
        accountId: fromAccount,
        categoryId: resolution.categoryId,
        payeeRaw: null,
        note,
        source: "manual",
        parseStatus: "ok",
        isReviewed: true,
        recurringRuleId: null,
        tagIds: [],
        slipRef: null,
        slipQrRaw: null,
        slipOcrText: null,
        slipImagePath: null,
        createdAt: recordStamp,
        pocketId: fromPocket,
        toAccountId: toAccount,
        toPocketId: toPocket,
        countsAsIncome: kind === "income" ? resolution.countsAsIncome : true,
      });
      state.records.sort((a, b) =>
        a.localDate === b.localDate
          ? (b.localTime ?? "").localeCompare(a.localTime ?? "")
          : b.localDate.localeCompare(a.localDate),
      );
      if (counterpartAnchor !== null && counterpartAccountId !== null && counterpartHeld !== null) {
        let holdSetAt = oneMillisecondAfter(demoStamp(now));
        if (instant(holdSetAt) <= instant(counterpartAnchor.setAt)) {
          holdSetAt = oneMillisecondAfter(counterpartAnchor.setAt);
        }
        state.balanceAnchors.push({
          id: `anchor-demo-${state.nextId++}`,
          accountId: counterpartAccountId,
          pocketId: counterpartPocketId,
          balanceSatang: counterpartHeld,
          localDate: input.localDate,
          setAt: holdSetAt,
          kept: true,
        });
        shrinkCounterpartAdjustments(
          state,
          input.counterpartAdjustmentIds ?? [],
          counterpartAccountId,
          counterpartPocketId,
          remainder > 0 ? "spending" : "income",
          input.localDate,
          Math.abs(remainder),
        );
      }
    }
  }

  let setAt = demoStamp(now);
  if (recordStamp !== null && instant(setAt) <= instant(recordStamp)) {
    setAt = oneMillisecondAfter(recordStamp);
  }
  if (anchor !== null && instant(setAt) <= instant(anchor.setAt)) {
    setAt = oneMillisecondAfter(anchor.setAt);
  }
  state.balanceAnchors.push({
    id: `anchor-demo-${state.nextId++}`,
    accountId: account.id,
    pocketId,
    balanceSatang: input.actualSatang,
    localDate: input.localDate,
    setAt,
    kept: false,
  });
  return walletsPayload(state, today);
}

// Holdings (ADR 0014): the Demo mirrors the backend's validation and its write rules.

function cleanHoldingName(name: string): { name: string; symbol: string } {
  const trimmed = name.trim();
  const length = [...trimmed].length;
  if (length === 0 || length > 40) throw new Error("holding_name_invalid");
  return {
    name: trimmed,
    symbol: trimmed.split(/\s+/).join(" ").toUpperCase(),
  };
}

/** `th` or `us` for a stock and nothing otherwise (`market_invalid`). Empty is absent. */
function cleanHoldingMarket(assetClass: AssetClass, market: string | null): string | null {
  const trimmed = market === null ? "" : market.trim();
  const value = trimmed === "" ? null : trimmed;
  if (assetClass === "stock") {
    if (value !== "th" && value !== "us") throw new Error("market_invalid");
    return value;
  }
  if (value !== null) throw new Error("market_invalid");
  return null;
}

function cleanHoldingAmount(amount: number | null): number | null {
  if (amount === null) return null;
  if (!Number.isInteger(amount) || amount < 0 || amount > MAX_AMOUNT_SATANG) {
    throw new Error("amount_invalid");
  }
  return amount;
}

function holdingKey(assetClass: AssetClass, market: string | null, symbol: string): string {
  return assetClass === "stock" ? `stock:${market ?? ""}:${symbol}` : `${assetClass}:${symbol}`;
}

function ensureHoldingKeyFree(
  state: DemoState,
  accountId: string,
  key: string,
  excludeId: string | null,
): void {
  const taken = state.holdings.some(
    (holding) =>
      holding.accountId === accountId &&
      holding.id !== excludeId &&
      holdingKey(holding.assetClass, holding.market, holding.symbol) === key,
  );
  if (taken) throw new Error("holding_taken");
}

function findHolding(state: DemoState, id: string): DemoHolding {
  const holding = state.holdings.find((candidate) => candidate.id === id);
  if (holding === undefined) throw new Error("unknown_holding");
  return holding;
}

/** Writes a holding, its first check and `enabled = true`, like the Rust `add_holding`. */
export function addHolding(state: DemoState, input: AddHoldingInput, now: Date): WalletsPayload {
  const account = state.accounts.find((candidate) => candidate.id === input.accountId);
  if (
    account === undefined ||
    (account.kind !== "bank" && account.kind !== "wallet" && account.kind !== "invest")
  ) {
    throw new Error("unknown_account");
  }
  if (!ASSET_CLASSES.includes(input.assetClass)) throw new Error("asset_class_invalid");
  const market = cleanHoldingMarket(input.assetClass, input.market);
  const { name, symbol } = cleanHoldingName(input.name);
  const units = parseUnitsText(input.units);
  if (units === null) throw new Error("units_invalid");
  const valueSatang = cleanHoldingAmount(input.valueSatang);
  const costSatang = cleanHoldingAmount(input.costSatang);
  ensureHoldingKeyFree(state, account.id, holdingKey(input.assetClass, market, symbol), null);

  const stamp = demoStamp(now);
  const holding: DemoHolding = {
    id: `holding-demo-${state.nextId++}`,
    accountId: account.id,
    assetClass: input.assetClass,
    market,
    name,
    symbol,
    createdAt: stamp,
  };
  state.holdings.push(holding);
  state.holdingChecks.push({
    id: `check-demo-${state.nextId++}`,
    holdingId: holding.id,
    units,
    valueSatang,
    costSatang,
    localDate: localDate(now),
    setAt: stamp,
  });
  account.enabled = true;
  return walletsPayload(state, localDate(now));
}

/** Renames a holding (re-checking its key) and appends a check, like `update_holding`. */
export function updateHolding(
  state: DemoState,
  input: UpdateHoldingInput,
  now: Date,
): WalletsPayload {
  const holding = findHolding(state, input.holdingId);
  const { name, symbol } = cleanHoldingName(input.name);
  const units = parseUnitsText(input.units);
  if (units === null) throw new Error("units_invalid");
  const valueSatang = cleanHoldingAmount(input.valueSatang);
  const costSatang = cleanHoldingAmount(input.costSatang);
  ensureHoldingKeyFree(
    state,
    holding.accountId,
    holdingKey(holding.assetClass, holding.market, symbol),
    holding.id,
  );

  holding.name = name;
  holding.symbol = symbol;
  state.holdingChecks.push({
    id: `check-demo-${state.nextId++}`,
    holdingId: holding.id,
    units,
    valueSatang,
    costSatang,
    localDate: localDate(now),
    setAt: demoStamp(now),
  });
  return walletsPayload(state, localDate(now));
}

/** Deletes a holding and its checks; records are never touched. */
export function removeHolding(state: DemoState, holdingId: string, now: Date): WalletsPayload {
  const removed = findHolding(state, holdingId);
  state.holdings = state.holdings.filter((holding) => holding.id !== holdingId);
  state.holdingChecks = state.holdingChecks.filter((check) => check.holdingId !== holdingId);
  // An investment app left with nothing is hidden again, as the backend does (ADR 0014).
  const account = state.accounts.find((item) => item.id === removed.accountId);
  const id = removed.accountId;
  if (
    account?.kind === "invest" &&
    !state.holdings.some((holding) => holding.accountId === id) &&
    !state.balanceAnchors.some((anchor) => anchor.accountId === id) &&
    !state.pockets.some((pocket) => pocket.accountId === id) &&
    !state.records.some((record) => record.accountId === id || record.toAccountId === id)
  ) {
    account.enabled = false;
  }
  return walletsPayload(state, localDate(now));
}
