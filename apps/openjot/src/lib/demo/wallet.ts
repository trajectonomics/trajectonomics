// The Demo's wallet engine: a TypeScript port of src-tauri/src/wallet.rs. It follows the same
// rule (balances are carried forward from each slot's latest check, and only records created
// after that check move them) against the in-memory Demo state.

import type {
  Account,
  PocketItem,
  ReconcileBalanceInput,
  ReconcileGuess,
  RecordItem,
  SlotBalance,
  WalletsPayload,
  WalletItem,
} from "../types";
import { demoStamp, localDate, type DemoAnchor, type DemoPocket, type DemoState } from "./data.ts";
import { outstandingOf, writePaybackRecord } from "./debts.ts";

const ADJUSTMENT_NOTE = "Balance adjustment";

export function isWalletAccount(account: Account): boolean {
  return account.kind === "bank" || account.kind === "wallet" || account.kind === "cash";
}

function instant(stamp: string): number {
  const parsed = Date.parse(stamp);
  return Number.isNaN(parsed) ? 0 : parsed;
}

/** One millisecond after an ISO stamp, so an anchor wins over its record. */
function oneMillisecondAfter(stamp: string): string {
  return new Date(instant(stamp) + 1).toISOString();
}

function latestAnchor(state: DemoState, accountId: string, pocketId: string | null): DemoAnchor | null {
  let latest: DemoAnchor | null = null;
  for (const anchor of state.balanceAnchors) {
    if (anchor.accountId !== accountId || anchor.pocketId !== pocketId) continue;
    if (latest === null || instant(anchor.setAt) > instant(latest.setAt)) latest = anchor;
  }
  return latest;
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
    if (record.source === "pdf_statement") continue;
    if (!countsFrom(anchor, record)) continue;
    const fromSlot = record.accountId === accountId && record.pocketId === pocketId;
    const toSlot = record.toAccountId === accountId && record.toPocketId === pocketId;
    if (record.kind === "spending" && fromSlot) balance -= record.amountSatang;
    if (record.kind === "income" && fromSlot) balance += record.amountSatang;
    if (record.kind === "transfer") {
      if (fromSlot) balance -= record.amountSatang;
      if (toSlot) balance += record.amountSatang;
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
  return {
    balanceSatang: balanceForward(state, anchor, accountId, pocketId, today),
    checkedAt: anchor.setAt,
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
    balanceSatang: slot.balanceSatang,
    checkedAt: slot.checkedAt,
  };
}

/** The same list `get_wallets` answers from the real backend. */
export function walletsPayload(state: DemoState, today: string): WalletsPayload {
  const wallets: WalletItem[] = [];
  const shown = new Set<string>();
  for (const account of state.accounts) {
    if (!isWalletAccount(account) || !account.enabled) continue;
    const hasActivity =
      state.records.some((record) => record.source !== "pdf_statement" && (record.accountId === account.id || record.toAccountId === account.id)) ||
      state.balanceAnchors.some((anchor) => anchor.accountId === account.id) ||
      state.pockets.some((pocket) => pocket.accountId === account.id);
    if (!hasActivity) continue;

    const main = slotBalance(state, account.id, null, today);
    let knownTotal = 0;
    let knownAny = false;
    let isComplete = true;
    if (main.balanceSatang === null) {
      isComplete = false;
    } else {
      knownTotal += main.balanceSatang;
      knownAny = true;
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

    shown.add(account.id);
    wallets.push({
      account,
      balanceSatang: knownAny ? knownTotal : null,
      isComplete,
      main,
      pockets,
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
  return {
    totalAssetsSatang,
    unsetCount: wallets.filter((wallet) => !wallet.isComplete).length,
    wallets,
    availableAccounts: state.accounts.filter(
      (account) => isWalletAccount(account) && !shown.has(account.id),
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
  const account = findWallet(state, accountId);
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
  const account = findWallet(state, accountId);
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
  if (input.actualSatang < 0) throw new Error("negative_balance");
  const account = findWallet(state, input.accountId);
  const pocketId = input.pocketId === "" ? null : input.pocketId;
  if (pocketId !== null) {
    const pocket = findPocket(state, pocketId);
    if (pocket.accountId !== account.id) throw new Error("unknown_pocket");
  }

  const today = localDate(now);
  const anchor = latestAnchor(state, account.id, pocketId);
  const computed = anchor === null ? null : balanceForward(state, anchor, account.id, pocketId, today);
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
      if (diff <= 0) throw new Error("invalid_payback");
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
      if (paid > diff) throw new Error("paybacks_exceed_difference");
      for (const group of groups) {
        const amount = group.payments.reduce((sum, payment) => sum + payment.amountSatang, 0);
        const record = writePaybackRecord(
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
      remainder = diff - paid;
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

      state.records.push({
        id: `rec-demo-${state.nextId++}`,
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
  });
  return walletsPayload(state, today);
}
