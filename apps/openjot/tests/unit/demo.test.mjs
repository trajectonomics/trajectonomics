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
    { recordId: unknown.id, categoryId: "cat_food", confidence: 0.9, dots: 3 },
  ]);
  // A record that already has a category is never guessed at.
  assert.deepEqual(runCommand(state, "suggest_categories", { recordIds: [known.id] }, now), []);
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
