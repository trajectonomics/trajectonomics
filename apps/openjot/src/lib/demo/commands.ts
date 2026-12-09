// The Demo build's in-memory backend (ADR 0007): one handler for every command the app invokes in
// src/lib/api.ts. It is pure TypeScript with no browser API, so a node test can drive it, and every
// handler that depends on the date takes `now` as an argument. Mutations change the state the next
// read answers from, so adding, editing, deleting, budgets, settings and scans really change the
// screens; a reload throws the state away.

import { clampMonthStartDay, monthPeriod } from "../period.ts";
import { categoryPartSatang, isSplit, splitParts } from "../split.ts";
import type {
  Account,
  AddHoldingInput,
  AppSettings,
  BudgetItem,
  BuyHoldingInput,
  Category,
  CategorySuggestion,
  ComparePayload,
  DebtDirection,
  DebtItem,
  HomePayload,
  PayBackInput,
  PersonInput,
  PersonItem,
  RecordInput,
  RecordItem,
  RecordKind,
  ReconcileBalanceInput,
  SlipRereadItem,
  SlipScanCandidate,
  SlipScanReport,
  SummaryPayload,
  Tag,
  TrendBar,
  UpdateHoldingInput,
  WalletsPayload,
} from "../types";
import { allocatePayback, budgetAmountSatang, debtDirection, NON_BUDGET_IDS } from "../debts.ts";
import { amountNeedle } from "../searchAmount.ts";
import {
  applyDebts,
  applyPayback,
  archivePerson,
  attachDebts,
  attachRecords,
  debtsList,
  findPerson,
  openDebtsForPersonIn,
  outstandingOf,
  peopleList,
  debtItem,
  savePerson,
  suggestDebtPerson,
  writePaybackRecord,
  writeRepaymentRecord,
} from "./debts.ts";
import {
  demoStamp,
  localDate,
  periodLabel,
  type DemoBudget,
  type DemoDebt,
  type DemoIntakeReceipt,
  type DemoRecurringRule,
  type DemoSlip,
  type DemoState,
} from "./data.ts";
import {
  addHolding as addHoldingRow,
  archivePocket as archivePocketRow,
  BEFORE_EVERY_DATE,
  cleanUnits,
  createPocket as createPocketRow,
  reconcileBalance as reconcileBalanceRow,
  reconcileGuess as reconcileGuessRow,
  removeHolding as removeHoldingRow,
  removePocket as removePocketRow,
  removeWallet as removeWalletRow,
  renamePocket as renamePocketRow,
  updateHolding as updateHoldingRow,
  updatePocket as updatePocketRow,
  walletsPayload,
} from "./wallet.ts";

/** Every command src/lib/api.ts invokes. A new app command must be added here and handled. */
export const HANDLED_COMMANDS: readonly string[] = Object.freeze([
  "get_home_data",
  "get_summary_data",
  "get_compare_data",
  "get_budgets",
  "upsert_budget",
  "delete_budget",
  "save_record",
  "set_record_category",
  "delete_record",
  "list_people",
  "suggest_debt_person",
  "save_person",
  "archive_person",
  "list_debts",
  "pay_back",
  "set_debt_forgiven",
  "photo_paths_in_use",
  "delete_recurring_rule",
  "post_due_recurring_records",
  "search_records",
  "get_record",
  "get_last_salary",
  "get_accounts",
  "toggle_account_enabled",
  "get_wallets",
  "create_pocket",
  "rename_pocket",
  "update_pocket",
  "archive_pocket",
  "remove_wallet",
  "remove_pocket",
  "reconcile_guess",
  "reconcile_balance",
  "add_holding",
  "buy_holding",
  "update_holding",
  "remove_holding",
  "refresh_prices",
  "price_feed_instruments",
  "get_categories",
  "create_category",
  "delete_category",
  "get_tags",
  "create_tag",
  "toggle_tag_disabled",
  "get_settings",
  "update_settings",
  "get_album_scan_keywords",
  "list_known_slip_media_ids",
  "remember_scanned_media",
  "list_scanned_months",
  "remember_scanned_months",
  "import_slip_candidates",
  "reparse_all_slips",
  "slip_reread_preview",
  "slip_reread_apply",
  "slip_feedback_prompt",
  "slip_feedback_answer",
  "get_backfill_targets",
  "apply_slip_backfill",
  "list_payee_rules",
  "upsert_payee_rule",
  "delete_payee_rule",
  "auto_categorize_uncategorized",
  "suggest_categories",
  "export_records_csv",
  "export_backup_json",
  "import_statement_pdf",
  "send_feedback",
  "donation_candidates",
  "donation_image",
  "send_donation",
  "intake_receipts",
  "intake_receipts_status",
  "delete_intake_receipt",
  "sync_status",
  "sync_turn_on",
  "sync_add_phone",
  "sync_unlock",
  "sync_now",
  "sync_decide_hold",
  "sync_turn_off",
  "sync_check_password",
  "sync_generate_passphrase",
  "sync_space_create",
  "sync_spaces",
  "sync_invite",
  "sync_join_space",
  "sync_requests",
  "sync_admit",
  "sync_decline",
  "sync_accept",
  "sync_members",
  "sync_remove",
  "sync_leave",
  "sync_set_role",
  "sync_summaries",
  "sync_shared",
]);

/** The Tauri plugin commands the Demo answers besides the app's own (see install.ts). */
export const PLUGIN_COMMANDS: readonly string[] = Object.freeze([
  "plugin:app|version",
  "plugin:biometric|authenticate",
]);

interface AccountScope {
  readonly periodOffset: number;
  readonly accountIds: readonly string[] | null;
}

interface Args {
  readonly [key: string]: unknown;
}

function text(args: Args, key: string): string {
  const value = args[key];
  return typeof value === "string" ? value : "";
}

/** An optional string argument: a missing key, null and "" all mean absent. */
function optionalText(args: Args, key: string): string | null {
  const value = args[key];
  return typeof value === "string" && value !== "" ? value : null;
}

function numberArg(args: Args, key: string, fallback: number): number {
  const value = args[key];
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function accountIdsOf(args: Args): readonly string[] | null {
  const value = args["accountIds"];
  if (!Array.isArray(value) || value.length === 0) return null;
  return value.filter((item): item is string => typeof item === "string");
}

function recordsIn(state: DemoState, scope: AccountScope, now: Date): RecordItem[] {
  const period = monthPeriod(scope.periodOffset, state.settings.monthStartDay, now);
  const start = localDate(period.start);
  const end = localDate(period.end);
  return attachRecords(
    state,
    state.records.filter(
      (record) =>
        record.localDate >= start &&
        record.localDate <= end &&
        (scope.accountIds === null ||
          (record.accountId !== null && scope.accountIds.includes(record.accountId))),
    ),
  );
}

/** The budget view counts a spending record's own part; the tick counts the whole amount. */
function total(records: readonly RecordItem[], kind: RecordKind, includeNonBudget = false): number {
  return records
    .filter(
      (record) =>
        record.kind === kind &&
        (kind !== "income" || record.countsAsIncome || includeNonBudget),
    )
    .reduce((sum, record) => {
      if (kind === "transfer" || includeNonBudget) return sum + record.amountSatang;
      // The budget view leaves out what is owed or borrowed, income included (ADR 0015).
      return sum + budgetAmountSatang(record);
    }, 0);
}

/** Open debts across every period and account, as Home's Debts card shows them. */
function openDebtTotals(state: DemoState): {
  count: number;
  satang: number;
  oweCount: number;
  oweSatang: number;
} {
  const open = state.debts.filter(
    (debt) => debt.forgivenAt === null && outstandingOf(state, debt) > 0,
  );
  const owed = open.filter((debt) => debtDirection(debt.kind) === "owedToYou");
  const owes = open.filter((debt) => debtDirection(debt.kind) === "youOwe");
  return {
    count: owed.length,
    satang: owed.reduce((sum, debt) => sum + outstandingOf(state, debt), 0),
    oweCount: owes.length,
    oweSatang: owes.reduce((sum, debt) => sum + outstandingOf(state, debt), 0),
  };
}

function share(amount: number, totalAmount: number): number {
  return totalAmount === 0 ? 0 : Math.round((amount / totalAmount) * 1000) / 10;
}

/** The period range the app renders, from the same helper the app's month labels use. */
function periodRange(state: DemoState, offset: number, now: Date) {
  const period = monthPeriod(offset, state.settings.monthStartDay, now);
  return {
    startDate: localDate(period.start),
    endDate: localDate(period.end),
    label: periodLabel(period.start, period.end, state.settings.monthStartDay),
  };
}

function shortWeekday(iso: string): string {
  const [year, month, day] = iso.split("-").map(Number);
  const date = new Date(year ?? 1970, (month ?? 1) - 1, day ?? 1, 12);
  return date.toLocaleDateString("en-US", { weekday: "short" });
}

function homePayload(state: DemoState, scope: AccountScope, now: Date): HomePayload {
  const records = recordsIn(state, scope, now);
  const today = localDate(now);
  const period = periodRange(state, scope.periodOffset, now);
  const groups: HomePayload["dayGroups"] = [];
  for (const record of records) {
    let group = groups.at(-1);
    if (group === undefined || group.localDate !== record.localDate) {
      const day = Number(record.localDate.slice(8, 10));
      group = {
        localDate: record.localDate,
        dayOfWeek: record.localDate === today ? "Today" : shortWeekday(record.localDate),
        dayNumber: day,
        spendingSatang: 0,
        incomeSatang: 0,
        transferCount: 0,
        records: [],
      };
      groups.push(group);
    }
    group.records.push(record);
    if (record.kind === "spending") group.spendingSatang += budgetAmountSatang(record);
    if (record.kind === "income" && record.countsAsIncome) group.incomeSatang += budgetAmountSatang(record);
    if (record.kind === "transfer") group.transferCount += 1;
  }

  const futureRecords = state.recurringRules
    .filter(
      (rule) =>
        rule.nextDue > today &&
        rule.nextDue <= period.endDate &&
        (scope.accountIds === null || (rule.accountId !== null && scope.accountIds.includes(rule.accountId))),
    )
    .map((rule) => ({
      ruleId: rule.id,
      kind: rule.kind,
      amountSatang: rule.amountSatang,
      dueDate: rule.nextDue,
      categoryId: rule.categoryId,
      note: rule.note,
      frequency: rule.frequency,
      dayOfMonth: rule.dayOfMonth,
    }));
  const spending = total(records, "spending");
  const income = total(records, "income");
  const debts = openDebtTotals(state);
  return {
    period,
    totalSpendingSatang: spending,
    totalIncomeSatang: income,
    totalTransferSatang: total(records, "transfer"),
    remainingSatang: income - spending,
    dayGroups: groups,
    futureRecords,
    futureTotalSatang: futureRecords
      .filter((record) => record.kind === "spending")
      .reduce((sum, record) => sum + record.amountSatang, 0),
    needsReviewCount: records.filter((record) => record.parseStatus !== "ok").length,
    todayJottedCount: records.filter(
      (record) => localDate(new Date(record.createdAt)) === today && record.source.startsWith("slip"),
    ).length,
    syncStreakDays: 0,
    categorizeStreakDays: 0,
    bestStreakDays: 0,
    openDebtCount: debts.count,
    openDebtSatang: debts.satang,
    oweDebtCount: debts.oweCount,
    oweDebtSatang: debts.oweSatang,
  };
}

const NON_BUDGET_META: Record<string, { nameEn: string; nameTh: string; icon: string; color: string }> = {
  [NON_BUDGET_IDS.lent]: { nameEn: "Lent", nameTh: "ให้ยืม", icon: "hand-coins", color: "#94a3b8" },
  [NON_BUDGET_IDS.reimbursement]: { nameEn: "To reimburse", nameTh: "รอเบิกคืน", icon: "briefcase", color: "#a1a1aa" },
  [NON_BUDGET_IDS.payback]: { nameEn: "Paid back", nameTh: "ได้เงินคืน", icon: "rotate-ccw", color: "#94a3b8" },
  [NON_BUDGET_IDS.borrowed]: { nameEn: "Borrowed", nameTh: "ยืมมา", icon: "hand-coins", color: "#94a3b8" },
  [NON_BUDGET_IDS.repayment]: { nameEn: "Paid back", nameTh: "คืนเงินแล้ว", icon: "rotate-ccw", color: "#a1a1aa" },
  [NON_BUDGET_IDS.manual]: { nameEn: "Not in budget", nameTh: "นอกงบ", icon: "eye-off", color: "#94a3b8" },
};

function summaryPayload(
  state: DemoState,
  scope: AccountScope,
  kind: RecordKind,
  now: Date,
  includeNonBudget = false,
): SummaryPayload {
  const records = recordsIn(state, scope, now);
  const spending = total(records, "spending", includeNonBudget);
  const income = total(records, "income", includeNonBudget);
  const transfer = total(records, "transfer");
  const denom = kind === "income" ? income : kind === "transfer" ? transfer : spending;

  interface Aggregate {
    amountSatang: number;
    count: number;
    nonBudget: boolean;
    nonBudgetSatang: number;
  }
  const byCategory = new Map<string | null, Aggregate>();
  const byTag = new Map<string, Aggregate>();
  const addCategory = (
    id: string | null,
    amount: number,
    nonBudgetSatang = 0,
    nonBudget = false,
  ) => {
    const entry = byCategory.get(id) ?? {
      amountSatang: 0,
      count: 0,
      nonBudget,
      nonBudgetSatang: 0,
    };
    entry.amountSatang += amount;
    entry.nonBudgetSatang += nonBudgetSatang;
    entry.nonBudget = entry.nonBudget || nonBudget;
    entry.count += 1;
    byCategory.set(id, entry);
  };
  const addTag = (tagId: string, amount: number) => {
    const entry = byTag.get(tagId) ?? { amountSatang: 0, count: 0, nonBudget: false, nonBudgetSatang: 0 };
    entry.amountSatang += amount;
    entry.count += 1;
    byTag.set(tagId, entry);
  };

  // A split adds each part under its own category; its record total and tags stay whole (ADR 0022).
  const addSplit = (record: RecordItem) => {
    const budget = budgetAmountSatang(record);
    const outside = record.amountSatang - budget;
    for (const part of splitParts(record)) {
      if (!includeNonBudget && outside !== 0) continue;
      addCategory(part.categoryId, part.satang, includeNonBudget && outside > 0 ? part.satang : 0);
    }
    if (includeNonBudget || budget > 0) {
      for (const tagId of record.tagIds) addTag(tagId, includeNonBudget ? record.amountSatang : budget);
    }
  };

  for (const record of records) {
    if (record.kind !== kind) continue;
    if (isSplit(record) && (kind === "spending" || record.countsAsIncome)) {
      addSplit(record);
      continue;
    }
    if (kind === "income") {
      if (record.countsAsIncome) {
        const budget = budgetAmountSatang(record);
        const outside = record.amountSatang - budget;
        if (includeNonBudget) {
          // The borrowed part stays on the record's own category (ADR 0019).
          addCategory(record.categoryId, record.amountSatang, outside);
          for (const tagId of record.tagIds) addTag(tagId, record.amountSatang);
        } else if (budget > 0) {
          addCategory(record.categoryId, budget);
          for (const tagId of record.tagIds) addTag(tagId, budget);
        }
      } else if (includeNonBudget) {
        // A payback keeps its own category when it has one, else the computed entry.
        addCategory(
          record.categoryId ?? NON_BUDGET_IDS.payback,
          record.amountSatang,
          record.amountSatang,
          record.categoryId === null,
        );
        for (const tagId of record.tagIds) addTag(tagId, record.amountSatang);
      }
      continue;
    }
    if (kind === "spending") {
      const budget = budgetAmountSatang(record);
      if (!includeNonBudget) {
        if (budget <= 0) continue;
        addCategory(record.categoryId, budget);
        for (const tagId of record.tagIds) addTag(tagId, budget);
        continue;
      }
      // Every spending record keeps its real category, and the outside-budget part rides along.
      addCategory(record.categoryId, record.amountSatang, record.amountSatang - budget);
      for (const tagId of record.tagIds) addTag(tagId, record.amountSatang);
      continue;
    }
    addCategory(record.categoryId, record.amountSatang);
    for (const tagId of record.tagIds) addTag(tagId, record.amountSatang);
  }

  return {
    period: periodRange(state, scope.periodOffset, now),
    incomeSatang: income,
    spendingSatang: spending,
    transferSatang: transfer,
    remainingSatang: income - spending,
    byCategory: [...byCategory]
      .map(([categoryId, aggregate]) => {
        const meta = aggregate.nonBudget
          ? NON_BUDGET_META[categoryId ?? ""]
          : undefined;
        const category = state.categories.find((candidate) => candidate.id === categoryId);
        return {
          categoryId,
          nameEn: meta?.nameEn ?? category?.nameEn ?? "Uncategorized",
          nameTh: meta?.nameTh ?? category?.nameTh ?? "ยังไม่จัดหมวด",
          icon: meta?.icon ?? category?.icon ?? "ellipsis",
          color: meta?.color ?? category?.color ?? "#94a3b8",
          amountSatang: aggregate.amountSatang,
          nonBudgetSatang: aggregate.nonBudgetSatang,
          count: aggregate.count,
          percentage: share(aggregate.amountSatang, denom),
          nonBudget: aggregate.nonBudget,
        };
      })
      .sort((a, b) => b.amountSatang - a.amountSatang),
    byTag: [...byTag]
      .map(([tagId, aggregate]) => {
        const tag = state.tags.find((candidate) => candidate.id === tagId);
        return {
          tagId,
          name: tag?.name ?? "tag",
          color: tag?.color ?? "#94a3b8",
          amountSatang: aggregate.amountSatang,
          count: aggregate.count,
          percentage: share(aggregate.amountSatang, denom),
        };
      })
      .sort((a, b) => b.amountSatang - a.amountSatang),
  };
}

function comparePayload(
  state: DemoState,
  scope: AccountScope,
  kind: RecordKind,
  months: number,
  now: Date,
  includeNonBudget = false,
): ComparePayload {
  const count = Math.max(1, Math.min(12, Math.trunc(months)));
  const bars: TrendBar[] = [];
  for (let index = count - 1; index >= 0; index -= 1) {
    const offset = scope.periodOffset - index;
    const records = recordsIn(state, { periodOffset: offset, accountIds: scope.accountIds }, now);
    const range = periodRange(state, offset, now);
    bars.push({
      label: range.label,
      startDate: range.startDate,
      endDate: range.endDate,
      amountSatang: total(records, kind, includeNonBudget),
      isCurrent: index === 0,
    });
  }
  const current = bars.at(-1)?.amountSatang ?? 0;
  const averageSatang = Math.round(bars.reduce((sum, bar) => sum + bar.amountSatang, 0) / bars.length);
  return { bars, averageSatang, currentSatang: current, deltaVsAverageSatang: current - averageSatang };
}

function budgetLabel(state: DemoState, budget: DemoBudget): { label: string; icon: string | null; color: string } {
  if (budget.scopeType === "category") {
    const category = state.categories.find((candidate) => candidate.id === budget.scopeId);
    return {
      label: category?.nameEn ?? "Category",
      icon: category?.icon ?? null,
      color: category?.color ?? "#94a3b8",
    };
  }
  if (budget.scopeType === "tag") {
    const tag = state.tags.find((candidate) => candidate.id === budget.scopeId);
    return { label: tag?.name ?? "Tag", icon: null, color: tag?.color ?? "#94a3b8" };
  }
  return { label: "Total spending", icon: null, color: "#FF4D94" };
}

/** What a spending record counts toward one category's budget: its part of a split (ADR 0022). */
function categoryOwn(record: RecordItem, categoryId: string | null): number {
  if (!isSplit(record)) return record.categoryId === categoryId ? budgetAmountSatang(record) : 0;
  const part = categoryPartSatang(record, categoryId) ?? 0;
  return budgetAmountSatang(record) > 0 ? part : 0;
}

function budgetSpent(state: DemoState, budget: DemoBudget, records: readonly RecordItem[]): number {
  const spending = records.filter((record) => record.kind === "spending");
  const own = (record: RecordItem) => budgetAmountSatang(record);
  if (budget.scopeType === "category") {
    return spending.reduce((sum, record) => sum + categoryOwn(record, budget.scopeId), 0);
  }
  if (budget.scopeType === "tag") {
    return spending.filter((record) => record.tagIds.includes(budget.scopeId ?? "")).reduce((sum, record) => sum + own(record), 0);
  }
  return spending.reduce((sum, record) => sum + own(record), 0);
}

function budgetsPayload(state: DemoState, scope: AccountScope, now: Date): BudgetItem[] {
  const records = recordsIn(state, scope, now);
  const period = monthPeriod(scope.periodOffset, state.settings.monthStartDay, now);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const daysRemaining = Math.max(
    0,
    Math.round((new Date(period.end.getFullYear(), period.end.getMonth(), period.end.getDate()).getTime() - today.getTime()) / 86_400_000),
  );
  const elapsedDays = Math.max(
    1,
    Math.round((today.getTime() - new Date(period.start.getFullYear(), period.start.getMonth(), period.start.getDate()).getTime()) / 86_400_000) + 1,
  );
  return state.budgets.map((budget) => {
    const spent = budgetSpent(state, budget, records);
    const remaining = budget.limitSatang - spent;
    const meta = budgetLabel(state, budget);
    const spentPct = budget.limitSatang === 0 ? 0 : Math.round((spent / budget.limitSatang) * 100);
    return {
      id: budget.id,
      scopeType: budget.scopeType,
      scopeId: budget.scopeId,
      scopeLabel: meta.label,
      scopeIcon: meta.icon,
      scopeColor: meta.color,
      periodType: budget.periodType,
      limitSatang: budget.limitSatang,
      spentSatang: spent,
      remainingSatang: remaining,
      spentPct,
      todayPacePct: spentPct,
      avgDailySpentSatang: Math.round(spent / elapsedDays),
      avgDailyRemainingSatang: daysRemaining === 0 ? Math.max(0, remaining) : Math.round(remaining / daysRemaining),
      daysRemaining,
      alertThresholdPct: budget.alertThresholdPct,
    };
  });
}

/** Add whole months to a "YYYY-MM-DD" date, clamping the day like the app does. */
function addMonths(iso: string, months: number): string {
  const [year, month, day] = iso.split("-").map(Number);
  const date = new Date(year ?? 1970, (month ?? 1) - 1 + months, day ?? 1, 12);
  return localDate(date);
}

/** A record repeats on a schedule unless its frequency is absent, empty or `"none"`. */
function hasRepeat(frequency: string | null | undefined): boolean {
  return frequency != null && frequency !== "" && frequency !== "none";
}

/** Validates a record's buy fields and returns the target side the backend owns (ADR 0017). */
function buyFields(
  state: DemoState,
  input: RecordInput,
): {
  toHoldingId: string | null;
  units: string | null;
  toAccountId: string | null;
  toPocketId: string | null;
} {
  const toHoldingId =
    input.toHoldingId != null && input.toHoldingId !== "" ? input.toHoldingId : null;
  if (toHoldingId === null) {
    return {
      toHoldingId: null,
      units: null,
      toAccountId: input.kind === "transfer" ? (input.toAccountId ?? null) : null,
      toPocketId: input.kind === "transfer" ? (input.toPocketId ?? null) : null,
    };
  }
  if (input.kind !== "transfer") throw new Error("buy_kind_invalid");
  const holding = state.holdings.find((candidate) => candidate.id === toHoldingId);
  if (holding === undefined) throw new Error("unknown_holding");
  if (hasRepeat(input.recurringFrequency)) throw new Error("buy_not_recurring");
  const units = cleanUnits(input.units ?? "");
  if (units === null || units === "0") throw new Error("units_invalid");
  return { toHoldingId, units, toAccountId: holding.accountId, toPocketId: null };
}

function recordFromInput(state: DemoState, input: RecordInput, now: Date): RecordItem {
  const record: RecordItem = {
    id: input.id ?? `rec-demo-${state.nextId++}`,
    kind: input.kind,
    amountSatang: Math.round(input.amountSatang),
    currency: "THB",
    localDate: input.localDate,
    localTime: input.localTime ?? null,
    accountId: input.accountId ?? null,
    categoryId: input.categoryId ?? null,
    payeeRaw: input.payeeRaw ?? null,
    note: input.note ?? null,
    source: "manual",
    parseStatus: "ok",
    isReviewed: true,
    categoryConfirmed: input.categoryId != null,
    recurringRuleId: null,
    tagIds: [...input.tagIds],
    slipRef: null,
    slipQrRaw: null,
    slipOcrText: null,
    slipImagePath: null,
    createdAt: demoStamp(now),
    pocketId: input.pocketId ?? null,
    toAccountId: input.kind === "transfer" ? (input.toAccountId ?? null) : null,
    toPocketId: input.kind === "transfer" ? (input.toPocketId ?? null) : null,
    toHoldingId: input.toHoldingId ?? null,
    units: input.toHoldingId ? (input.units ?? null) : null,
    countsAsIncome: input.kind === "income" ? (input.countsAsIncome ?? true) : true,
    // A hand mark is a spending rule (ADR 0019).
    outOfBudget: input.kind === "spending" ? input.outOfBudget === true : false,
    legs: (input.legs ?? []).map((leg) => ({ ...leg })),
  };
  if (hasRepeat(input.recurringFrequency)) {
    const rule: DemoRecurringRule = {
      id: `rule-demo-${state.nextId++}`,
      kind: input.kind,
      amountSatang: Math.round(input.amountSatang),
      categoryId: input.categoryId ?? null,
      accountId: input.accountId ?? null,
      note: input.note ?? null,
      frequency: "monthly",
      dayOfMonth: Number(input.localDate.slice(8, 10)),
      nextDue: addMonths(input.localDate, 1),
      pocketId: record.pocketId,
      toAccountId: record.toAccountId,
      toPocketId: record.toPocketId,
      countsAsIncome: record.countsAsIncome,
    };
    state.recurringRules.push(rule);
    record.recurringRuleId = rule.id;
  }
  return record;
}

function validateRecordSlots(state: DemoState, input: RecordInput, isBuy: boolean): void {
  const pocketId = input.pocketId ?? null;
  const toPocketId = input.toPocketId ?? null;
  if (pocketId !== null) {
    const pocket = state.pockets.find((candidate) => candidate.id === pocketId);
    if (pocket === undefined || pocket.accountId !== (input.accountId ?? null)) {
      throw new Error("unknown_pocket");
    }
  }
  // A buy's target side is the holding, so its pocket is not the client's and it is never
  // a transfer to the same slot, even from the holding's own Wallet's cash (ADR 0017).
  if (!isBuy) {
    if (toPocketId !== null) {
      const pocket = state.pockets.find((candidate) => candidate.id === toPocketId);
      if (pocket === undefined || pocket.accountId !== (input.toAccountId ?? null)) {
        throw new Error("unknown_pocket");
      }
    }
    if (
      input.kind === "transfer" &&
      (input.accountId ?? null) !== null &&
      (input.accountId ?? null) !== "" &&
      (input.accountId ?? null) === (input.toAccountId ?? null) &&
      pocketId === toPocketId
    ) {
      throw new Error("transfer_same_slot");
    }
  }
}

function saveRecord(state: DemoState, input: RecordInput, now: Date): RecordItem {
  const buy = buyFields(state, input);
  const normalized: RecordInput = {
    ...input,
    toAccountId: buy.toAccountId,
    toPocketId: buy.toPocketId,
    toHoldingId: buy.toHoldingId,
    units: buy.units,
  };
  validateRecordSlots(state, normalized, buy.toHoldingId !== null);
  if (input.id) {
    const index = state.records.findIndex((record) => record.id === input.id);
    if (index >= 0) {
      const existing = state.records[index] as RecordItem;
      const updated: RecordItem = {
        ...existing,
        kind: input.kind,
        amountSatang: Math.round(input.amountSatang),
        localDate: input.localDate,
        localTime: input.localTime ?? existing.localTime,
        accountId: input.accountId ?? null,
        categoryId: input.categoryId ?? null,
        payeeRaw: input.payeeRaw ?? null,
        note: input.note ?? null,
        tagIds: [...input.tagIds],
        pocketId: input.pocketId ?? null,
        toAccountId: buy.toAccountId,
        toPocketId: buy.toPocketId,
        toHoldingId: buy.toHoldingId,
        units: buy.units,
        countsAsIncome: input.kind === "income" ? (input.countsAsIncome ?? true) : true,
        outOfBudget: input.kind === "spending" ? input.outOfBudget === true : false,
        legs: input.legs === undefined ? existing.legs : input.legs.map((leg) => ({ ...leg })),
      };
      applyDebts(state, updated, input, now);
      applyPayback(state, updated, input, now);
      state.records[index] = updated;
      return attachDebts(state, updated);
    }
  }
  const record = recordFromInput(state, normalized, now);
  applyDebts(state, record, input, now);
  applyPayback(state, record, input, now);
  state.records.push(record);
  state.records.sort((a, b) =>
    a.localDate === b.localDate
      ? (b.localTime ?? "").localeCompare(a.localTime ?? "")
      : b.localDate.localeCompare(a.localDate),
  );
  return attachDebts(state, record);
}

/**
 * Records a buy into an existing holding or into a new one (ADR 0017). A new holding gets a
 * starting check of 0 units, no value and cost 0 dated `BEFORE_EVERY_DATE`, with `set_at` the
 * time it is written, all as the backend writes them in one transaction.
 */
function buyHolding(state: DemoState, input: BuyHoldingInput, now: Date): WalletsPayload {
  const holdingId =
    input.holdingId != null && input.holdingId !== "" ? input.holdingId : null;
  const newHolding = input.newHolding ?? null;
  if ((holdingId === null) === (newHolding === null)) {
    throw new Error("buy_target_invalid");
  }
  if (holdingId !== null) {
    saveRecord(state, { ...input.record, toHoldingId: holdingId }, now);
    return walletsPayload(state, localDate(now));
  }
  if (newHolding === null) throw new Error("buy_target_invalid");

  const account = state.accounts.find((candidate) => candidate.id === newHolding.accountId);
  const wasEnabled = account?.enabled ?? false;
  const firstHolding = state.holdings.length;
  const firstCheck = state.holdingChecks.length;
  addHoldingRow(
    state,
    {
      accountId: newHolding.accountId,
      assetClass: newHolding.assetClass,
      market: newHolding.market,
      name: newHolding.name,
      units: "0",
      valueSatang: null,
      costSatang: 0,
    },
    now,
  );
  const holding = state.holdings[firstHolding];
  if (holding === undefined) throw new Error("unknown_holding");
  try {
    saveRecord(state, { ...input.record, toHoldingId: holding.id }, now);
  } catch (error) {
    // The backend writes the holding, its check and the Wallet's enabled flag with the buy
    // in one transaction, so a refused buy leaves none of them behind.
    state.holdings = state.holdings.filter((row) => row.id !== holding.id);
    state.holdingChecks = state.holdingChecks.filter((row) => row.holdingId !== holding.id);
    if (account !== undefined) account.enabled = wasEnabled;
    throw error;
  }
  const check = state.holdingChecks
    .slice(firstCheck)
    .find((row) => row.holdingId === holding.id);
  // The starting check is dated before every record date, so every buy into the holding
  // counts from it, whatever date the buy has now or is given later.
  if (check !== undefined) check.localDate = BEFORE_EVERY_DATE;
  return walletsPayload(state, localDate(now));
}

/** Writes the record that pays a Person's debts, the way the Rust `pay_back` does. */
function payBack(state: DemoState, input: PayBackInput, now: Date): RecordItem {
  if (!(input.amountSatang > 0)) throw new Error("invalid_amount");
  const person = findPerson(state, input.personId);
  if (person === undefined) throw new Error("unknown_person");
  const requested: DebtDirection =
    input.direction === undefined ? "owedToYou" : input.direction;
  if (requested !== "owedToYou" && requested !== "youOwe") throw new Error("invalid_payback");
  let targets: DemoDebt[];
  let direction: DebtDirection = requested;
  if (input.debtIds !== undefined && input.debtIds !== null && input.debtIds.length > 0) {
    targets = input.debtIds.map((id, index, ids) => {
      // A debt listed twice would be allocated twice, past what it owes.
      if (ids.indexOf(id) !== index) throw new Error("invalid_payback");
      const debt = state.debts.find((candidate) => candidate.id === id);
      if (debt === undefined || debt.personId !== person.id) throw new Error("unknown_debt");
      return debt;
    });
    // All of one payment's debts are owed in one direction; the listed ids decide it.
    direction = debtDirection(targets[0]!.kind);
    for (const debt of targets) {
      if (debtDirection(debt.kind) !== direction) throw new Error("invalid_payback");
    }
    // A direction the input names must agree with the listed debts.
    if (input.direction !== undefined && direction !== requested) throw new Error("invalid_payback");
  } else {
    targets = openDebtsForPersonIn(state, person.id, requested);
  }
  const outstanding = targets.reduce((sum, debt) => sum + outstandingOf(state, debt), 0);
  if (outstanding <= 0) throw new Error("nothing_owed");
  const allocations = allocatePayback(
    targets.map((debt) => ({ id: debt.id, outstandingSatang: outstandingOf(state, debt) })),
    input.amountSatang,
  );
  const record =
    direction === "youOwe"
      ? writeRepaymentRecord(
          state,
          person.id,
          input.amountSatang,
          allocations,
          input.accountId ?? null,
          input.pocketId ?? null,
          input.localDate,
          now,
        )
      : writePaybackRecord(
          state,
          person.id,
          input.amountSatang,
          allocations,
          input.accountId ?? null,
          input.pocketId ?? null,
          input.localDate,
          now,
        );
  return attachDebts(state, record);
}

/** Sets or clears a debt's forgiven stamp and returns it. */
function setDebtForgiven(state: DemoState, debtId: string, forgiven: boolean, now: Date): DebtItem {
  const debt = state.debts.find((candidate) => candidate.id === debtId);
  if (debt === undefined) throw new Error("unknown_debt");
  debt.forgivenAt = forgiven ? demoStamp(now) : null;
  return debtItem(state, debt);
}

/**
 * Files a record under a category and learns the payee, without marking the record reviewed:
 * the Demo's stand-in for the Rust `set_record_category`, which a confirmed guess uses.
 */
function setRecordCategory(state: DemoState, args: Args): null {
  const record = state.records.find((candidate) => candidate.id === text(args, "recordId"));
  const categoryId = text(args, "categoryId");
  const category = state.categories.find((candidate) => candidate.id === categoryId);
  if (record === undefined || record.kind !== "spending") return null;
  // The real command only fills an empty category; it never overwrites one.
  if (record.categoryId !== null) return null;
  if (category === undefined || category.kind !== "spending" || category.archived) return null;
  record.categoryId = categoryId;
  record.categoryConfirmed = true;
  const payee = (record.payeeRaw ?? "").trim().toLowerCase().replace(/\s+/g, " ");
  if (payee.length >= 2) {
    const rule = state.payeeRules.find((candidate) => candidate.pattern === payee);
    if (rule !== undefined) {
      rule.categoryId = categoryId;
      rule.hitCount += 1;
    } else {
      state.payeeRules.push({
        id: `rule-demo-${state.nextId++}`,
        pattern: payee,
        categoryId,
        hitCount: 1,
        isBuiltin: false,
      });
    }
  }
  return null;
}

function parseSlip(candidate: SlipScanCandidate, now: Date, state: DemoState): RecordItem {
  const amount = /Amount[:\s]+([\d,]+(?:\.\d{1,2})?)/i.exec(candidate.ocrText);
  const payee = /Merchant[:\s]+(.+)/i.exec(candidate.ocrText)?.[1]?.trim() ?? "Slip";
  const satang = amount ? Math.round(Number(amount[1]?.replace(/,/g, "") ?? 0) * 100) : 0;
  const added = new Date(candidate.dateAddedSec * 1000);
  const dated = added.getTime() <= now.getTime() ? added : now;
  return {
    id: `rec-demo-${state.nextId++}`,
    kind: "spending",
    amountSatang: satang,
    currency: "THB",
    localDate: localDate(dated),
    localTime: `${String(dated.getHours()).padStart(2, "0")}:${String(dated.getMinutes()).padStart(2, "0")}`,
    accountId: candidate.albumName.includes("SCB") ? "scb" : "kbank",
    categoryId: payee.toLowerCase().includes("noodle") ? "cat_food" : payee.toLowerCase().includes("skytrain") ? "cat_transport" : null,
    payeeRaw: payee,
    note: null,
    source: "slip_auto",
    parseStatus: "ok",
    isReviewed: true,
    recurringRuleId: null,
    tagIds: [],
    slipRef: candidate.contentSha256,
    slipQrRaw: candidate.qrRaw,
    slipOcrText: candidate.ocrText,
    slipImagePath: candidate.imagePath ?? null,
    createdAt: demoStamp(now),
    pocketId: null,
    toAccountId: null,
    toPocketId: null,
    countsAsIncome: true,
  };
}

function importSlipCandidates(state: DemoState, candidates: readonly SlipScanCandidate[], now: Date): SlipScanReport {
  let imported = 0;
  let duplicates = 0;
  for (const candidate of candidates) {
    if (state.importedSlips.includes(candidate.contentSha256)) {
      duplicates += 1;
      continue;
    }
    state.importedSlips.push(candidate.contentSha256);
    state.records.push(parseSlip(candidate, now, state));
    imported += 1;
  }
  state.records.sort((a, b) =>
    a.localDate === b.localDate
      ? (b.localTime ?? "").localeCompare(a.localTime ?? "")
      : b.localDate.localeCompare(a.localDate),
  );
  return {
    scanned: candidates.length,
    imported,
    duplicates,
    skippedNonSlip: 0,
    needsReview: 0,
    aksonCalls: 0,
  };
}

function csvOf(state: DemoState): string {
  const precious = (value: string | null): string => {
    if (value === null) return "";
    return /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
  };
  const lines = ["date,time,kind,amount,currency,account,category,payee,note,source"];
  for (const record of state.records) {
    const account = state.accounts.find((candidate) => candidate.id === record.accountId);
    const category = state.categories.find((candidate) => candidate.id === record.categoryId);
    lines.push(
      [
        record.localDate,
        record.localTime ?? "",
        record.kind,
        (record.amountSatang / 100).toFixed(2),
        record.currency,
        precious(account?.nameEn ?? null),
        precious(category?.nameEn ?? null),
        precious(record.payeeRaw),
        precious(record.note),
        record.source,
      ].join(","),
    );
  }
  return lines.join("\n");
}

function autoCategorize(state: DemoState): number {
  const rules: readonly (readonly [RegExp, string])[] = [
    [/coffee|noodle|food|market|lunch|hot pot|night market/i, "cat_food"],
    [/skytrain|fuel|bts|mrt|taxi|bus/i, "cat_transport"],
    [/fresh mart|pharmacy|pet|bookstore/i, "cat_necessities"],
    [/cinema|movie|stream/i, "cat_entertainment"],
    [/rent|electricity|water|internet/i, "cat_home"],
    [/temple|offering|gift/i, "cat_giving"],
  ];
  let changed = 0;
  for (const record of state.records) {
    if (record.categoryId !== null) continue;
    const payee = `${record.payeeRaw ?? ""} ${record.note ?? ""}`;
    const rule = rules.find(([pattern]) => pattern.test(payee));
    if (rule === undefined) continue;
    record.categoryId = rule[1];
    changed += 1;
  }
  return changed;
}

/**
 * The Demo's stand-in for the on-device model: a category is suggested when the same payee
 * was already filed under it. Three or more such records read as a confident guess.
 */
function suggestCategories(state: DemoState, args: Args): CategorySuggestion[] {
  const ids = Array.isArray(args["recordIds"]) ? args["recordIds"] : [];
  const suggestions: CategorySuggestion[] = [];
  for (const id of ids) {
    if (typeof id !== "string") continue;
    const record = state.records.find((candidate) => candidate.id === id);
    if (record === undefined || record.kind !== "spending" || record.categoryId !== null) continue;
    const payee = (record.payeeRaw ?? "").trim().toLowerCase();
    if (payee === "") continue;
    const counts = new Map<string, number>();
    for (const other of state.records) {
      if (other.kind !== "spending" || other.categoryId === null) continue;
      if ((other.payeeRaw ?? "").trim().toLowerCase() !== payee) continue;
      counts.set(other.categoryId, (counts.get(other.categoryId) ?? 0) + 1);
    }
    let categoryId: string | null = null;
    let best = 0;
    // Category id ascending breaks a tie, matching the Rust model's rule.
    for (const [candidate, count] of [...counts].sort(([a], [b]) => a.localeCompare(b))) {
      if (count > best) {
        best = count;
        categoryId = candidate;
      }
    }
    if (categoryId === null) continue;
    const category = state.categories.find((candidate) => candidate.id === categoryId);
    if (category === undefined || category.archived) continue;
    suggestions.push({
      recordId: record.id,
      categoryId,
      confidence: best >= 3 ? 0.9 : 0.6,
      dots: best >= 3 ? 3 : 1,
      basis: "brand",
    });
  }
  return suggestions;
}

/** Run one app command against the Demo state, with the real current time. */
export function runCommand(state: DemoState, command: string, args: Args, now: Date): unknown {
  switch (command) {
    case "plugin:app|version":
      return state.version;
    case "plugin:biometric|authenticate":
      return null;
    case "get_settings":
      return state.settings;
    case "update_settings":
      if (typeof args["settings"] === "object" && args["settings"] !== null) {
        state.settings = { ...(args["settings"] as AppSettings) };
        state.settings.monthStartDay = clampMonthStartDay(state.settings.monthStartDay);
      }
      return null;
    case "get_accounts":
      return state.accounts;
    case "toggle_account_enabled":
      state.accounts = state.accounts.map((account) =>
        account.id === text(args, "id") ? { ...account, enabled: args["enabled"] === true } : account,
      );
      return null;
    case "get_wallets":
      return walletsPayload(state, localDate(now));
    case "refresh_prices":
      // The Demo has no platform to download from, so a refresh checks nothing.
      return { checked: [], stored: 0 };
    case "price_feed_instruments":
      return [];
    case "create_pocket":
      return createPocketRow(
        state,
        text(args, "accountId"),
        text(args, "name"),
        optionalText(args, "icon"),
        optionalText(args, "color"),
        now,
      );
    case "rename_pocket":
      return renamePocketRow(state, text(args, "id"), text(args, "name"), localDate(now));
    case "update_pocket":
      return updatePocketRow(
        state,
        text(args, "id"),
        text(args, "name"),
        optionalText(args, "icon"),
        optionalText(args, "color"),
        localDate(now),
      );
    case "archive_pocket":
      archivePocketRow(state, text(args, "id"), localDate(now));
      return null;
    case "remove_wallet":
      removeWalletRow(state, text(args, "accountId"), localDate(now));
      return null;
    case "remove_pocket":
      removePocketRow(state, text(args, "id"), args["moveToMain"] === true, now);
      return null;
    case "reconcile_guess":
      return reconcileGuessRow(
        state,
        text(args, "accountId"),
        typeof args["pocketId"] === "string" && args["pocketId"] !== "" ? args["pocketId"] : null,
        localDate(now),
      );
    case "reconcile_balance":
      return reconcileBalanceRow(state, (args["input"] ?? {}) as ReconcileBalanceInput, now);
    case "add_holding":
      return addHoldingRow(state, (args["input"] ?? {}) as AddHoldingInput, now);
    case "buy_holding":
      return buyHolding(state, (args["input"] ?? {}) as BuyHoldingInput, now);
    case "update_holding":
      return updateHoldingRow(state, (args["input"] ?? {}) as UpdateHoldingInput, now);
    case "remove_holding":
      return removeHoldingRow(state, text(args, "holdingId"), now);
    case "get_categories":
      return state.categories;
    case "create_category": {
      const input = (args["input"] ?? {}) as Args;
      const category: Category = {
        id: `cat-demo-${state.nextId++}`,
        nameEn: text(input, "nameEn"),
        nameTh: text(input, "nameTh"),
        kind: text(input, "kind") === "income" ? "income" : "spending",
        icon: text(input, "icon"),
        color: text(input, "color"),
        isSystem: false,
        sortOrder: Math.max(0, ...state.categories.map((candidate) => candidate.sortOrder)) + 1,
        archived: false,
      };
      state.categories.push(category);
      return category;
    }
    case "delete_category": {
      const id = text(args, "id");
      // The same refusal as the engine: a split that uses the category as its main category or as a part.
      const inSplits = state.records.filter(
        (record) =>
          (record.legs ?? []).some((leg) => leg.kind === "category") &&
          (record.categoryId === id ||
            (record.legs ?? []).some((leg) => leg.categoryId === id))
      ).length;
      if (inSplits > 0) {
        throw new Error(
          `category used by a split: ${inSplits} split records use this category. Change their parts first.`
        );
      }
      state.categories = state.categories.filter((category) => category.id !== id);
      return null;
    }
    case "get_tags":
      return state.tags;
    case "create_tag": {
      const tag: Tag = {
        id: `tag-demo-${state.nextId++}`,
        name: text(args, "name"),
        color: typeof args["color"] === "string" && args["color"] !== "" ? args["color"] : "#94a3b8",
        disabled: false,
        sortOrder: Math.max(0, ...state.tags.map((candidate) => candidate.sortOrder)) + 1,
      };
      state.tags.push(tag);
      return tag;
    }
    case "toggle_tag_disabled":
      state.tags = state.tags.map((tag) =>
        tag.id === text(args, "id") ? { ...tag, disabled: args["disabled"] === true } : tag,
      );
      return null;
    case "get_home_data": {
      const scope: AccountScope = {
        periodOffset: numberArg(args, "periodOffset", 0),
        accountIds: accountIdsOf(args),
      };
      return homePayload(state, scope, now);
    }
    case "get_summary_data": {
      const scope: AccountScope = {
        periodOffset: numberArg(args, "periodOffset", 0),
        accountIds: accountIdsOf(args),
      };
      const kind = text(args, "kind") === "income" ? "income" : text(args, "kind") === "transfer" ? "transfer" : "spending";
      return summaryPayload(state, scope, kind, now, args["includeNonBudget"] === true);
    }
    case "get_compare_data": {
      const scope: AccountScope = {
        periodOffset: numberArg(args, "periodOffset", 0),
        accountIds: accountIdsOf(args),
      };
      const kind = text(args, "kind") === "income" ? "income" : text(args, "kind") === "transfer" ? "transfer" : "spending";
      return comparePayload(
        state,
        scope,
        kind,
        numberArg(args, "months", 6),
        now,
        args["includeNonBudget"] === true,
      );
    }
    case "get_budgets":
      return budgetsPayload(
        state,
        { periodOffset: numberArg(args, "periodOffset", 0), accountIds: accountIdsOf(args) },
        now,
      );
    case "upsert_budget": {
      const input = (args["input"] ?? {}) as Args;
      const id = typeof input["id"] === "string" && input["id"] !== "" ? input["id"] : `budget-demo-${state.nextId++}`;
      const budget: DemoBudget = {
        id,
        scopeType: text(input, "scopeType") === "category" ? "category" : text(input, "scopeType") === "tag" ? "tag" : "total",
        scopeId: typeof input["scopeId"] === "string" ? input["scopeId"] : null,
        periodType: text(input, "periodType") === "weekly" ? "weekly" : "monthly",
        limitSatang: numberArg(input, "limitSatang", 0),
        alertThresholdPct: numberArg(input, "alertThresholdPct", 80),
      };
      const index = state.budgets.findIndex((candidate) => candidate.id === id);
      if (index >= 0) state.budgets[index] = budget;
      else state.budgets.push(budget);
      return id;
    }
    case "delete_budget":
      state.budgets = state.budgets.filter((budget) => budget.id !== text(args, "id"));
      return null;
    case "save_record":
      return saveRecord(state, args["input"] as RecordInput, now);
    case "list_people":
      return peopleList(state);
    case "suggest_debt_person":
      return suggestDebtPerson(
        state,
        typeof args["payee"] === "string" ? args["payee"] : null,
      );
    case "save_person":
      return savePerson(state, (args["input"] ?? {}) as PersonInput, now);
    case "archive_person":
      archivePerson(state, text(args, "id"));
      return null;
    case "list_debts":
      return debtsList(state, text(args, "status"));
    case "pay_back":
      return payBack(state, (args["input"] ?? {}) as PayBackInput, now);
    case "set_debt_forgiven":
      return setDebtForgiven(state, text(args, "debtId"), args["forgiven"] === true, now);
    case "photo_paths_in_use":
      // Every photo file the app must keep (ADR 0015), sorted and unique.
      return [
        ...new Set(
          [...state.people.map((person) => person.photoPath), ...state.debts.map((debt) => debt.photoPath)]
            .filter((path): path is string => path !== null),
        ),
      ].sort();
    case "set_record_category":
      return setRecordCategory(state, args);
    case "delete_record": {
      const id = text(args, "id");
      const debtIds = new Set(
        state.debts.filter((debt) => debt.recordId === id).map((debt) => debt.id),
      );
      state.debts = state.debts.filter((debt) => debt.recordId !== id);
      state.debtPayments = state.debtPayments.filter(
        (payment) => payment.recordId !== id && !debtIds.has(payment.debtId),
      );
      state.records = state.records.filter((record) => record.id !== id);
      return null;
    }
    case "delete_recurring_rule":
      state.recurringRules = state.recurringRules.filter((rule) => rule.id !== text(args, "ruleId"));
      return null;
    case "post_due_recurring_records": {
      const today = localDate(now);
      let posted = 0;
      for (const rule of state.recurringRules) {
        while (rule.nextDue <= today) {
          state.records.push({
            id: `rec-demo-${state.nextId++}`,
            kind: rule.kind,
            amountSatang: rule.amountSatang,
            currency: "THB",
            localDate: rule.nextDue,
            localTime: null,
            accountId: rule.accountId,
            categoryId: rule.categoryId,
            payeeRaw: rule.note,
            note: rule.note,
            source: "recurring",
            parseStatus: "ok",
            isReviewed: true,
            recurringRuleId: rule.id,
            tagIds: [],
            slipRef: null,
            slipQrRaw: null,
            slipOcrText: null,
            slipImagePath: null,
            createdAt: demoStamp(now),
            pocketId: rule.pocketId,
            toAccountId: rule.toAccountId,
            toPocketId: rule.toPocketId,
            countsAsIncome: rule.countsAsIncome,
          });
          posted += 1;
          rule.nextDue = addMonths(rule.nextDue, 1);
        }
      }
      if (posted > 0) {
        state.records.sort((a, b) =>
          a.localDate === b.localDate
            ? (b.localTime ?? "").localeCompare(a.localTime ?? "")
            : b.localDate.localeCompare(a.localDate),
        );
      }
      return posted;
    }
    case "get_record": {
      const id = text(args, "id");
      const record = state.records.find((candidate) => candidate.id === id);
      return record === undefined ? null : attachDebts(state, record);
    }
    case "get_last_salary": {
      const salary = state.records.find(
        (record) => record.kind === "income" && (record.legs?.length ?? 0) > 0,
      );
      return salary === undefined ? null : attachDebts(state, salary);
    }
    case "search_records": {
      const query = text(args, "query");
      const needle = query.trim().toLowerCase();
      if (needle === "") return [];
      const amount = amountNeedle(query);
      return attachRecords(
        state,
        state.records.filter(
          (record) =>
            (record.payeeRaw ?? "").toLowerCase().includes(needle) ||
            (record.note ?? "").toLowerCase().includes(needle) ||
            (amount !== null && (record.amountSatang / 100).toFixed(2).includes(amount)),
        ),
      );
    }
    case "get_album_scan_keywords":
      return state.accounts.filter((account) => account.usesSharedAlbum).map((account) => account.nameEn);
    case "list_known_slip_media_ids":
      return state.knownMediaIds;
    case "remember_scanned_media":
      if (Array.isArray(args["ids"])) {
        for (const id of args["ids"]) {
          if (typeof id === "string" && !state.knownMediaIds.includes(id)) state.knownMediaIds.push(id);
        }
      }
      return null;
    case "list_scanned_months":
      return state.scannedMonths;
    case "remember_scanned_months":
      if (Array.isArray(args["months"])) {
        for (const key of args["months"]) {
          if (typeof key === "string" && !state.scannedMonths.includes(key)) state.scannedMonths.push(key);
        }
        state.scannedMonths.sort().reverse();
      }
      return null;
    case "import_slip_candidates": {
      const candidates = Array.isArray(args["candidates"]) ? (args["candidates"] as SlipScanCandidate[]) : [];
      return importSlipCandidates(state, candidates, now);
    }
    case "reparse_all_slips":
      return { updated: 0, removedNonSlips: 0, transfersDetected: 0 };
    case "slip_reread_preview":
      return state.slipRereads.flatMap((pending) => {
        const record = state.records.find((candidate) => candidate.id === pending.recordId);
        if (record === undefined) return [];
        const item: SlipRereadItem = {
          recordId: record.id,
          localDate: record.localDate,
          amountSatang: record.amountSatang,
          oldPayee: record.payeeRaw,
          newPayee: pending.payeeRaw,
          newNote: pending.note,
        };
        return [item];
      });
    case "slip_reread_apply": {
      // The Demo has no OCR parser; each seeded pending reread stands for one the Rust
      // planner found. Only the ticked records change, with the same safe rule (empty note only,
      // nothing else), and the offer is spent once applied.
      const ids = Array.isArray(args["recordIds"])
        ? new Set(args["recordIds"].filter((id): id is string => typeof id === "string"))
        : new Set<string>();
      let changed = 0;
      for (const pending of state.slipRereads) {
        if (!ids.has(pending.recordId)) continue;
        const record = state.records.find((candidate) => candidate.id === pending.recordId);
        if (record === undefined) continue;
        if (pending.payeeRaw !== null) record.payeeRaw = pending.payeeRaw;
        if ((record.note ?? "").trim() === "" && pending.note !== null) record.note = pending.note;
        changed += 1;
      }
      state.slipRereads = [];
      return changed;
    }
    case "slip_feedback_prompt":
      // The Demo never asks: its slips are synthetic and cannot be shared.
      return { show: false, count: 0 };
    case "slip_feedback_answer":
      return null;
    case "donation_candidates":
      // The Demo's slips are synthetic and must never be shared, so the sheet has
      // nothing to show and closes on its empty state.
      return { items: [], skipped: 0 };
    case "donation_image":
      throw "donation_no_image";
    case "send_donation": {
      const sentOn = localDate(now);
      const expiresOn = localDate(
        new Date(now.getFullYear(), now.getMonth(), now.getDate() + 180),
      );
      const receipt: DemoIntakeReceipt = {
        id: `receipt-demo-${state.nextId++}`,
        secret: "demo-secret",
        kind: "donation",
        recordId: text(args, "recordId") || null,
        withImage: typeof args["imageBase64"] === "string" && args["imageBase64"] !== "",
        sentOn,
        expiresOn,
      };
      state.intakeReceipts.unshift(receipt);
      return { id: receipt.id, expiresOn, withImage: receipt.withImage };
    }
    case "intake_receipts":
      return state.intakeReceipts.map((receipt) => ({
        id: receipt.id,
        kind: receipt.kind,
        recordId: receipt.recordId,
        withImage: receipt.withImage,
        sentOn: receipt.sentOn,
        expiresOn: receipt.expiresOn,
      }));
    case "intake_receipts_status": {
      const today = localDate(now);
      return {
        states: Object.fromEntries(
          state.intakeReceipts.map((receipt) => [
            receipt.id,
            receipt.expiresOn < today ? "gone" : "held",
          ]),
        ),
        offline: false,
      };
    }
    case "delete_intake_receipt":
      state.intakeReceipts = state.intakeReceipts.filter(
        (receipt) => receipt.id !== text(args, "id"),
      );
      return "deleted";
    case "get_backfill_targets":
      return [];
    case "apply_slip_backfill":
      return Array.isArray(args["items"]) ? args["items"].length : 0;
    case "list_payee_rules":
      return state.payeeRules;
    case "upsert_payee_rule": {
      const pattern = text(args, "pattern").trim();
      const categoryId = text(args, "categoryId");
      const existing = state.payeeRules.find((rule) => rule.pattern.toLowerCase() === pattern.toLowerCase());
      if (existing !== undefined) {
        existing.categoryId = categoryId;
        return existing;
      }
      const rule = { id: `rule-demo-${state.nextId++}`, pattern, categoryId, hitCount: 0, isBuiltin: false };
      state.payeeRules.push(rule);
      return rule;
    }
    case "delete_payee_rule":
      state.payeeRules = state.payeeRules.filter((rule) => rule.id !== text(args, "id"));
      return null;
    case "auto_categorize_uncategorized":
      return autoCategorize(state);
    case "suggest_categories":
      return suggestCategories(state, args);
    case "export_records_csv":
      return csvOf(state);
    case "export_backup_json":
      return JSON.stringify(
        {
          app: "MooJot",
          version: 1,
          exportedAt: now.toISOString(),
          records: state.records,
          people: state.people,
          debts: state.debts,
          debtPayments: state.debtPayments,
          accounts: state.accounts,
          categories: state.categories,
          tags: state.tags,
          settings: state.settings,
          budgets: state.budgets,
          pockets: state.pockets,
          balanceAnchors: state.balanceAnchors,
          ownBankAccounts: state.ownBankAccounts,
          holdings: state.holdings,
          holdingChecks: state.holdingChecks,
          intakeReceipts: state.intakeReceipts,
        },
        null,
        2,
      );
    case "import_statement_pdf": {
      const input = (args["input"] ?? {}) as Args;
      const password = typeof input["password"] === "string" ? input["password"] : null;
      if (password === "needs-password") {
        return { issuer: null, imported: 0, duplicates: 0, matched: 0, skipped: 0, needsPassword: true, wrongPassword: false, message: null };
      }
      const statements = [
        { daysAgo: 1, amount: 249, payee: "Streaming", category: "cat_entertainment" },
        { daysAgo: 3, amount: 1580, payee: "Department store", category: "cat_shopping" },
        { daysAgo: 5, amount: 420, payee: "Restaurant", category: "cat_food" },
      ] as const;
      let imported = 0;
      for (const statement of statements) {
        const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() - statement.daysAgo, 10, 0);
        state.records.push({
          id: `rec-demo-${state.nextId++}`,
          kind: "spending",
          amountSatang: statement.amount * 100,
          currency: "THB",
          localDate: localDate(at),
          localTime: "10:00",
          accountId: "card_ktc",
          categoryId: statement.category,
          payeeRaw: statement.payee,
          note: "Statement import",
          source: "pdf_statement",
          parseStatus: "ok",
          isReviewed: true,
          recurringRuleId: null,
          tagIds: [],
          slipRef: null,
          slipQrRaw: null,
          slipOcrText: null,
          slipImagePath: null,
          createdAt: demoStamp(now),
          pocketId: null,
          toAccountId: null,
          toPocketId: null,
          countsAsIncome: true,
        });
        imported += 1;
      }
      state.records.sort((a, b) =>
        a.localDate === b.localDate
          ? (b.localTime ?? "").localeCompare(a.localTime ?? "")
          : b.localDate.localeCompare(a.localDate),
      );
      return { issuer: "KTC", imported, duplicates: 0, matched: 0, skipped: 0, needsPassword: false, wrongPassword: false, message: null };
    }
    case "sync_status":
      // Sync is off in the Demo: there are no keys and no relay (`docs/sync-adapter.md`).
      return {
        state: "off",
        ledgerSpace: null,
        problem: null,
        reason: null,
        held: [],
        waiting: 0,
        quarantined: 0,
        reviewFlags: 0,
        lastRunAt: null,
        relayHost: null,
        notice: null,
        warnings: [],
        applied: 0,
      };
    case "sync_turn_on":
    case "sync_add_phone":
    case "sync_unlock":
    case "sync_now":
    case "sync_decide_hold":
    case "sync_turn_off":
      // The Demo never reaches a relay or a keystore. Tauri rejects with the fixed code itself, a string
      // and not an Error, so the screens read `demo` (sync.ts) as they read every other code.
      throw "demo";
    case "sync_check_password": {
      // The Demo scores by length alone: 12 characters or more counts as strong, so the screen can be walked.
      const length = [...text(args, "password")].length;
      return { length, score: length >= 12 ? 4 : 1, ok: length >= 12 };
    }
    case "sync_generate_passphrase":
      return "lantern copper unveil drizzle mosaic tadpole";
    case "sync_spaces":
    case "sync_requests":
    case "sync_shared":
    case "sync_members":
      // Sync is off in the Demo, so nothing is shared and every list is empty.
      return [];
    case "sync_space_create":
    case "sync_invite":
    case "sync_join_space":
    case "sync_admit":
    case "sync_decline":
    case "sync_accept":
    case "sync_remove":
    case "sync_leave":
    case "sync_set_role":
    case "sync_summaries":
      // A change to a space needs a relay, which the Demo never reaches, so it gives the same fixed code as the other Sync writes.
      throw "demo";
    case "send_feedback": {
      // The Demo never talks to the intake Worker; a receipt good for 180 days stands in.
      const expires = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 180, 12);
      return { id: "demo-feedback-receipt", expiresOn: localDate(expires) };
    }
    default:
      throw new Error(`the Demo has no handler for ${command}`);
  }
}

/** The slips the fake scanner answers with, in the order it sends them. */
export function scanSlipsOf(state: DemoState): readonly DemoSlip[] {
  return state.scanSlips;
}

/** One candidate shape from a synthetic slip, as the Android scan sends it. */
export function candidateOf(slip: DemoSlip, withImage: boolean): SlipScanCandidate {
  return {
    mediaStoreId: slip.mediaStoreId,
    contentSha256: slip.contentSha256,
    albumName: slip.albumName,
    qrRaw: slip.qrRaw,
    ocrText: slip.ocrText,
    imagePath: null,
    imageBase64: withImage ? null : null,
    mimeType: null,
    dateAddedSec: slip.dateAddedSec,
  };
}

/** The next photo candidate: a unique synthetic slip, so each picked photo adds one record. */
export function photoCandidate(state: DemoState, now: Date): SlipScanCandidate {
  const serial = state.nextId++;
  const at = new Date(now.getTime() - serial * 90_000);
  const slip: DemoSlip = {
    mediaStoreId: `media-photo-${serial}`,
    contentSha256: `sha-photo-${serial}`,
    albumName: "K PLUS",
    qrRaw: null,
    ocrText: `OpenJot synthetic slip\nMerchant: Corner Coffee\nAmount: 95.00 THB\nDate: ${localDate(at)}`,
    dateAddedSec: Math.floor(at.getTime() / 1000),
  };
  return candidateOf(slip, false);
}

/** What the fake statement picker hands the app: a tiny base64 PDF placeholder. */
export const STATEMENT_PDF_BASE64 = "JVBERi0xLjQKJcTl8uXrp/Og0MTGCjEgMCBvYmoKPDwvVHlwZSAvQ2F0YWxvZz4+CmVuZG9iago=";

/** The current period's key, so the first scan does not open the "start from" prompt. */
export function currentMonthKey(state: DemoState, now: Date): string {
  return monthPeriod(0, state.settings.monthStartDay, now).key;
}

/** Export the Account type so the installer can type its fake bridge's list. */
export type { Account };
