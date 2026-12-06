// The Demo's in-memory people and debts (ADR 0013, ADR 0015, ADR 0019): the seeded loans,
// what a record carries, the rules a save is held to, FIFO allocation and the list orders.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildInitialState, localDate } from "../../src/lib/demo/data.ts";
import {
  applyDebts,
  applyPayback,
  archivePerson,
  attachDebts,
  attachRecords,
  cleanNote,
  cleanPhone,
  cleanPhotoPath,
  debtItem,
  debtsList,
  demoBudgetAmount,
  findPerson,
  nonBudgetOf,
  openDebtsForPerson,
  openDebtsForPersonIn,
  outstandingOf,
  paidOf,
  peopleList,
  recordDebts,
  recordPayback,
  savePerson,
  suggestDebtPerson,
  writePaybackRecord,
  writePayments,
  writeRepaymentRecord,
} from "../../src/lib/demo/debts.ts";

const NOW = new Date(2026, 2, 18, 12);
const TODAY = localDate(NOW);

function demoState() {
  return buildInitialState(NOW, "en", "1.10.0");
}

let recordSeq = 0;
function record(overrides = {}) {
  recordSeq += 1;
  return {
    id: `rec-debt-test-${recordSeq}`,
    kind: "spending",
    amountSatang: 10_000,
    currency: "THB",
    localDate: TODAY,
    localTime: "12:00",
    accountId: "kbank",
    categoryId: "cat_food",
    payeeRaw: "Test",
    note: null,
    source: "manual",
    parseStatus: "ok",
    isReviewed: true,
    recurringRuleId: null,
    tagIds: [],
    slipRef: null,
    slipQrRaw: null,
    slipOcrText: null,
    slipImagePath: null,
    createdAt: `${TODAY}T05:00:00`,
    pocketId: null,
    toAccountId: null,
    toPocketId: null,
    countsAsIncome: true,
    ...overrides,
  };
}

function input(overrides = {}) {
  return {
    kind: "spending",
    amountSatang: 10_000,
    localDate: TODAY,
    tagIds: [],
    ...overrides,
  };
}

function addPerson(state, id, overrides = {}) {
  state.people.push({
    id,
    name: id,
    contactKey: null,
    phone: null,
    note: null,
    photoPath: null,
    archived: false,
    createdAt: `${TODAY}T00:00:00`,
    ...overrides,
  });
}

function addDebt(state, id, overrides = {}) {
  state.debts.push({
    id,
    recordId: state.records[0].id,
    personId: "person-ann",
    kind: "lent",
    amountSatang: 10_000,
    forgivenAt: null,
    photoPath: null,
    createdAt: `${TODAY}T00:00:00`,
    ...overrides,
  });
}

test("the seeded people and loans are what the Debts screen opens with", () => {
  const state = demoState();
  assert.deepEqual(
    state.people.map((person) => person.name),
    ["Ann", "Office"],
  );
  assert.equal(findPerson(state, "person-ann").name, "Ann");
  assert.equal(findPerson(state, "nope"), undefined);

  assert.equal(paidOf(state, "debt-lunch-ann"), 4_700);
  assert.equal(paidOf(state, "debt-dinner-ann"), 0);
  assert.equal(outstandingOf(state, state.debts.find((row) => row.id === "debt-lunch-ann")), 0);
  assert.equal(
    outstandingOf(state, state.debts.find((row) => row.id === "debt-dinner-ann")),
    20_000,
  );
  const lunch = state.debts.find((row) => row.id === "debt-lunch-ann");
  // While a debt is open its whole amount is outside the budget.
  assert.equal(nonBudgetOf(state, lunch), 4_700);
  lunch.forgivenAt = "2026-03-10T00:00:00";
  assert.equal(outstandingOf(state, lunch), 0);
  // Letting it go leaves the part already paid outside the budget.
  assert.equal(nonBudgetOf(state, lunch), 4_700);
});

test("a record lists its debts oldest first, with what each still owes", () => {
  const state = demoState();
  const debts = recordDebts(state, "rec-0-7");
  assert.equal(debts.length, 1);
  assert.deepEqual(debts[0], {
    id: "debt-dinner-ann",
    personId: "person-ann",
    personName: "Ann",
    kind: "lent",
    amountSatang: 20_000,
    paidSatang: 0,
    outstandingSatang: 20_000,
    nonBudgetSatang: 20_000,
    status: "open",
    photoPath: null,
  });

  // A debt whose person was removed from the state shows no name rather than failing.
  state.people = state.people.filter((person) => person.id !== "person-ann");
  assert.equal(recordDebts(state, "rec-0-7")[0].personName, "");
});

test("a payback record names the person and the amount it allocated", () => {
  const state = demoState();
  assert.deepEqual(recordPayback(state, "rec-demo-payback-lunch"), {
    personId: "person-ann",
    personName: "Ann",
    allocatedSatang: 4_700,
  });
  assert.equal(recordPayback(state, "rec-0-7"), null);
});

test("attaching a record adds its debts and keeps a hand-marked record wholly out of budget", () => {
  const state = demoState();
  const spending = state.records.find((row) => row.id === "rec-0-7");
  const attached = attachDebts(state, spending);
  assert.equal(attached.debts.length, 1);
  assert.equal(attached.nonBudgetSatang, 20_000);

  const marked = attachDebts(state, { ...spending, outOfBudget: true });
  assert.equal(marked.nonBudgetSatang, marked.amountSatang);

  const payback = state.records.find((row) => row.id === "rec-demo-payback-lunch");
  const paybackAttached = attachDebts(state, payback);
  assert.equal(paybackAttached.payback.personId, "person-ann");
  // A payback on money lent is not a non-budget part.
  assert.equal(paybackAttached.nonBudgetSatang, 0);

  const records = attachRecords(state, [spending, payback]);
  assert.equal(records.length, 2);
  assert.equal(records[0].debts.length, 1);
});

test("a repayment's non-budget part counts its payments on borrowed debts", () => {
  const state = demoState();
  addDebt(state, "debt-borrowed", {
    kind: "borrowed",
    amountSatang: 30_000,
    recordId: "rec-0-7",
    createdAt: "2026-03-05T12:30:01.000Z",
  });
  const repayment = state.records.find((row) => row.id === "rec-demo-payback-lunch");
  state.debtPayments.push({
    id: "payment-borrowed",
    debtId: "debt-borrowed",
    recordId: repayment.id,
    amountSatang: 7_000,
    createdAt: "2026-03-03T11:30:01.000Z",
  });
  assert.equal(attachDebts(state, repayment).nonBudgetSatang, 7_000);
  // An unknown debt behind a payment contributes nothing.
  state.debtPayments.push({
    id: "payment-unknown",
    debtId: "nope",
    recordId: repayment.id,
    amountSatang: 500,
    createdAt: "2026-03-03T11:30:02.000Z",
  });
  assert.equal(attachDebts(state, repayment).nonBudgetSatang, 7_000);
});

test("a debt item carries its record, its person and its payments in order", () => {
  const state = demoState();
  const lunch = debtItem(state, state.debts.find((row) => row.id === "debt-lunch-ann"));
  assert.equal(lunch.personName, "Ann");
  assert.equal(lunch.record.localDate, "2026-03-02");
  assert.equal(lunch.record.payeeRaw, "Skytrain");
  assert.equal(lunch.payments.length, 1);
  assert.equal(lunch.payments[0].localDate, "2026-03-03");
  assert.equal(lunch.outstandingSatang, 0);
  assert.equal(lunch.status, "paid");

  // A hand-added debt whose record and person are gone reads as blanks, not a crash.
  addDebt(state, "debt-orphan", { personId: "nope", recordId: "nope" });
  const orphan = debtItem(state, state.debts.find((row) => row.id === "debt-orphan"));
  assert.equal(orphan.personName, "");
  assert.equal(orphan.payments.length, 0);
  assert.equal(orphan.record.localDate, "");
});

test("phone, note and photo are trimmed, empty is null, and each has its rule", () => {
  assert.equal(cleanPhone(undefined), null);
  assert.equal(cleanPhone(null), null);
  assert.equal(cleanPhone("  "), null);
  assert.equal(cleanPhone(" 081-234-5678 "), "081-234-5678");
  assert.equal(cleanPhone("+66 (0) 81 234 5678"), "+66 (0) 81 234 5678");
  assert.throws(() => cleanPhone("call me"), /invalid_phone/);
  assert.throws(() => cleanPhone("1".repeat(33)), /invalid_phone/);
  assert.equal(cleanPhone("1".repeat(32)).length, 32);

  assert.equal(cleanNote(undefined), null);
  assert.equal(cleanNote("   "), null);
  assert.equal(cleanNote(" hello "), "hello");
  assert.throws(() => cleanNote("x".repeat(501)), /invalid_note/);
  assert.equal(cleanNote("x".repeat(500)).length, 500);

  assert.equal(cleanPhotoPath(undefined), null);
  assert.equal(cleanPhotoPath(""), null);
  assert.equal(cleanPhotoPath(" photos/a_b-1.jpg "), "photos/a_b-1.jpg");
  for (const path of ["photos/.jpg", "photos/a.png", "/photos/a.jpg", "photos/a/b.jpg", "photos/a b.jpg"]) {
    assert.throws(() => cleanPhotoPath(path), /invalid_photo/, path);
  }
  assert.throws(() => cleanPhotoPath(`photos/${"x".repeat(65)}.jpg`), /invalid_photo/);
});

test("a save replaces a record's debts, adding, updating and removing them", () => {
  const state = demoState();
  addPerson(state, "person-bob", { name: "Bob", createdAt: `${TODAY}T00:00:01.000Z` });
  const spending = state.records.find((row) => row.id === "rec-0-7");
  const base = input({
    id: spending.id,
    kind: "spending",
    amountSatang: 32_000,
    debts: [],
  });

  // A new debt gets a generated id and the record's id.
  applyDebts(state, spending, base, NOW);
  assert.equal(state.debts.filter((debt) => debt.recordId === spending.id).length, 0);
  const withNew = {
    ...base,
    debts: [{ personId: "person-bob", kind: "lent", amountSatang: 5_000 }],
  };
  applyDebts(state, spending, withNew, NOW);
  const added = state.debts.find((debt) => debt.recordId === spending.id);
  assert.equal(added.personId, "person-bob");
  assert.equal(added.amountSatang, 5_000);
  assert.equal(added.photoPath, null);
  assert.match(added.id, /^debt-demo-/);

  // Listing the same id changes its values and keeps its id.
  applyDebts(
    state,
    spending,
    { ...base, debts: [{ id: added.id, personId: "person-bob", kind: "reimbursement", amountSatang: 4_000, photoPath: "photos/a.jpg" }] },
    NOW,
  );
  assert.equal(state.debts.find((debt) => debt.id === added.id).amountSatang, 4_000);
  assert.equal(state.debts.find((debt) => debt.id === added.id).kind, "reimbursement");
  assert.equal(state.debts.find((debt) => debt.id === added.id).photoPath, "photos/a.jpg");

  // Two debts, then only one listed: the other goes.
  addDebt(state, "debt-extra", { recordId: spending.id, personId: "person-bob", amountSatang: 1_000 });
  applyDebts(state, spending, { ...base, debts: [{ id: added.id, personId: "person-bob", kind: "reimbursement", amountSatang: 4_000 }] }, NOW);
  assert.equal(state.debts.some((debt) => debt.id === "debt-extra"), false);
});

test("a save without a debt list keeps the record's debts and checks its amount", () => {
  const state = demoState();
  const spending = state.records.find((row) => row.id === "rec-0-7");
  applyDebts(state, spending, input({ id: spending.id, amountSatang: 32_000 }), NOW);
  assert.equal(state.debts.filter((debt) => debt.recordId === spending.id).length, 1);

  assert.throws(
    () => applyDebts(state, { ...spending, amountSatang: 1_000 }, input({ id: spending.id, amountSatang: 1_000 }), NOW),
    /debts_exceed_amount/,
  );
  // A record whose kind no longer matches its debts cannot keep them.
  assert.throws(
    () => applyDebts(state, { ...spending, kind: "income" }, input({ id: spending.id, kind: "income", amountSatang: 32_000 }), NOW),
    /debts_need_spending/,
  );
});

test("a borrowed income record is counted as income even with no debt list", () => {
  const state = demoState();
  const incomeRecord = record({ kind: "income", amountSatang: 10_000, countsAsIncome: false });
  state.records.push(incomeRecord);
  addDebt(state, "debt-borrowed-income", {
    recordId: incomeRecord.id,
    kind: "borrowed",
    amountSatang: 10_000,
  });
  applyDebts(state, incomeRecord, input({ id: incomeRecord.id, kind: "income", amountSatang: 10_000 }), NOW);
  assert.equal(incomeRecord.countsAsIncome, true);
});

test("a record is either a debt carrier or a payback, never both", () => {
  const state = demoState();
  const spending = state.records.find((row) => row.id === "rec-0-7");
  assert.throws(
    () =>
      applyDebts(
        state,
        spending,
        input({
          id: spending.id,
          debts: [{ personId: "person-ann", kind: "lent", amountSatang: 1_000 }],
          payback: { personId: "person-ann" },
        }),
        NOW,
      ),
    /payback_with_debts/,
  );
  assert.throws(
    () =>
      applyDebts(
        state,
        spending,
        input({
          id: spending.id,
          debts: [],
          payback: { personId: "person-ann" },
        }),
        NOW,
      ),
    /payback_with_debts/,
  );
  // A record that already has payments cannot take a new debt list.
  const payback = state.records.find((row) => row.id === "rec-demo-payback-lunch");
  assert.throws(
    () =>
      applyDebts(
        state,
        payback,
        input({
          id: payback.id,
          kind: "income",
          amountSatang: 4_700,
          debts: [{ personId: "person-ann", kind: "lent", amountSatang: 1_000 }],
        }),
        NOW,
      ),
    /payback_with_debts/,
  );
});

test("a debt list is refused with the Rust error string for each broken rule", () => {
  const state = demoState();
  const spending = state.records.find((row) => row.id === "rec-0-7");
  const base = input({ id: spending.id, amountSatang: 32_000 });
  const cases = [
    [{ personId: "person-ann", kind: "gift", amountSatang: 1_000 }, /invalid_debt/],
    [{ personId: "person-ann", kind: "lent", amountSatang: 0 }, /invalid_debt/],
    [{ personId: "person-ann", kind: "borrowed", amountSatang: 1_000 }, /debt_kind_mismatch/],
    [{ personId: "nope", kind: "lent", amountSatang: 1_000 }, /unknown_person/],
    [{ personId: "person-ann", kind: "lent", amountSatang: 40_000 }, /debts_exceed_amount/],
    [{ personId: "person-ann", kind: "lent", amountSatang: 1_000, photoPath: "bad" }, /invalid_photo/],
  ];
  for (const [debt, expected] of cases) {
    assert.throws(() => applyDebts(state, spending, { ...base, debts: [debt] }, NOW), expected, JSON.stringify(debt));
  }
  // A transfer carries no debts.
  assert.throws(
    () =>
      applyDebts(
        state,
        { ...spending, kind: "transfer" },
        input({ id: spending.id, kind: "transfer", debts: [{ personId: "person-ann", kind: "lent", amountSatang: 1_000 }] }),
        NOW,
      ),
    /debts_need_spending/,
  );
});

test("a listed debt cannot shrink below its payments or be dropped once paid", () => {
  const state = demoState();
  const lunch = state.records.find((row) => row.id === "rec-0-3");
  assert.throws(
    () =>
      applyDebts(
        state,
        lunch,
        input({
          id: lunch.id,
          amountSatang: 4_700,
          debts: [{ id: "debt-lunch-ann", personId: "person-ann", kind: "lent", amountSatang: 1_000 }],
        }),
        NOW,
      ),
    /debt_has_paybacks/,
  );
  assert.throws(
    () => applyDebts(state, lunch, input({ id: lunch.id, amountSatang: 4_700, debts: [] }), NOW),
    /debt_has_paybacks/,
  );
});

test("a debt keeps its direction even when the record's own kind still matches", () => {
  const state = demoState();
  const incomeRecord = record({ kind: "income", amountSatang: 10_000 });
  state.records.push(incomeRecord);
  // An inconsistent state: a borrowed debt (income) hangs off a spending record.
  addDebt(state, "debt-borrowed-odd", {
    recordId: "rec-0-7",
    kind: "borrowed",
    amountSatang: 10_000,
  });
  const spending = state.records.find((row) => row.id === "rec-0-7");
  assert.throws(
    () =>
      applyDebts(
        state,
        spending,
        input({
          id: spending.id,
          amountSatang: 32_000,
          debts: [{ id: "debt-borrowed-odd", personId: "person-ann", kind: "lent", amountSatang: 10_000 }],
        }),
        NOW,
      ),
    /debt_kind_mismatch/,
  );
});

test("open debts for a person are oldest first and split by direction", () => {
  const state = demoState();
  assert.deepEqual(
    openDebtsForPerson(state, "person-ann").map((debt) => debt.id),
    ["debt-dinner-ann"],
  );
  assert.deepEqual(
    openDebtsForPersonIn(state, "person-ann", "owedToYou").map((debt) => debt.id),
    ["debt-dinner-ann"],
  );
  assert.deepEqual(openDebtsForPersonIn(state, "person-ann", "youOwe"), []);
  assert.deepEqual(openDebtsForPerson(state, "nope"), []);
  // A reimbursement is money owed to you, like a loan.
  assert.deepEqual(
    openDebtsForPersonIn(state, "person-office", "owedToYou").map((debt) => debt.id),
    ["debt-taxi-office"],
  );
  assert.deepEqual(openDebtsForPersonIn(state, "person-office", "youOwe"), []);

  // Forgiveness and full payment remove a debt from the open list.
  state.debts.find((debt) => debt.id === "debt-dinner-ann").forgivenAt = "2026-03-10T00:00:00";
  assert.deepEqual(openDebtsForPerson(state, "person-ann"), []);
});

test("writePayments records only positive allocations", () => {
  const state = demoState();
  const before = state.debtPayments.length;
  writePayments(
    state,
    "rec-x",
    [
      { debtId: "debt-dinner-ann", amountSatang: 1_000 },
      { debtId: "debt-dinner-ann", amountSatang: 0 },
      { debtId: "debt-dinner-ann", amountSatang: -5 },
    ],
    NOW,
  );
  assert.equal(state.debtPayments.length, before + 1);
  assert.equal(state.debtPayments.at(-1).amountSatang, 1_000);
});

test("a payback link allocates the amount across the person's open debts", () => {
  const state = demoState();
  const incomeRecord = record({ kind: "income", amountSatang: 15_000, payeeRaw: "Ann" });
  state.records.push(incomeRecord);
  applyPayback(state, incomeRecord, input({ id: incomeRecord.id, kind: "income", payback: { personId: "person-ann" } }), NOW);
  assert.equal(incomeRecord.countsAsIncome, false);
  const payments = state.debtPayments.filter((payment) => payment.recordId === incomeRecord.id);
  assert.equal(payments.length, 1);
  assert.equal(payments[0].debtId, "debt-dinner-ann");
  assert.equal(payments[0].amountSatang, 15_000);
  assert.equal(outstandingOf(state, state.debts.find((debt) => debt.id === "debt-dinner-ann")), 5_000);
});

test("a repayment link pays the debts the person borrowed, not the ones they lent", () => {
  const state = demoState();
  addDebt(state, "debt-borrowed-ann", {
    kind: "borrowed",
    amountSatang: 12_000,
    recordId: "rec-0-7",
    createdAt: "2026-03-05T12:30:02.000Z",
  });
  const spending = record({ kind: "spending", amountSatang: 9_000, payeeRaw: "Ann" });
  state.records.push(spending);
  applyPayback(state, spending, input({ id: spending.id, kind: "spending", payback: { personId: "person-ann" } }), NOW);
  const payments = state.debtPayments.filter((payment) => payment.recordId === spending.id);
  assert.deepEqual(payments.map((payment) => [payment.debtId, payment.amountSatang]), [
    ["debt-borrowed-ann", 9_000],
  ]);
});

test("a payback link is refused for a transfer, an unknown person, or a cleared link", () => {
  const state = demoState();
  const transfer = record({ kind: "transfer", amountSatang: 5_000 });
  state.records.push(transfer);
  assert.throws(
    () => applyPayback(state, transfer, input({ id: transfer.id, kind: "transfer", payback: { personId: "person-ann" } }), NOW),
    /payback_needs_income/,
  );
  const incomeRecord = record({ kind: "income", amountSatang: 5_000 });
  state.records.push(incomeRecord);
  assert.throws(
    () => applyPayback(state, incomeRecord, input({ id: incomeRecord.id, kind: "income", payback: { personId: "nope" } }), NOW),
    /unknown_person/,
  );

  // Clearing the link drops payments already on the record.
  writePayments(state, incomeRecord.id, [{ debtId: "debt-dinner-ann", amountSatang: 1_000 }], NOW);
  assert.equal(state.debtPayments.some((payment) => payment.recordId === incomeRecord.id), true);
  applyPayback(state, incomeRecord, input({ id: incomeRecord.id, kind: "income", payback: { personId: null } }), NOW);
  assert.equal(state.debtPayments.some((payment) => payment.recordId === incomeRecord.id), false);
});

test("a changed record kind drops the payments that no longer fit", () => {
  const state = demoState();
  const payback = state.records.find((row) => row.id === "rec-demo-payback-lunch");
  const spendingPayback = { ...payback, kind: "spending" };
  applyPayback(state, spendingPayback, input({ id: payback.id, kind: "spending" }), NOW);
  assert.equal(state.debtPayments.some((payment) => payment.recordId === payback.id), false);
});

test("a repayment changed to a transfer drops all of its payments", () => {
  const state = demoState();
  addDebt(state, "debt-borrowed-ann", { kind: "borrowed", amountSatang: 5_000, recordId: "rec-0-7" });
  const repayment = record({ kind: "spending", amountSatang: 5_000 });
  state.records.push(repayment);
  writePayments(state, repayment.id, [{ debtId: "debt-borrowed-ann", amountSatang: 5_000 }], NOW);
  applyPayback(state, { ...repayment, kind: "transfer" }, input({ id: repayment.id, kind: "transfer" }), NOW);
  assert.equal(state.debtPayments.some((payment) => payment.recordId === repayment.id), false);
});

test("shrinking a record trims its newest payments first, fully then partially", () => {
  const state = demoState();
  state.records = [];
  addPerson(state, "person-bob", { name: "Bob" });
  const first = record({ id: "rec-first", localDate: "2026-03-01", amountSatang: 10_000 });
  const second = record({ id: "rec-second", localDate: "2026-03-02", amountSatang: 10_000 });
  state.records.push(first, second);
  addDebt(state, "debt-first", {
    recordId: first.id,
    personId: "person-bob",
    amountSatang: 10_000,
    createdAt: "2026-03-01T00:00:00",
  });
  addDebt(state, "debt-second", {
    recordId: second.id,
    personId: "person-bob",
    amountSatang: 10_000,
    createdAt: "2026-03-02T00:00:00",
  });
  const income = record({ kind: "income", amountSatang: 20_000 });
  state.records.push(income);
  writePayments(
    state,
    income.id,
    [
      { debtId: "debt-first", amountSatang: 6_000 },
      { debtId: "debt-second", amountSatang: 8_000 },
    ],
    NOW,
  );

  // 14,000 of payments on a record now worth 9,000: the newest payment (8,000) is cut
  // back to 3,000, and the older 6,000 stays, so the sum is exactly 9,000.
  applyPayback(state, { ...income, amountSatang: 9_000 }, input({ id: income.id, kind: "income" }), NOW);
  let left = state.debtPayments.filter((payment) => payment.recordId === income.id);
  assert.deepEqual(
    left.map((payment) => [payment.debtId, payment.amountSatang]),
    [
      ["debt-first", 6_000],
      ["debt-second", 3_000],
    ],
  );

  // 9,000 down to 4,000: the newest 3,000 goes and the older payment is cut to 4,000.
  applyPayback(state, { ...income, amountSatang: 4_000 }, input({ id: income.id, kind: "income" }), NOW);
  left = state.debtPayments.filter((payment) => payment.recordId === income.id);
  assert.deepEqual(
    left.map((payment) => [payment.debtId, payment.amountSatang]),
    [["debt-first", 4_000]],
  );
});

test("a payment whose debt is gone no longer fits and is dropped", () => {
  const state = demoState();
  state.records = [];
  const income = record({ kind: "income", amountSatang: 5_000 });
  state.records.push(income);
  state.debtPayments.push({
    id: "payment-orphan",
    debtId: "nope",
    recordId: income.id,
    amountSatang: 5_000,
    createdAt: `${TODAY}T01:00:00`,
  });
  applyPayback(state, { ...income, amountSatang: 1_000 }, input({ id: income.id, kind: "income" }), NOW);
  assert.equal(state.debtPayments.some((payment) => payment.id === "payment-orphan"), false);
});

test("the two write helpers make the record their kind and count it correctly", () => {
  const state = demoState();
  const payback = writePaybackRecord(state, "person-ann", 2_000, [{ debtId: "debt-dinner-ann", amountSatang: 2_000 }], "kbank", null, TODAY, NOW);
  assert.equal(payback.kind, "income");
  assert.equal(payback.countsAsIncome, false);
  assert.equal(payback.payeeRaw, "Ann");
  assert.equal(state.debtPayments.some((payment) => payment.recordId === payback.id), true);

  addDebt(state, "debt-borrowed-write", { kind: "borrowed", amountSatang: 3_000, recordId: "rec-0-7" });
  const repayment = writeRepaymentRecord(state, "person-ann", 3_000, [{ debtId: "debt-borrowed-write", amountSatang: 3_000 }], "kbank", "pocket-kbank-savings", TODAY, NOW);
  assert.equal(repayment.kind, "spending");
  assert.equal(repayment.countsAsIncome, true);
  assert.equal(repayment.pocketId, "pocket-kbank-savings");

  assert.throws(() => writePaybackRecord(state, "nope", 1_000, [], "kbank", null, TODAY, NOW), /unknown_person/);
  assert.throws(() => writeRepaymentRecord(state, "nope", 1_000, [], "kbank", null, TODAY, NOW), /unknown_person/);
});

test("the people list shows who owes the most first and hides archived people", () => {
  const state = demoState();
  const list = peopleList(state);
  assert.deepEqual(list.map((person) => person.name), ["Office", "Ann"]);
  const office = list[0];
  assert.equal(office.openSatang, 150_000);
  assert.equal(office.openCount, 1);
  assert.equal(office.youOweSatang, 0);
  assert.equal(office.lastKind, "reimbursement");
  // Ann's lunch is paid, the dinner is still open.
  assert.equal(list[1].openSatang, 20_000);
  assert.equal(list[1].openCount, 1);

  addPerson(state, "person-zero", { name: "Zero", archived: false });
  state.people.find((person) => person.name === "Zero").archived = true;
  assert.equal(peopleList(state).some((person) => person.name === "Zero"), false);
});

test("a person who owes money both ways shows both totals", () => {
  const state = demoState();
  addDebt(state, "debt-borrowed-ann", { kind: "borrowed", amountSatang: 8_000, recordId: "rec-0-7" });
  const ann = peopleList(state).find((person) => person.name === "Ann");
  assert.equal(ann.youOweSatang, 8_000);
  assert.equal(ann.youOweCount, 1);
  assert.equal(ann.openSatang, 20_000);
});

test("the suggested person follows the payee's recent debt, else the most recent of all", () => {
  const state = demoState();
  // The taxi record's payee is Noodle House, whose debt is Office's.
  assert.equal(suggestDebtPerson(state, "Noodle House"), "person-office");
  assert.equal(suggestDebtPerson(state, "  noodle house  "), "person-office");
  assert.equal(suggestDebtPerson(state, "Hot Pot Dinner"), "person-ann");
  // No payee, or one with no debt, falls back to the most recently written debt.
  assert.equal(suggestDebtPerson(state, null), "person-office");
  assert.equal(suggestDebtPerson(state, "Unknown Shop"), "person-office");
  assert.equal(suggestDebtPerson(state, ""), "person-office");

  // An archived person is never suggested.
  state.people.find((person) => person.id === "person-office").archived = true;
  assert.equal(suggestDebtPerson(state, "Noodle House"), "person-ann");
});

test("a new person is created only when neither the contact key nor the name matches", () => {
  const state = demoState();
  const created = savePerson(state, { name: "  Bob  ", phone: " 0812 ", note: " hi ", photoPath: "photos/b.jpg" }, NOW);
  assert.equal(created.name, "Bob");
  assert.equal(created.phone, "0812");
  assert.equal(created.note, "hi");
  assert.equal(created.photoPath, "photos/b.jpg");
  assert.match(created.id, /^person-demo-/);
  assert.equal(findPerson(state, created.id).name, "Bob");
  assert.equal(created.openSatang, 0);
  assert.equal(created.lastKind, null);

  // The same name in another case reuses the person and fills only what they lack.
  const reused = savePerson(state, { name: "bob", phone: "9999", note: "new" }, NOW);
  assert.equal(reused.id, created.id);
  assert.equal(reused.phone, "0812");
  assert.equal(reused.note, "hi");

  // A contact key wins over a different name.
  addPerson(state, "person-carol", {
    name: "Carol",
    contactKey: "carol@example.com",
    phone: "1111",
    createdAt: `${TODAY}T00:00:02`,
  });
  const byKey = savePerson(state, { name: "Caroline", contactKey: "carol@example.com", phone: "2222" }, NOW);
  assert.equal(byKey.id, "person-carol");
  assert.equal(byKey.name, "Caroline");
  assert.equal(byKey.phone, "1111");
  // An archived person is not reused by name or key.
  state.people.find((person) => person.id === "person-carol").archived = true;
  const afterArchive = savePerson(state, { name: "Caroline" }, NOW);
  assert.match(afterArchive.id, /^person-demo-/);
});

test("saving with an id replaces all three contact values, and a rename may keep the key", () => {
  const state = demoState();
  const ann = savePerson(state, { id: "person-ann", name: "Ann B", phone: "0812", note: "n", photoPath: "photos/a.jpg" }, NOW);
  assert.equal(ann.name, "Ann B");
  assert.equal(ann.phone, "0812");
  assert.equal(ann.note, "n");
  assert.equal(ann.photoPath, "photos/a.jpg");
  // Absent counts as null.
  const cleared = savePerson(state, { id: "person-ann", name: "Ann C" }, NOW);
  assert.equal(cleared.phone, null);
  assert.equal(cleared.note, null);
  assert.equal(cleared.photoPath, null);

  addPerson(state, "person-keyed", { name: "Keyed", contactKey: "key" });
  const renamed = savePerson(state, { id: "person-keyed", name: "Renamed" }, NOW);
  assert.equal(renamed.contactKey, "key");
  const newKey = savePerson(state, { id: "person-keyed", name: "Renamed", contactKey: "other" }, NOW);
  assert.equal(newKey.contactKey, "other");

  assert.throws(() => savePerson(state, { id: "nope", name: "X" }, NOW), /unknown_person/);
  assert.throws(() => savePerson(state, { name: "" }, NOW), /invalid_name/);
  assert.throws(() => savePerson(state, { name: "x".repeat(61) }, NOW), /invalid_name/);
  assert.throws(() => savePerson(state, { name: "X", phone: "abc" }, NOW), /invalid_phone/);
  assert.throws(() => savePerson(state, { name: "X", note: "x".repeat(501) }, NOW), /invalid_note/);
  assert.throws(() => savePerson(state, { name: "X", photoPath: "bad" }, NOW), /invalid_photo/);
});

test("a person may be archived only once nothing is open either way", () => {
  const state = demoState();
  assert.throws(() => archivePerson(state, "person-ann"), /person_has_open_debts/);
  assert.throws(() => archivePerson(state, "nope"), /unknown_person/);
  // The office debt is forgiven, so the person is free to hide.
  state.debts.find((debt) => debt.id === "debt-taxi-office").forgivenAt = "2026-03-10T00:00:00";
  archivePerson(state, "person-office");
  assert.equal(findPerson(state, "person-office").archived, true);
});

test("the debts list opens oldest first and lists everything newest record first", () => {
  const state = demoState();
  const open = debtsList(state, "open");
  assert.deepEqual(open.map((debt) => debt.id), [
    "debt-lunch-ann",
    "debt-dinner-ann",
    "debt-taxi-office",
  ].filter((id) => id !== "debt-lunch-ann"));
  assert.equal(open.some((debt) => debt.id === "debt-lunch-ann"), false);

  const all = debtsList(state, "all");
  assert.equal(all.length, 3);
  assert.equal(all[0].id, "debt-taxi-office");
  assert.equal(all.at(-1).id, "debt-lunch-ann");
  // "all" keeps a forgiven debt; "open" drops it.
  state.debts.find((debt) => debt.id === "debt-dinner-ann").forgivenAt = "2026-03-10T00:00:00";
  assert.equal(debtsList(state, "all").some((debt) => debt.id === "debt-dinner-ann"), true);
  assert.equal(debtsList(state, "open").some((debt) => debt.id === "debt-dinner-ann"), false);
});

test("the budget amount counts a record's non-budget part", () => {
  const state = demoState();
  const dinner = state.records.find((row) => row.id === "rec-0-7");
  assert.equal(demoBudgetAmount(state, dinner), 32_000 - 20_000);
  const marked = { ...dinner, outOfBudget: true };
  assert.equal(demoBudgetAmount(state, marked), 0);
});
