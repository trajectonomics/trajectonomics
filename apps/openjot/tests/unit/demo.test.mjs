import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { candidateOf, HANDLED_COMMANDS, runCommand, scanSlipsOf } from "../../src/lib/demo/commands.ts";
import { buildInitialState, localDate } from "../../src/lib/demo/data.ts";

const API = fileURLToPath(new URL("../../src/lib/api.ts", import.meta.url));

/** Every command the app invokes, read from api.ts. */
function invokedCommands() {
  const source = readFileSync(API, "utf8");
  const names = [...source.matchAll(/invoke<[^>]*>\(\s*"([^"]+)"/g)].map((match) => match[1]);
  return [...new Set(names)].sort();
}

/** A Demo state at a fixed moment, so the totals in a test are stable. */
function demoState(now = new Date(2026, 2, 18, 12)) {
  return buildInitialState(now, "en", "1.7.0");
}

test("every command src/lib/api.ts invokes has a Demo handler", () => {
  const invoked = invokedCommands();
  assert.ok(invoked.length > 20, `api.ts names ${invoked.length} commands`);
  assert.deepEqual(invoked, [...HANDLED_COMMANDS].sort());
  for (const command of invoked) {
    try {
      runCommand(demoState(), command, {}, new Date(2026, 2, 18, 12));
    } catch (error) {
      assert.ok(
        !String(error).includes("no handler"),
        `${command} has a handler: ${String(error)}`,
      );
    }
  }
});

test("adding a record raises the period's totals, and deleting it puts them back", () => {
  const now = new Date(2026, 2, 18, 12);
  const state = demoState(now);
  const before = runCommand(state, "get_home_data", { periodOffset: 0 }, now);
  const saved = runCommand(
    state,
    "save_record",
    {
      input: {
        kind: "spending",
        amountSatang: 50000,
        localDate: localDate(now),
        localTime: "12:30",
        accountId: "kbank",
        categoryId: "cat_food",
        payeeRaw: "Demo lunch",
        note: null,
        tagIds: [],
      },
    },
    now,
  );
  assert.equal(saved.amountSatang, 50000);
  const after = runCommand(state, "get_home_data", { periodOffset: 0 }, now);
  assert.equal(after.totalSpendingSatang, before.totalSpendingSatang + 50000);
  assert.ok(after.dayGroups[0].records.some((record) => record.payeeRaw === "Demo lunch"));

  runCommand(state, "delete_record", { id: saved.id }, now);
  const restored = runCommand(state, "get_home_data", { periodOffset: 0 }, now);
  assert.equal(restored.totalSpendingSatang, before.totalSpendingSatang);
});

test("the Demo guesses a payee's usual category, and only for uncategorized records", () => {
  const now = new Date(2026, 2, 18, 12);
  const state = demoState(now);
  const input = {
    kind: "spending",
    amountSatang: 10000,
    localDate: localDate(now),
    accountId: "cash",
    payeeRaw: "Noodle Stall",
    tagIds: [],
  };
  for (let n = 0; n < 3; n += 1) {
    runCommand(state, "save_record", { input: { ...input, categoryId: "cat_food" } }, now);
  }
  const known = runCommand(state, "save_record", { input: { ...input, categoryId: "cat_food" } }, now);
  const unknown = runCommand(state, "save_record", { input: { ...input, categoryId: null } }, now);

  assert.deepEqual(runCommand(state, "suggest_categories", { recordIds: [unknown.id] }, now), [
    {
      recordId: unknown.id,
      categoryId: "cat_food",
      confidence: 0.9,
      dots: 3,
      basis: "brand",
    },
  ]);
  // A record that already has a category is never guessed at.
  assert.deepEqual(runCommand(state, "suggest_categories", { recordIds: [known.id] }, now), []);
});

test("the seeded Demo month shows at least two category guesses", () => {
  // The 18th keeps the month's later rows out; the 1st squeezes the whole template onto
  // today. Both are real Demo states, and both must still show the feature.
  for (const now of [new Date(2026, 2, 18, 12), new Date(2026, 2, 1, 9)]) {
    const state = demoState(now);
    const home = runCommand(state, "get_home_data", { periodOffset: 0 }, now);
    const records = home.dayGroups.flatMap((group) => group.records);
    const uncategorized = records
      .filter((record) => record.kind === "spending" && record.categoryId === null)
      .map((record) => record.id);

    const suggestions = runCommand(state, "suggest_categories", { recordIds: uncategorized }, now);
    assert.ok(suggestions.length >= 2, `${localDate(now)} has ${suggestions.length} guesses`);
    for (const suggestion of suggestions) {
      assert.ok(uncategorized.includes(suggestion.recordId));
      assert.ok(["rule", "brand", "pattern"].includes(suggestion.basis));
      assert.ok(suggestion.dots >= 1 && suggestion.dots <= 3);
      assert.ok(
        state.categories.some((category) => category.id === suggestion.categoryId && !category.archived),
      );
    }
  }
});

test("a scan imports the new slips the first time and reports them as duplicates afterwards", () => {
  const now = new Date(2026, 2, 18, 12);
  const state = demoState(now);
  const before = runCommand(state, "get_home_data", { periodOffset: 0 }, now);
  const candidates = scanSlipsOf(state).map((slip) => candidateOf(slip, false));

  const first = runCommand(state, "import_slip_candidates", { candidates }, now);
  assert.deepEqual(
    { scanned: first.scanned, imported: first.imported, duplicates: first.duplicates },
    { scanned: 3, imported: 3, duplicates: 0 },
  );
  const after = runCommand(state, "get_home_data", { periodOffset: 0 }, now);
  assert.equal(after.totalSpendingSatang, before.totalSpendingSatang + 18500 + 4700 + 31250);

  const second = runCommand(state, "import_slip_candidates", { candidates }, now);
  assert.deepEqual(
    { scanned: second.scanned, imported: second.imported, duplicates: second.duplicates },
    { scanned: 3, imported: 0, duplicates: 3 },
  );
  const unchanged = runCommand(state, "get_home_data", { periodOffset: 0 }, now);
  assert.equal(unchanged.totalSpendingSatang, after.totalSpendingSatang);
});

test("the Demo offers the old slip re-read and applies only the ticked records", () => {
  const now = new Date(2026, 2, 18, 12);
  const state = demoState(now);

  const [item] = runCommand(state, "slip_reread_preview", {}, now);
  const record = state.records.find((candidate) => candidate.id === item.recordId);
  assert.deepEqual(item, {
    recordId: "rec-demo-slip-reread",
    localDate: record.localDate,
    amountSatang: record.amountSatang,
    oldPayee: "COMPANY LIMITED HEAD",
    newPayee: "CP AXTRA PUBLIC COMPANY LIMITED HEAD",
    newNote: null,
  });

  // A second planned change the person leaves unticked.
  const other = state.records.find(
    (candidate) => candidate.id !== item.recordId && typeof candidate.payeeRaw === "string",
  );
  const otherPayee = other.payeeRaw;
  state.slipRereads.push({ recordId: other.id, payeeRaw: "A Longer Name", note: null });
  assert.equal(runCommand(state, "slip_reread_preview", {}, now).length, 2);

  assert.equal(runCommand(state, "slip_reread_apply", { recordIds: [item.recordId] }, now), 1);
  const after = runCommand(state, "get_home_data", { periodOffset: 0 }, now);
  const updated = after.dayGroups
    .flatMap((group) => group.records)
    .find((candidate) => candidate.id === "rec-demo-slip-reread");
  assert.equal(updated.payeeRaw, "CP AXTRA PUBLIC COMPANY LIMITED HEAD");
  assert.equal(other.payeeRaw, otherPayee);
  assert.equal(runCommand(state, "slip_reread_preview", {}, now).length, 0);
});

for (const now of [new Date(2026, 0, 1, 8), new Date(2026, 0, 31, 23)]) {
  test(`every seeded record and slip is dated on or before ${localDate(now)}`, () => {
    const state = demoState(now);
    const today = localDate(now);
    for (const record of state.records) {
      assert.ok(record.localDate <= today, `${record.id} is dated ${record.localDate}`);
    }
    for (const slip of state.scanSlips) {
      assert.ok(new Date(slip.dateAddedSec * 1000).getTime() <= now.getTime(), `${slip.mediaStoreId} is in the future`);
    }
    // The current period and the five before it all have records.
    for (let offset = 0; offset >= -5; offset -= 1) {
      const home = runCommand(state, "get_home_data", { periodOffset: offset }, now);
      assert.ok(home.dayGroups.length > 0, `offset ${offset} has records`);
    }
  });
}

for (const now of [new Date(2026, 0, 1, 8), new Date(2026, 1, 29, 12), new Date(2026, 0, 31, 23)]) {
  test(`the Demo opens on a Today group when now is ${localDate(now)}`, () => {
    const state = demoState(now);
    const home = runCommand(state, "get_home_data", { periodOffset: 0 }, now);
    assert.equal(home.dayGroups[0]?.dayOfWeek, "Today");
    assert.equal(home.dayGroups[0]?.localDate, localDate(now));
  });
}

test("the month-start-day setting moves the period the totals come from", () => {
  const now = new Date(2026, 2, 18, 12);
  const state = demoState(now);
  const monthly = runCommand(state, "get_home_data", { periodOffset: 0 }, now);
  assert.equal(monthly.period.startDate, "2026-03-01");
  runCommand(state, "update_settings", { settings: { ...state.settings, monthStartDay: 15 } }, now);
  const shifted = runCommand(state, "get_home_data", { periodOffset: 0 }, now);
  assert.equal(shifted.period.startDate, "2026-03-15");
  assert.equal(shifted.period.endDate, "2026-04-14");
});

test("the Demo's wallets start from the seeded checks and show an unset TrueMoney", () => {
  const now = new Date(2026, 2, 18, 12);
  const state = demoState(now);
  const payload = runCommand(state, "get_wallets", {}, now);
  const wallet = (id) => payload.wallets.find((candidate) => candidate.account.id === id);

  const kbank = wallet("kbank");
  assert.ok(kbank.balanceSatang !== null);
  assert.equal(kbank.isComplete, true);
  assert.deepEqual(kbank.pockets.map((pocket) => pocket.name), ["Savings", "Rent"]);
  assert.equal(kbank.pockets.find((pocket) => pocket.name === "Rent").balanceSatang, 0);

  const truemoney = wallet("truemoney");
  assert.equal(truemoney.balanceSatang, null);
  assert.equal(truemoney.isComplete, false);
  assert.equal(payload.unsetCount, 1);
  assert.equal(wallet("scb").balanceSatang !== null, true);
  // The enabled KTC card is listed; the other seven cards are still offered in Add wallet.
  assert.equal(payload.availableAccounts.some((account) => account.id === "card_ktc"), false);
  assert.equal(payload.availableAccounts.filter((account) => account.kind === "card").length, 7);
});

test("reconciling a wallet records the shortfall and lands on the actual balance", () => {
  const now = new Date(2026, 2, 18, 12);
  const state = demoState(now);
  const before = runCommand(state, "get_wallets", {}, now);
  const scb = before.wallets.find((wallet) => wallet.account.id === "scb");
  const actual = scb.balanceSatang - 12345;

  const after = runCommand(
    state,
    "reconcile_balance",
    {
      input: {
        accountId: "scb",
        pocketId: null,
        actualSatang: actual,
        localDate: localDate(now),
        resolution: {
          kind: "spending",
          categoryId: "cat_other_spend",
          countsAsIncome: true,
          counterpartAccountId: null,
          counterpartPocketId: null,
          note: null,
        },
      },
    },
    now,
  );
  assert.equal(after.wallets.find((wallet) => wallet.account.id === "scb").balanceSatang, actual);
  const record = state.records.find((candidate) => candidate.note === "Balance adjustment");
  assert.equal(record.amountSatang, 12345);
  assert.equal(record.kind, "spending");
});

test("a Demo income that is not income moves the wallet but not the month's income", () => {
  const now = new Date(2026, 2, 18, 12);
  const state = demoState(now);
  const before = runCommand(state, "get_home_data", { periodOffset: 0 }, now);
  const wallets = runCommand(state, "get_wallets", {}, now);
  const scb = wallets.wallets.find((wallet) => wallet.account.id === "scb");

  const after = runCommand(
    state,
    "reconcile_balance",
    {
      input: {
        accountId: "scb",
        pocketId: null,
        actualSatang: scb.balanceSatang + 10000,
        localDate: localDate(now),
        resolution: {
          kind: "income",
          categoryId: null,
          countsAsIncome: false,
          counterpartAccountId: null,
          counterpartPocketId: null,
          note: null,
        },
      },
    },
    now,
  );

  assert.equal(after.wallets.find((wallet) => wallet.account.id === "scb").balanceSatang, scb.balanceSatang + 10000);
  const home = runCommand(state, "get_home_data", { periodOffset: 0 }, now);
  assert.equal(home.totalIncomeSatang, before.totalIncomeSatang);
});

test("a Demo pocket starts empty and cannot be archived with money in it", () => {
  const now = new Date(2026, 2, 18, 12);
  const state = demoState(now);
  const pocket = runCommand(state, "create_pocket", { accountId: "scb", name: " Travel " }, now);
  assert.equal(pocket.name, "Travel");
  assert.equal(pocket.balanceSatang, 0);
  assert.throws(
    () => runCommand(state, "create_pocket", { accountId: "scb", name: "travel" }, now),
    /pocket_name_taken/,
  );

  runCommand(
    state,
    "reconcile_balance",
    {
      input: {
        accountId: "scb",
        pocketId: pocket.id,
        actualSatang: 50000,
        localDate: localDate(now),
        resolution: {
          kind: "income",
          categoryId: null,
          countsAsIncome: true,
          counterpartAccountId: null,
          counterpartPocketId: null,
          note: null,
        },
      },
    },
    now,
  );
  assert.throws(() => runCommand(state, "archive_pocket", { id: pocket.id }, now), /pocket_not_empty/);

  runCommand(
    state,
    "reconcile_balance",
    {
      input: {
        accountId: "scb",
        pocketId: pocket.id,
        actualSatang: 0,
        localDate: localDate(now),
        resolution: {
          kind: "spending",
          categoryId: null,
          countsAsIncome: true,
          counterpartAccountId: null,
          counterpartPocketId: null,
          note: null,
        },
      },
    },
    now,
  );
  runCommand(state, "archive_pocket", { id: pocket.id }, now);
  const payload = runCommand(state, "get_wallets", {}, now);
  assert.ok(!payload.wallets.find((wallet) => wallet.account.id === "scb").pockets.some((row) => row.id === pocket.id));
});

test("a category and its budget are really added, and the budget counts the spending", () => {
  const now = new Date(2026, 2, 18, 12);
  const state = demoState(now);
  const category = runCommand(
    state,
    "create_category",
    { input: { nameEn: "Hobbies", nameTh: "งานอดิเรก", kind: "spending", icon: "gift", color: "#a855f7" } },
    now,
  );
  runCommand(state, "upsert_budget", {
    input: { scopeType: "category", scopeId: category.id, periodType: "monthly", limitSatang: 100000, alertThresholdPct: 80 },
  }, now);
  runCommand(state, "save_record", {
    input: {
      kind: "spending",
      amountSatang: 25000,
      localDate: localDate(now),
      accountId: "cash",
      categoryId: category.id,
      payeeRaw: "Yarn",
      tagIds: [],
    },
  }, now);
  const budgets = runCommand(state, "get_budgets", { periodOffset: 0 }, now);
  const hobbies = budgets.find((budget) => budget.scopeId === category.id);
  assert.equal(hobbies.spentSatang, 25000);
  assert.equal(hobbies.scopeLabel, "Hobbies");
});

test("a Demo transfer with no source account keeps its null account on edit", () => {
  const now = new Date(2026, 2, 18, 12);
  const state = demoState(now);
  const input = {
    kind: "transfer",
    amountSatang: 2000,
    localDate: localDate(now),
    localTime: null,
    accountId: null,
    categoryId: null,
    payeeRaw: null,
    note: null,
    tagIds: [],
    toAccountId: "kbank",
    toPocketId: null,
  };

  const saved = runCommand(state, "save_record", { input }, now);
  assert.equal(saved.accountId, null);
  const edited = runCommand(state, "save_record", { input: { ...input, id: saved.id, amountSatang: 3000 } }, now);
  assert.equal(edited.accountId, null);
  assert.equal(edited.amountSatang, 3000);

  const outside = runCommand(
    state,
    "save_record",
    { input: { ...input, accountId: null, toAccountId: null } },
    now,
  );
  assert.equal(outside.accountId, null);
  assert.equal(outside.toAccountId, null);

  assert.throws(
    () =>
      runCommand(
        state,
        "save_record",
        { input: { ...input, accountId: "kbank", toAccountId: "kbank" } },
        now,
      ),
    /transfer_same_slot/,
  );
});

test("a Demo recurring rule posts its pocket, target and income flag", () => {
  const now = new Date(2026, 2, 18, 12);
  const state = demoState(now);
  const pocket = runCommand(state, "create_pocket", { accountId: "scb", name: "Trip" }, now);
  const transfer = runCommand(
    state,
    "save_record",
    {
      input: {
        kind: "transfer",
        amountSatang: 10000,
        localDate: localDate(now),
        accountId: "scb",
        pocketId: null,
        toAccountId: "scb",
        toPocketId: pocket.id,
        tagIds: [],
        recurringFrequency: "monthly",
      },
    },
    now,
  );
  const payback = runCommand(
    state,
    "save_record",
    {
      input: {
        kind: "income",
        amountSatang: 5000,
        localDate: localDate(now),
        accountId: "scb",
        countsAsIncome: false,
        tagIds: [],
        recurringFrequency: "monthly",
      },
    },
    now,
  );
  for (const rule of state.recurringRules) {
    if (rule.id !== transfer.recurringRuleId && rule.id !== payback.recurringRuleId) {
      rule.nextDue = "2099-01-01";
    }
  }

  const later = new Date(2026, 3, 18, 12);
  assert.equal(runCommand(state, "post_due_recurring_records", {}, later), 2);
  const postedTransfer = state.records.find(
    (record) => record.recurringRuleId === transfer.recurringRuleId && record.source === "recurring",
  );
  assert.equal(postedTransfer.pocketId, null);
  assert.equal(postedTransfer.toAccountId, "scb");
  assert.equal(postedTransfer.toPocketId, pocket.id);
  const postedPayback = state.records.find(
    (record) => record.recurringRuleId === payback.recurringRuleId && record.source === "recurring",
  );
  assert.equal(postedPayback.countsAsIncome, false);

  // The source records already moved 100 into the pocket and 50 in as a payback; the
  // posted transfer moves another 100 between the wallet's own slots and adds nothing.
  const after = runCommand(state, "get_wallets", {}, later);
  const scb = after.wallets.find((wallet) => wallet.account.id === "scb");
  assert.equal(scb.pockets.find((row) => row.id === pocket.id).balanceSatang, 20000);
});

test("a Demo card statement line does not move a bank wallet", () => {
  const now = new Date(2026, 2, 18, 12);
  const state = demoState(now);
  const before = runCommand(state, "get_wallets", {}, now);
  const kbankBefore = before.wallets.find((wallet) => wallet.account.id === "kbank").balanceSatang;
  state.records.push({
    id: "statement-line",
    kind: "spending",
    amountSatang: 10000,
    currency: "THB",
    localDate: localDate(now),
    localTime: "10:00",
    accountId: "kbank",
    categoryId: "cat_food",
    payeeRaw: "Statement line",
    note: null,
    source: "pdf_statement",
    parseStatus: "ok",
    isReviewed: true,
    recurringRuleId: null,
    tagIds: [],
    slipRef: null,
    slipQrRaw: null,
    slipOcrText: null,
    slipImagePath: null,
    createdAt: now.toISOString(),
    pocketId: null,
    toAccountId: null,
    toPocketId: null,
    countsAsIncome: true,
  });

  const after = runCommand(state, "get_wallets", {}, now);
  assert.equal(
    after.wallets.find((wallet) => wallet.account.id === "kbank").balanceSatang,
    kbankBefore,
  );
});

test("a Demo record dated tomorrow counts on its day, not before", () => {
  const now = new Date(2026, 2, 18, 12);
  const state = demoState(now);
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const before = runCommand(state, "get_wallets", {}, now);
  const kbankBefore = before.wallets.find((wallet) => wallet.account.id === "kbank").balanceSatang;

  runCommand(
    state,
    "save_record",
    {
      input: {
        kind: "spending",
        amountSatang: 10000,
        localDate: localDate(tomorrow),
        accountId: "kbank",
        categoryId: "cat_food",
        tagIds: [],
      },
    },
    now,
  );

  const sameDay = runCommand(state, "get_wallets", {}, now);
  assert.equal(
    sameDay.wallets.find((wallet) => wallet.account.id === "kbank").balanceSatang,
    kbankBefore,
  );
  const nextDay = runCommand(state, "get_wallets", {}, tomorrow);
  assert.equal(
    nextDay.wallets.find((wallet) => wallet.account.id === "kbank").balanceSatang,
    kbankBefore - 10000,
  );
});

test("Demo timestamps keep a balance check ahead of the spending after it", () => {
  const now = new Date(2026, 2, 18, 15, 30);
  const state = demoState(now);
  const pocket = runCommand(state, "create_pocket", { accountId: "scb", name: "Purse" }, now);
  const totalBefore = runCommand(state, "get_wallets", {}, now).totalAssetsSatang;

  runCommand(
    state,
    "save_record",
    {
      input: {
        kind: "transfer",
        amountSatang: 10000,
        localDate: localDate(now),
        accountId: "scb",
        pocketId: null,
        toAccountId: "scb",
        toPocketId: pocket.id,
        tagIds: [],
      },
    },
    now,
  );
  const totalAfterTransfer = runCommand(state, "get_wallets", {}, now).totalAssetsSatang;
  assert.equal(totalAfterTransfer, totalBefore);

  const scb = runCommand(state, "get_wallets", {}, now).wallets.find(
    (wallet) => wallet.account.id === "scb",
  );
  const checked = runCommand(
    state,
    "reconcile_balance",
    {
      input: {
        accountId: "scb",
        pocketId: null,
        actualSatang: scb.main.balanceSatang,
        localDate: localDate(now),
        resolution: null,
      },
    },
    now,
  );
  const afterCheck = checked.wallets.find((wallet) => wallet.account.id === "scb").balanceSatang;

  runCommand(
    state,
    "save_record",
    {
      input: {
        kind: "spending",
        amountSatang: 10000,
        localDate: localDate(now),
        accountId: "scb",
        categoryId: "cat_food",
        tagIds: [],
      },
    },
    now,
  );
  const afterSpend = runCommand(state, "get_wallets", {}, now).wallets.find(
    (wallet) => wallet.account.id === "scb",
  ).balanceSatang;
  assert.equal(afterSpend, afterCheck - 10000);
});

test("a disabled Demo wallet comes back with its checked balance when enabled", () => {
  const now = new Date(2026, 2, 18, 12);
  const state = demoState(now);
  const before = runCommand(state, "get_wallets", {}, now);
  const scb = before.wallets.find((wallet) => wallet.account.id === "scb");

  runCommand(state, "toggle_account_enabled", { id: "scb", enabled: false }, now);
  const hidden = runCommand(state, "get_wallets", {}, now);
  assert.equal(hidden.wallets.some((wallet) => wallet.account.id === "scb"), false);
  assert.ok(hidden.availableAccounts.some((account) => account.id === "scb"));

  runCommand(state, "toggle_account_enabled", { id: "scb", enabled: true }, now);
  const again = runCommand(state, "get_wallets", {}, now);
  assert.equal(
    again.wallets.find((wallet) => wallet.account.id === "scb").balanceSatang,
    scb.balanceSatang,
  );
});

test("a split bill is left out of the summary until the non-budget tick is on", () => {
  const now = new Date(2026, 2, 18, 12);
  const state = demoState(now);
  const ann = runCommand(state, "save_person", { input: { name: "Ann" } }, now);
  const before = {
    off: runCommand(state, "get_summary_data", { periodOffset: 0, kind: "spending" }, now),
    on: runCommand(
      state,
      "get_summary_data",
      { periodOffset: 0, kind: "spending", includeNonBudget: true },
      now,
    ),
  };

  const saved = runCommand(
    state,
    "save_record",
    {
      input: {
        kind: "spending",
        amountSatang: 120000,
        localDate: localDate(now),
        accountId: "kbank",
        categoryId: "cat_food",
        payeeRaw: "Demo dinner",
        tagIds: ["tag_trip"],
        debts: [{ personId: ann.id, kind: "lent", amountSatang: 80000 }],
      },
    },
    now,
  );
  assert.equal(saved.nonBudgetSatang, 80000);
  assert.equal(saved.debts.length, 1);

  const after = {
    off: runCommand(state, "get_summary_data", { periodOffset: 0, kind: "spending" }, now),
    on: runCommand(
      state,
      "get_summary_data",
      { periodOffset: 0, kind: "spending", includeNonBudget: true },
      now,
    ),
  };
  assert.equal(after.off.spendingSatang - before.off.spendingSatang, 40000);
  assert.equal(after.on.spendingSatang - before.on.spendingSatang, 120000);
  // The whole amount stays under its own category; the owed part rides along as its
  // outside-budget amount (ADR 0019).
  const foodBefore = before.on.byCategory.find((row) => row.categoryId === "cat_food");
  const food = after.on.byCategory.find((row) => row.categoryId === "cat_food");
  assert.equal(food.amountSatang - (foodBefore?.amountSatang ?? 0), 120000);
  assert.equal((food.nonBudgetSatang ?? 0) - (foodBefore?.nonBudgetSatang ?? 0), 80000);
  assert.equal(food.nonBudget, false);

  const home = runCommand(state, "get_home_data", { periodOffset: 0 }, now);
  assert.ok(home.openDebtCount >= 1);
  assert.ok(home.openDebtSatang >= 80000);

  const people = runCommand(state, "list_people", {}, now);
  assert.ok(people.some((person) => person.name === "Ann"));
});

test("the Demo refuses a payback that spends more than the balance found", () => {
  const now = new Date(2026, 2, 18, 12);
  const state = demoState(now);
  const kbank = runCommand(state, "get_wallets", {}, now).wallets.find(
    (wallet) => wallet.account.id === "kbank",
  );
  const debt = runCommand(state, "list_debts", { status: "open" }, now)[0];
  assert.throws(
    () =>
      runCommand(
        state,
        "reconcile_balance",
        {
          input: {
            accountId: "kbank",
            pocketId: null,
            actualSatang: kbank.main.balanceSatang,
            localDate: localDate(now),
            resolution: null,
            paybacks: [{ debtId: debt.id, amountSatang: debt.outstandingSatang }],
          },
        },
        now,
      ),
    /invalid_payback|paybacks_exceed_difference/,
  );
});

test("the Demo leaves a borrowed part out of income until the tick", () => {
  const now = new Date(2026, 2, 18, 12);
  const state = demoState(now);
  const ann = runCommand(state, "save_person", { input: { name: "Ann" } }, now);
  const beforeOff = runCommand(state, "get_summary_data", { periodOffset: 0, kind: "income" }, now);
  const beforeOn = runCommand(
    state,
    "get_summary_data",
    { periodOffset: 0, kind: "income", includeNonBudget: true },
    now,
  );

  const saved = runCommand(
    state,
    "save_record",
    {
      input: {
        kind: "income",
        amountSatang: 100000,
        localDate: localDate(now),
        accountId: "kbank",
        categoryId: "cat_salary",
        payeeRaw: "Borrowed money",
        tagIds: [],
        countsAsIncome: false,
        debts: [{ personId: ann.id, kind: "borrowed", amountSatang: 60000 }],
      },
    },
    now,
  );
  assert.equal(saved.countsAsIncome, true);
  assert.equal(saved.nonBudgetSatang, 60000);
  assert.equal(saved.debts[0].kind, "borrowed");

  const off = runCommand(state, "get_summary_data", { periodOffset: 0, kind: "income" }, now);
  const on = runCommand(
    state,
    "get_summary_data",
    { periodOffset: 0, kind: "income", includeNonBudget: true },
    now,
  );
  assert.equal(off.incomeSatang - beforeOff.incomeSatang, 40000);
  assert.equal(on.incomeSatang - beforeOn.incomeSatang, 100000);
  const salaryBefore = beforeOn.byCategory.find((row) => row.categoryId === "cat_salary");
  const salary = on.byCategory.find((row) => row.categoryId === "cat_salary");
  assert.equal(salary.amountSatang - (salaryBefore?.amountSatang ?? 0), 100000);
  assert.equal((salary.nonBudgetSatang ?? 0) - (salaryBefore?.nonBudgetSatang ?? 0), 60000);
  assert.equal(salary.nonBudget, false);

  const home = runCommand(state, "get_home_data", { periodOffset: 0 }, now);
  assert.ok(home.oweDebtSatang >= 60000);
  assert.ok(home.oweDebtCount >= 1);
});

test("the Demo allocates a spending payback over borrowed debts and shows it under Paid back", () => {
  const now = new Date(2026, 2, 18, 12);
  const state = demoState(now);
  const ann = runCommand(state, "save_person", { input: { name: "Ann" } }, now);
  const older = runCommand(
    state,
    "save_record",
    {
      input: {
        kind: "income",
        amountSatang: 30000,
        localDate: "2026-03-14",
        accountId: "kbank",
        categoryId: "cat_salary",
        tagIds: [],
        debts: [{ personId: ann.id, kind: "borrowed", amountSatang: 30000 }],
      },
    },
    now,
  );
  const newer = runCommand(
    state,
    "save_record",
    {
      input: {
        kind: "income",
        amountSatang: 50000,
        localDate: "2026-03-16",
        accountId: "kbank",
        categoryId: "cat_salary",
        tagIds: [],
        debts: [{ personId: ann.id, kind: "borrowed", amountSatang: 50000 }],
      },
    },
    now,
  );
  const before = runCommand(state, "get_summary_data", { periodOffset: 0, kind: "spending" }, now);

  const repayment = runCommand(
    state,
    "save_record",
    {
      input: {
        kind: "spending",
        amountSatang: 60000,
        localDate: localDate(now),
        accountId: "kbank",
        categoryId: null,
        payeeRaw: "Ann",
        tagIds: [],
        payback: { personId: ann.id },
      },
    },
    now,
  );
  assert.equal(repayment.nonBudgetSatang, 60000);
  assert.equal(repayment.payback.personName, "Ann");
  assert.equal(repayment.payback.allocatedSatang, 60000);

  const debts = runCommand(state, "list_debts", { status: "all" }, now);
  assert.equal(debts.find((debt) => debt.id === older.debts[0].id).paidSatang, 30000);
  assert.equal(debts.find((debt) => debt.id === newer.debts[0].id).paidSatang, 30000);

  const off = runCommand(state, "get_summary_data", { periodOffset: 0, kind: "spending" }, now);
  assert.equal(off.spendingSatang, before.spendingSatang, "the paid part is not spending");
  const on = runCommand(
    state,
    "get_summary_data",
    { periodOffset: 0, kind: "spending", includeNonBudget: true },
    now,
  );
  // A repayment with no category stays under Uncategorized, with its paid part outside.
  const paidBack = on.byCategory.find((row) => row.categoryId === null);
  assert.ok(paidBack.amountSatang >= 60000);
  assert.ok((paidBack.nonBudgetSatang ?? 0) >= 60000);
  assert.equal(paidBack.nonBudget, false);
});

test("the Demo's pay_back with direction youOwe writes a spending record", () => {
  const now = new Date(2026, 2, 18, 12);
  const state = demoState(now);
  const ann = runCommand(state, "save_person", { input: { name: "Ann" } }, now);
  const borrowed = runCommand(
    state,
    "save_record",
    {
      input: {
        kind: "income",
        amountSatang: 40000,
        localDate: "2026-03-15",
        accountId: "kbank",
        categoryId: "cat_salary",
        tagIds: [],
        debts: [{ personId: ann.id, kind: "borrowed", amountSatang: 40000 }],
      },
    },
    now,
  );
  const record = runCommand(
    state,
    "pay_back",
    {
      input: {
        personId: ann.id,
        amountSatang: 40000,
        accountId: "kbank",
        localDate: localDate(now),
        direction: "youOwe",
      },
    },
    now,
  );
  assert.equal(record.kind, "spending");
  assert.equal(record.categoryId, null);
  assert.equal(record.payeeRaw, "Ann");
  assert.equal(record.note, "Paid back");
  assert.equal(record.countsAsIncome, true);
  assert.equal(record.payback.allocatedSatang, 40000);

  const debt = runCommand(state, "list_debts", { status: "all" }, now).find(
    (candidate) => candidate.id === borrowed.debts[0].id,
  );
  assert.equal(debt.status, "paid");
  assert.equal(debt.direction, "youOwe");
});

test("the Demo refuses a debt of the wrong kind, a double link and mixed directions", () => {
  const now = new Date(2026, 2, 18, 12);
  const state = demoState(now);
  const ann = runCommand(state, "save_person", { input: { name: "Ann" } }, now);
  const record = (input) =>
    runCommand(state, "save_record", { input: { localDate: localDate(now), accountId: "kbank", tagIds: [], ...input } }, now);

  assert.throws(
    () => record({
      kind: "income", amountSatang: 10000, categoryId: "cat_salary",
      debts: [{ personId: ann.id, kind: "lent", amountSatang: 5000 }],
    }),
    /debt_kind_mismatch/,
  );
  assert.throws(
    () => record({
      kind: "spending", amountSatang: 10000, categoryId: "cat_food",
      debts: [{ personId: ann.id, kind: "borrowed", amountSatang: 5000 }],
    }),
    /debt_kind_mismatch/,
  );
  assert.throws(
    () => record({
      kind: "spending", amountSatang: 10000, categoryId: "cat_food",
      debts: [{ personId: ann.id, kind: "lent", amountSatang: 5000 }],
      payback: { personId: ann.id },
    }),
    /payback_with_debts/,
  );
  // A debt keeps its direction: re-saving as income cannot turn a lent debt into a borrowed one.
  const lentRecord = record({
    kind: "spending", amountSatang: 10000, categoryId: "cat_food",
    debts: [{ personId: ann.id, kind: "lent", amountSatang: 5000 }],
  });
  assert.throws(
    () => record({
      id: lentRecord.id, kind: "income", amountSatang: 10000, categoryId: "cat_salary",
      debts: [{ id: lentRecord.debts[0].id, personId: ann.id, kind: "borrowed", amountSatang: 5000 }],
    }),
    /debt_kind_mismatch/,
  );
  assert.throws(
    () => record({
      kind: "transfer", amountSatang: 10000, toAccountId: "scb",
      payback: { personId: ann.id },
    }),
    /payback_needs_income/,
  );

  const lent = record({
    kind: "spending", amountSatang: 20000, categoryId: "cat_food",
    debts: [{ personId: ann.id, kind: "lent", amountSatang: 10000 }],
  });
  const borrowed = record({
    kind: "income", amountSatang: 20000, categoryId: "cat_salary",
    debts: [{ personId: ann.id, kind: "borrowed", amountSatang: 10000 }],
  });
  assert.throws(
    () => runCommand(state, "pay_back", { input: {
      personId: ann.id,
      amountSatang: 20000,
      localDate: localDate(now),
      debtIds: [lent.debts[0].id, borrowed.debts[0].id],
    } }, now),
    /invalid_payback/,
  );
  // A direction the input names must agree with the listed debts.
  assert.throws(
    () => runCommand(state, "pay_back", { input: {
      personId: ann.id,
      amountSatang: 5000,
      localDate: localDate(now),
      debtIds: [lent.debts[0].id],
      direction: "youOwe",
    } }, now),
    /invalid_payback/,
  );

  // A payback record cannot gain debts.
  const paid = runCommand(state, "pay_back", { input: {
    personId: ann.id, amountSatang: 10000, localDate: localDate(now), debtIds: [lent.debts[0].id],
  } }, now);
  assert.throws(
    () => runCommand(state, "save_record", { input: {
      id: paid.id,
      kind: "spending",
      amountSatang: 20000,
      localDate: localDate(now),
      accountId: "kbank",
      tagIds: [],
      debts: [{ personId: ann.id, kind: "lent", amountSatang: 5000 }],
    } }, now),
    /payback_with_debts/,
  );
});

test("the Demo's balance check settles a shortfall against borrowed debts", () => {
  const now = new Date(2026, 2, 18, 12);
  const state = demoState(now);
  const ann = runCommand(state, "save_person", { input: { name: "Ann" } }, now);
  const borrowed = runCommand(
    state,
    "save_record",
    {
      input: {
        kind: "income",
        amountSatang: 40000,
        localDate: "2026-03-15",
        accountId: "kbank",
        categoryId: "cat_salary",
        tagIds: [],
        debts: [{ personId: ann.id, kind: "borrowed", amountSatang: 40000 }],
      },
    },
    now,
  );
  const before = runCommand(state, "get_wallets", {}, now).wallets.find(
    (wallet) => wallet.account.id === "kbank",
  ).main.balanceSatang;

  runCommand(
    state,
    "reconcile_balance",
    {
      input: {
        accountId: "kbank",
        pocketId: null,
        actualSatang: before - 40000,
        localDate: localDate(now),
        resolution: null,
        paybacks: [{ debtId: borrowed.debts[0].id, amountSatang: 40000 }],
      },
    },
    now,
  );
  const after = runCommand(state, "get_wallets", {}, now).wallets.find(
    (wallet) => wallet.account.id === "kbank",
  ).main.balanceSatang;
  assert.equal(after, before - 40000);
  const repayment = state.records.find((r) => r.kind === "spending" && r.note === "Paid back");
  assert.ok(repayment, "one repayment record");
  assert.equal(repayment.categoryId, null);
  assert.equal(repayment.payeeRaw, "Ann");
  const debt = runCommand(state, "list_debts", { status: "all" }, now).find(
    (candidate) => candidate.id === borrowed.debts[0].id,
  );
  assert.equal(debt.status, "paid");
});

test("the Demo stores a person's phone, note and photo, with validation", () => {
  const now = new Date(2026, 2, 18, 12);
  const state = demoState(now);
  const saved = runCommand(state, "save_person", { input: {
    name: "Ben",
    phone: "+66 81-234 5678",
    note: "Scholarship friend",
    photoPath: "photos/ben_1.jpg",
  } }, now);
  assert.equal(saved.phone, "+66 81-234 5678");
  assert.equal(saved.note, "Scholarship friend");
  assert.equal(saved.photoPath, "photos/ben_1.jpg");
  assert.equal(saved.youOweSatang, 0);
  assert.equal(saved.youOweCount, 0);

  assert.throws(
    () => runCommand(state, "save_person", { input: { name: "Ben", phone: "call me" } }, now),
    /invalid_phone/,
  );
  assert.throws(
    () => runCommand(state, "save_person", { input: { name: "Ben", phone: "1".repeat(33) } }, now),
    /invalid_phone/,
  );
  assert.throws(
    () => runCommand(state, "save_person", { input: { name: "Ben", note: "x".repeat(501) } }, now),
    /invalid_note/,
  );
  for (const photoPath of ["../x.jpg", "photos/x.png", "/data/x.jpg"]) {
    assert.throws(
      () => runCommand(state, "save_person", { input: { name: "Ben", photoPath } }, now),
      /invalid_photo/,
    );
  }

  // With an id the input replaces all three; absent counts as null.
  const cleared = runCommand(state, "save_person", { input: { id: saved.id, name: "Ben" } }, now);
  assert.equal(cleared.phone, null);
  assert.equal(cleared.note, null);
  assert.equal(cleared.photoPath, null);

  // A reused Person keeps their values and only gains the ones they lack.
  const first = runCommand(state, "save_person", { input: {
    name: "Office", phone: "0812 345 678", note: "Work",
  } }, now);
  const again = runCommand(state, "save_person", { input: {
    name: "office", photoPath: "photos/office_1.jpg",
  } }, now);
  assert.equal(again.id, first.id);
  assert.equal(again.phone, "0812 345 678");
  assert.equal(again.note, "Work");
  assert.equal(again.photoPath, "photos/office_1.jpg");

  // Borrowed debts raise youOwe, never open, and still block archiving.
  runCommand(state, "save_record", { input: {
    kind: "income", amountSatang: 30000, localDate: localDate(now), accountId: "kbank",
    categoryId: "cat_salary", tagIds: [],
    debts: [{ personId: saved.id, kind: "borrowed", amountSatang: 30000 }],
  } }, now);
  const benItem = runCommand(state, "list_people", {}, now).find((p) => p.id === saved.id);
  assert.equal(benItem.openSatang, 0);
  assert.equal(benItem.openCount, 0);
  assert.equal(benItem.youOweSatang, 30000);
  assert.equal(benItem.youOweCount, 1);
  assert.throws(() => runCommand(state, "archive_person", { id: saved.id }, now), /person_has_open_debts/);
});

test("the Demo lists every photo path in use, sorted and unique", () => {
  const now = new Date(2026, 2, 18, 12);
  const state = demoState(now);
  const ann = runCommand(state, "save_person", { input: {
    name: "Ann", photoPath: "photos/ann_1.jpg",
  } }, now);
  runCommand(state, "save_record", { input: {
    kind: "spending", amountSatang: 60000, localDate: localDate(now), accountId: "kbank",
    categoryId: "cat_food", tagIds: [],
    debts: [{ personId: ann.id, kind: "lent", amountSatang: 20000, photoPath: "photos/bill_2.jpg" }],
  } }, now);
  assert.deepEqual(runCommand(state, "photo_paths_in_use", {}, now), [
    "photos/ann_1.jpg",
    "photos/bill_2.jpg",
  ]);
});

test("the Demo scores a Sync password by its length and draws the fixed passphrase", () => {
  const state = demoState();
  const now = new Date(2026, 2, 18, 12);
  assert.deepEqual(runCommand(state, "sync_check_password", { password: "a".repeat(11) }, now), {
    length: 11,
    score: 1,
    ok: false,
  });
  assert.deepEqual(runCommand(state, "sync_check_password", { password: "a".repeat(12) }, now), {
    length: 12,
    score: 4,
    ok: true,
  });
  // The length counts code points, so each emoji is one character.
  assert.deepEqual(runCommand(state, "sync_check_password", { password: "😀".repeat(12) }, now), {
    length: 12,
    score: 4,
    ok: true,
  });
  assert.equal(
    runCommand(state, "sync_generate_passphrase", {}, now),
    "lantern copper unveil drizzle mosaic tadpole",
  );
  assert.equal(runCommand(state, "sync_status", {}, now).applied, 0);
});

test("every Sync command that needs a relay or a Keystore rejects with the string demo, as Tauri does", () => {
  const state = demoState();
  const now = new Date(2026, 2, 18, 12);
  const commands = [
    "sync_turn_on",
    "sync_add_phone",
    "sync_unlock",
    "sync_now",
    "sync_decide_hold",
    "sync_turn_off",
    // A change to a space needs the relay too (docs/sync-screens.md, section 14).
    "sync_space_create",
    "sync_invite",
    "sync_join_space",
    "sync_admit",
    "sync_decline",
    "sync_accept",
    "sync_remove",
    "sync_leave",
    "sync_set_role",
    "sync_summaries",
  ];
  for (const command of commands) {
    // A thrown Error would reach the screens as `unknown`, so the value itself is checked.
    assert.throws(() => runCommand(state, command, {}, now), (error) => error === "demo", command);
  }
});

test("the Demo has no spaces to share: the sharing reads are empty lists", () => {
  const state = demoState();
  const now = new Date(2026, 2, 18, 12);
  for (const command of ["sync_spaces", "sync_requests", "sync_shared", "sync_members"]) {
    assert.deepEqual(runCommand(state, command, {}, now), [], command);
  }
});
