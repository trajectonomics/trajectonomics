// The Demo's in-memory debts (ADR 0013, ADR 0015), sharing the app's own rules from
// src/lib/debts.ts. Everything here mutates the DemoState; a reload throws it away.

import {
  allocatePayback,
  budgetAmountSatang,
  debtDirection,
  debtStatus,
  nonBudgetPart,
} from "../debts.ts";
import type {
  DebtDirection,
  DebtInput,
  DebtItem,
  DebtKind,
  PersonInput,
  PersonItem,
  RecordDebt,
  RecordInput,
  RecordItem,
  RecordPayback,
} from "../types.ts";
import { demoStamp, type DemoDebt, type DemoPerson, type DemoState } from "./data.ts";

/** What this debt's payments add up to. */
export function paidOf(state: DemoState, debtId: string): number {
  return state.debtPayments
    .filter((payment) => payment.debtId === debtId)
    .reduce((sum, payment) => sum + payment.amountSatang, 0);
}

/** What a payment may still settle: nothing once the debt is let go (as in debts.rs). */
export function outstandingOf(state: DemoState, debt: DemoDebt): number {
  if (debt.forgivenAt !== null) return 0;
  return Math.max(0, debt.amountSatang - paidOf(state, debt.id));
}

export function nonBudgetOf(state: DemoState, debt: DemoDebt): number {
  return nonBudgetPart(debt.amountSatang, paidOf(state, debt.id), debt.forgivenAt !== null);
}

export function findPerson(state: DemoState, id: string): DemoPerson | undefined {
  return state.people.find((person) => person.id === id);
}

function localDateOf(state: DemoState, recordId: string): string {
  return state.records.find((record) => record.id === recordId)?.localDate ?? "";
}

function createdOrder(a: DemoDebt, b: DemoDebt): number {
  return a.createdAt === b.createdAt ? a.id.localeCompare(b.id) : a.createdAt.localeCompare(b.createdAt);
}

/** Oldest first: the debt's record date, then when the debt was written, then its id. */
function fifo(state: DemoState): (a: DemoDebt, b: DemoDebt) => number {
  return (a, b) =>
    localDateOf(state, a.recordId).localeCompare(localDateOf(state, b.recordId)) ||
    createdOrder(a, b);
}

/** The record kind a debt kind belongs to (ADR 0015). */
function debtRecordKind(kind: DebtKind): "spending" | "income" {
  return kind === "borrowed" ? "income" : "spending";
}

export function recordDebts(state: DemoState, recordId: string): RecordDebt[] {
  return state.debts
    .filter((debt) => debt.recordId === recordId)
    .sort(createdOrder)
    .map((debt) => {
      const paid = paidOf(state, debt.id);
      const person = findPerson(state, debt.personId);
      return {
        id: debt.id,
        personId: debt.personId,
        personName: person?.name ?? "",
        kind: debt.kind,
        amountSatang: debt.amountSatang,
        paidSatang: paid,
        outstandingSatang: Math.max(0, debt.amountSatang - paid),
        nonBudgetSatang: nonBudgetOf(state, debt),
        status: debtStatus(debt.amountSatang, paid, debt.forgivenAt),
        photoPath: debt.photoPath,
      };
    });
}

export function recordPayback(state: DemoState, recordId: string): RecordPayback | null {
  const payments = state.debtPayments.filter((payment) => payment.recordId === recordId);
  if (payments.length === 0) return null;
  const debt = state.debts.find((candidate) => candidate.id === payments[0]?.debtId);
  const person = debt === undefined ? undefined : findPerson(state, debt.personId);
  return {
    personId: person?.id ?? "",
    personName: person?.name ?? "",
    allocatedSatang: payments.reduce((sum, payment) => sum + payment.amountSatang, 0),
  };
}

/** The record as the app reads it: its debts, its non-budget part and its payback link. */
export function attachDebts(state: DemoState, record: RecordItem): RecordItem {
  const debts = recordDebts(state, record.id);
  // A hand-marked spending record is wholly outside the budget, debts included (ADR 0019).
  if (record.kind === "spending" && record.outOfBudget === true) {
    return {
      ...record,
      debts,
      nonBudgetSatang: record.amountSatang,
      payback: recordPayback(state, record.id),
    };
  }
  const own = debts.reduce((sum, debt) => sum + debt.nonBudgetSatang, 0);
  // A repayment's non-budget part is its payments on borrowed debts (ADR 0015).
  // The view counts payments only on borrowed debts (ADR 0015).
  const paid = state.debtPayments
    .filter((payment) => payment.recordId === record.id)
    .filter((payment) => {
      const debt = state.debts.find((candidate) => candidate.id === payment.debtId);
      return debt !== undefined && debt.kind === "borrowed";
    })
    .reduce((sum, payment) => sum + payment.amountSatang, 0);
  return {
    ...record,
    debts,
    nonBudgetSatang: own + paid,
    payback: recordPayback(state, record.id),
  };
}

export function attachRecords(state: DemoState, records: readonly RecordItem[]): RecordItem[] {
  return records.map((record) => attachDebts(state, record));
}

export function debtItem(state: DemoState, debt: DemoDebt): DebtItem {
  const paid = paidOf(state, debt.id);
  const forgivenAt = debt.forgivenAt;
  const record = state.records.find((candidate) => candidate.id === debt.recordId);
  return {
    id: debt.id,
    kind: debt.kind,
    direction: debtDirection(debt.kind),
    amountSatang: debt.amountSatang,
    paidSatang: paid,
    outstandingSatang: Math.max(0, debt.amountSatang - paid),
    nonBudgetSatang: nonBudgetOf(state, debt),
    status: debtStatus(debt.amountSatang, paid, forgivenAt),
    forgivenAt,
    photoPath: debt.photoPath,
    createdAt: debt.createdAt,
    personId: debt.personId,
    personName: findPerson(state, debt.personId)?.name ?? "",
    record: {
      id: debt.recordId,
      localDate: record?.localDate ?? "",
      amountSatang: record?.amountSatang ?? 0,
      payeeRaw: record?.payeeRaw ?? null,
      note: record?.note ?? null,
      categoryId: record?.categoryId ?? null,
      accountId: record?.accountId ?? null,
      pocketId: record?.pocketId ?? null,
    },
    payments: state.debtPayments
      .filter((payment) => payment.debtId === debt.id)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map((payment) => ({
        recordId: payment.recordId,
        localDate: localDateOf(state, payment.recordId),
        amountSatang: payment.amountSatang,
      })),
  };
}

/** A Person's phone: trimmed, empty is null, at most 32 digits, spaces and `+ - ( )`. */
export function cleanPhone(value: string | null | undefined): string | null {
  const phone = value?.trim();
  if (phone === undefined || phone === "") return null;
  if ([...phone].length > 32 || !/^[0-9 +\-()]+$/.test(phone)) throw new Error("invalid_phone");
  return phone;
}

/** A Person's note: trimmed, empty is null, at most 500 characters. */
export function cleanNote(value: string | null | undefined): string | null {
  const note = value?.trim();
  if (note === undefined || note === "") return null;
  if ([...note].length > 500) throw new Error("invalid_note");
  return note;
}

/** A photo's relative path: `photos/` and 1 to 64 of `[A-Za-z0-9_-]` then `.jpg`. */
export function cleanPhotoPath(value: string | null | undefined): string | null {
  const path = value?.trim();
  if (path === undefined || path === "") return null;
  if (!/^photos\/[A-Za-z0-9_-]{1,64}\.jpg$/.test(path)) throw new Error("invalid_photo");
  return path;
}

/** Replaces a record's debts, or refuses the write with the Rust error string. */
export function applyDebts(
  state: DemoState,
  record: RecordItem,
  input: RecordInput,
  now: Date,
): void {
  const existing = state.debts.filter((debt) => debt.recordId === record.id);
  const list = input.debts;
  // A record is either a debt carrier or a payback / repayment, never both.
  const linksPayback =
    input.payback !== undefined && input.payback !== null && input.payback.personId !== null;
  if (linksPayback && existing.length > 0) throw new Error("payback_with_debts");

  const borrowedIncome = () =>
    state.debts.some((debt) => debt.recordId === record.id && debt.kind === "borrowed");

  if (list === undefined) {
    if (existing.length > 0 && !existing.every((debt) => debtRecordKind(debt.kind) === record.kind)) {
      throw new Error("debts_need_spending");
    }
    const sum = existing.reduce((total, debt) => total + debt.amountSatang, 0);
    if (record.amountSatang < sum) throw new Error("debts_exceed_amount");
    if (record.kind === "income" && borrowedIncome()) record.countsAsIncome = true;
    return;
  }
  if (list.length > 0) {
    if (linksPayback) throw new Error("payback_with_debts");
    const paid = state.debtPayments
      .filter((payment) => payment.recordId === record.id)
      .reduce((sum, payment) => sum + payment.amountSatang, 0);
    if (paid > 0) throw new Error("payback_with_debts");
  }
  if (record.kind === "transfer" && list.length > 0) throw new Error("debts_need_spending");
  let sum = 0;
  for (const debt of list) {
    if ((debt.kind !== "lent" && debt.kind !== "reimbursement" && debt.kind !== "borrowed") || debt.amountSatang <= 0) {
      throw new Error("invalid_debt");
    }
    if (debtRecordKind(debt.kind) !== record.kind) throw new Error("debt_kind_mismatch");
    if (findPerson(state, debt.personId) === undefined) throw new Error("unknown_person");
    sum += debt.amountSatang;
  }
  if (sum > record.amountSatang) throw new Error("debts_exceed_amount");
  // Refuse before changing anything, as the engine's transaction would roll back.
  for (const inputDebt of list) {
    cleanPhotoPath(inputDebt.photoPath);
    const current = existing.find((debt) => debt.id === inputDebt.id);
    // A debt keeps its direction: its payments belong to a payback or a repayment.
    if (current !== undefined && debtRecordKind(current.kind) !== debtRecordKind(inputDebt.kind)) {
      throw new Error("debt_kind_mismatch");
    }
    if (current !== undefined && inputDebt.amountSatang < paidOf(state, current.id)) {
      throw new Error("debt_has_paybacks");
    }
  }
  for (const debt of existing) {
    const listed = list.some((inputDebt) => inputDebt.id === debt.id);
    if (!listed && paidOf(state, debt.id) > 0) throw new Error("debt_has_paybacks");
  }

  const keep = new Set<string>();
  for (const inputDebt of list) {
    // A listed debt takes the listed photo, absent counted as null.
    const photoPath = cleanPhotoPath(inputDebt.photoPath);
    const current =
      inputDebt.id === undefined
        ? undefined
        : existing.find((debt) => debt.id === inputDebt.id);
    if (current !== undefined) {
      current.personId = inputDebt.personId;
      current.kind = inputDebt.kind;
      current.amountSatang = inputDebt.amountSatang;
      current.photoPath = photoPath;
      keep.add(current.id);
    } else {
      const debt: DemoDebt = {
        id: `debt-demo-${state.nextId++}`,
        recordId: record.id,
        personId: inputDebt.personId,
        kind: inputDebt.kind,
        amountSatang: inputDebt.amountSatang,
        forgivenAt: null,
        photoPath,
        createdAt: demoStamp(now),
      };
      state.debts.push(debt);
      keep.add(debt.id);
    }
  }
  for (const debt of existing) {
    if (keep.has(debt.id)) continue;
    if (paidOf(state, debt.id) > 0) throw new Error("debt_has_paybacks");
    state.debts = state.debts.filter((candidate) => candidate.id !== debt.id);
  }
  if (record.kind === "income" && borrowedIncome()) record.countsAsIncome = true;
}

/** Every open debt of one Person, oldest first, with what is still owed. */
export function openDebtsForPerson(state: DemoState, personId: string): DemoDebt[] {
  return state.debts
    .filter((debt) => debt.personId === personId && debt.forgivenAt === null)
    .filter((debt) => outstandingOf(state, debt) > 0)
    .sort(fifo(state));
}

/** The Person's open debts in one direction, oldest first (ADR 0015). */
export function openDebtsForPersonIn(
  state: DemoState,
  personId: string,
  direction: DebtDirection,
): DemoDebt[] {
  return openDebtsForPerson(state, personId).filter(
    (debt) => debtDirection(debt.kind) === direction,
  );
}

export function writePayments(
  state: DemoState,
  recordId: string,
  allocations: readonly { debtId: string; amountSatang: number }[],
  now: Date,
): void {
  for (const allocation of allocations) {
    if (allocation.amountSatang <= 0) continue;
    state.debtPayments.push({
      id: `payment-demo-${state.nextId++}`,
      debtId: allocation.debtId,
      recordId,
      amountSatang: allocation.amountSatang,
      createdAt: demoStamp(now),
    });
  }
}

function clearPayments(state: DemoState, recordId: string): void {
  state.debtPayments = state.debtPayments.filter((payment) => payment.recordId !== recordId);
}

/** Drops the payments that no longer fit the record's kind (ADR 0015). */
function deletePaymentsThatNoLongerFit(
  state: DemoState,
  recordId: string,
  recordKind: string,
): void {
  const stale = new Set<string>();
  for (const payment of state.debtPayments) {
    if (payment.recordId !== recordId) continue;
    const debt = state.debts.find((candidate) => candidate.id === payment.debtId);
    const direction = debt === undefined ? null : debtDirection(debt.kind);
    const fits =
      recordKind === "income"
        ? direction === "owedToYou"
        : recordKind === "spending"
          ? direction === "youOwe"
          : false;
    if (!fits) stale.add(payment.id);
  }
  if (stale.size > 0) {
    state.debtPayments = state.debtPayments.filter((payment) => !stale.has(payment.id));
  }
}

/** Drops the newest payments until their sum fits `amountSatang`, newest debt first. */
function trimPayments(state: DemoState, recordId: string, amountSatang: number): void {
  const payments = state.debtPayments.filter((payment) => payment.recordId === recordId);
  const key = (payment: (typeof payments)[number]) => {
    const debt = state.debts.find((candidate) => candidate.id === payment.debtId);
    return {
      date: debt === undefined ? "" : localDateOf(state, debt.recordId),
      created: debt?.createdAt ?? "",
    };
  };
  payments.sort((a, b) => {
    const ka = key(a);
    const kb = key(b);
    return kb.date.localeCompare(ka.date) || kb.created.localeCompare(ka.created) ||
      b.createdAt.localeCompare(a.createdAt);
  });
  let sum = payments.reduce((total, payment) => total + payment.amountSatang, 0);
  for (const payment of payments) {
    if (sum <= amountSatang) break;
    if (sum - payment.amountSatang >= amountSatang) {
      state.debtPayments = state.debtPayments.filter((candidate) => candidate.id !== payment.id);
      sum -= payment.amountSatang;
    } else {
      payment.amountSatang -= sum - amountSatang;
      sum = amountSatang;
    }
  }
}

/** Applies `input.payback` to a record that was just written. */
export function applyPayback(
  state: DemoState,
  record: RecordItem,
  input: RecordInput,
  now: Date,
): void {
  const link = input.payback;
  if (link === undefined) {
    // A record keeps only payments that fit its kind; a changed kind drops the rest.
    deletePaymentsThatNoLongerFit(state, record.id, record.kind);
    // When the amount drops below the payments' sum, the newest are trimmed first.
    if (record.kind === "income" || record.kind === "spending") {
      const paid = state.debtPayments
        .filter((payment) => payment.recordId === record.id)
        .reduce((sum, payment) => sum + payment.amountSatang, 0);
      if (paid > record.amountSatang) trimPayments(state, record.id, record.amountSatang);
    }
    return;
  }
  if (link.personId === null) {
    clearPayments(state, record.id);
    return;
  }
  // A transfer is neither a payback nor a repayment.
  if (record.kind === "transfer") throw new Error("payback_needs_income");
  if (findPerson(state, link.personId) === undefined) throw new Error("unknown_person");
  if (record.kind === "income") record.countsAsIncome = false;
  clearPayments(state, record.id);
  const direction: DebtDirection = record.kind === "income" ? "owedToYou" : "youOwe";
  const open = openDebtsForPersonIn(state, link.personId, direction).map((debt) => ({
    id: debt.id,
    outstandingSatang: outstandingOf(state, debt),
  }));
  writePayments(state, record.id, allocatePayback(open, record.amountSatang), now);
}

/**
 * Writes one debt payment record into a slot with exactly the given payments, the way the
 * wallet's balance check and `pay_back` do, and returns it.
 */
function writeDebtRecord(
  state: DemoState,
  personId: string,
  kind: "income" | "spending",
  amountSatang: number,
  payments: readonly { debtId: string; amountSatang: number }[],
  accountId: string | null,
  pocketId: string | null,
  localDate: string,
  now: Date,
): RecordItem {
  const person = findPerson(state, personId);
  if (person === undefined) throw new Error("unknown_person");
  const hhmm = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  const record: RecordItem = {
    id: `rec-demo-${state.nextId++}`,
    kind,
    amountSatang,
    currency: "THB",
    localDate,
    localTime: hhmm,
    accountId,
    categoryId: null,
    payeeRaw: person.name,
    note: "Paid back",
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
    pocketId,
    toAccountId: null,
    toPocketId: null,
    // An income payback does not count as income; a spending repayment always does.
    countsAsIncome: kind === "spending",
  };
  state.records.push(record);
  state.records.sort((a, b) =>
    a.localDate === b.localDate
      ? (b.localTime ?? "").localeCompare(a.localTime ?? "")
      : b.localDate.localeCompare(a.localDate),
  );
  writePayments(state, record.id, payments, now);
  return record;
}

/** Writes an income record that pays back debts owed to the Person (ADR 0013). */
export function writePaybackRecord(
  state: DemoState,
  personId: string,
  amountSatang: number,
  payments: readonly { debtId: string; amountSatang: number }[],
  accountId: string | null,
  pocketId: string | null,
  localDate: string,
  now: Date,
): RecordItem {
  return writeDebtRecord(
    state, personId, "income", amountSatang, payments, accountId, pocketId, localDate, now,
  );
}

/** Writes a spending record that repays the Person's borrowed debts (ADR 0015). */
export function writeRepaymentRecord(
  state: DemoState,
  personId: string,
  amountSatang: number,
  payments: readonly { debtId: string; amountSatang: number }[],
  accountId: string | null,
  pocketId: string | null,
  localDate: string,
  now: Date,
): RecordItem {
  return writeDebtRecord(
    state, personId, "spending", amountSatang, payments, accountId, pocketId, localDate, now,
  );
}

/** The people who owe money, most owed first, as the pickers list them. */
export function peopleList(state: DemoState): PersonItem[] {
  return state.people
    .filter((person) => !person.archived)
    .map((person) => personItem(state, person))
    .sort((a, b) => b.openSatang - a.openSatang || a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
}

/**
 * The Person to suggest for a new owed row (ADR 0019): the payee's most recent debt, else
 * the most recent debt of all. Archived people are not suggested.
 */
export function suggestDebtPerson(state: DemoState, payee: string | null): string | null {
  const wanted = (payee ?? "").trim().toLowerCase();
  const rows = state.debts
    .map((debt) => ({
      debt,
      person: findPerson(state, debt.personId),
      record: state.records.find((candidate) => candidate.id === debt.recordId),
    }))
    .filter((row) => row.person !== undefined && !row.person.archived)
    .sort(
      (a, b) =>
        b.debt.createdAt.localeCompare(a.debt.createdAt) || b.debt.id.localeCompare(a.debt.id),
    );
  if (wanted !== "") {
    const match = rows.find(
      (row) => (row.record?.payeeRaw ?? "").trim().toLowerCase() === wanted,
    );
    if (match !== undefined) return match.debt.personId;
  }
  return rows[0]?.debt.personId ?? null;
}

/** Saves a Person, reusing one by contact key or name when no id is given. */
export function savePerson(
  state: DemoState,
  input: PersonInput,
  now: Date,
): PersonItem {
  const name = input.name.trim();
  const charCount = [...name].length;
  if (charCount === 0 || charCount > 60) throw new Error("invalid_name");
  const contactKey = input.contactKey?.trim() === "" ? null : (input.contactKey ?? null);
  const phone = cleanPhone(input.phone);
  const note = cleanNote(input.note);
  const photoPath = cleanPhotoPath(input.photoPath);

  if (input.id !== undefined && input.id !== "") {
    const person = findPerson(state, input.id);
    if (person === undefined) throw new Error("unknown_person");
    person.name = name;
    // A rename without a contact key keeps the person's link to their contact.
    person.contactKey = contactKey ?? person.contactKey;
    // With an id the input replaces all three; absent counts as null.
    person.phone = phone;
    person.note = note;
    person.photoPath = photoPath;
    return personItem(state, person);
  }
  if (contactKey !== null) {
    const byKey = state.people.find(
      (person) => !person.archived && person.contactKey === contactKey,
    );
    if (byKey !== undefined) {
      byKey.name = name;
      // A reused Person keeps their values and only gains the ones they lack.
      byKey.phone = byKey.phone ?? phone;
      byKey.note = byKey.note ?? note;
      byKey.photoPath = byKey.photoPath ?? photoPath;
      return personItem(state, byKey);
    }
  }
  const byName = state.people.find(
    (person) => !person.archived && person.name.toLowerCase() === name.toLowerCase(),
  );
  if (byName !== undefined) {
    byName.contactKey = contactKey ?? byName.contactKey;
    byName.phone = byName.phone ?? phone;
    byName.note = byName.note ?? note;
    byName.photoPath = byName.photoPath ?? photoPath;
    return personItem(state, byName);
  }
  const person: DemoPerson = {
    id: `person-demo-${state.nextId++}`,
    name,
    contactKey,
    phone,
    note,
    photoPath,
    archived: false,
    createdAt: demoStamp(now),
  };
  state.people.push(person);
  return personItem(state, person);
}

function personItem(state: DemoState, person: DemoPerson): PersonItem {
  const debts = state.debts.filter((debt) => debt.personId === person.id);
  const open = debts.filter(
    (debt) =>
      debt.forgivenAt === null &&
      outstandingOf(state, debt) > 0 &&
      debtDirection(debt.kind) === "owedToYou",
  );
  const youOwe = debts.filter(
    (debt) =>
      debt.forgivenAt === null &&
      outstandingOf(state, debt) > 0 &&
      debtDirection(debt.kind) === "youOwe",
  );
  const latest = [...debts].sort(createdOrder).at(-1);
  return {
    id: person.id,
    name: person.name,
    contactKey: person.contactKey,
    phone: person.phone,
    note: person.note,
    photoPath: person.photoPath,
    archived: person.archived,
    openSatang: open.reduce((sum, debt) => sum + outstandingOf(state, debt), 0),
    openCount: open.length,
    youOweSatang: youOwe.reduce((sum, debt) => sum + outstandingOf(state, debt), 0),
    youOweCount: youOwe.length,
    lastKind: latest?.kind ?? null,
  };
}

/** Hides a Person from the pickers, refused while they still owe something either way. */
export function archivePerson(state: DemoState, id: string): void {
  const person = findPerson(state, id);
  if (person === undefined) throw new Error("unknown_person");
  const open = state.debts.some(
    (debt) => debt.personId === id && debt.forgivenAt === null && outstandingOf(state, debt) > 0,
  );
  if (open) throw new Error("person_has_open_debts");
  person.archived = true;
}

/** The debts the Debts screen lists: "open" oldest first, "all" newest record first. */
export function debtsList(state: DemoState, status: string): DebtItem[] {
  const rows = state.debts.filter(
    (debt) =>
      status === "all" ||
      (debt.forgivenAt === null && outstandingOf(state, debt) > 0),
  );
  if (status === "all") {
    rows.sort((a, b) => localDateOf(state, b.recordId).localeCompare(localDateOf(state, a.recordId)));
  } else {
    rows.sort(fifo(state));
  }
  return rows.map((debt) => debtItem(state, debt));
}

/** The budget amount Home and the budget views count for this record. */
export function demoBudgetAmount(state: DemoState, record: RecordItem): number {
  return budgetAmountSatang({
    kind: record.kind,
    amountSatang: record.amountSatang,
    countsAsIncome: record.countsAsIncome,
    nonBudgetSatang: attachDebts(state, record).nonBudgetSatang,
  });
}

export type { DebtDirection, DebtInput, DebtKind };
