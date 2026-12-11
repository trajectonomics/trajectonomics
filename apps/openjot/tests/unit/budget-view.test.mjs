// The one budget switch Home and Summary share (#1490), and the migration from
// the two opposite-signed switches it replaces: Home's "Hide records not in
// budget" (`openjot_home_hide_nonbudget`) and Summary's "Include non-budget
// items" (`openjot_summary_non_budget`).
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  BUDGET_VIEW_KEY,
  DEFAULT_BUDGET_VIEW,
  LEGACY_HOME_HIDE_NONBUDGET_KEY,
  LEGACY_SUMMARY_NON_BUDGET_KEY,
  budgetViewFromLegacy,
  hidesNonBudget,
  includesNonBudget,
  loadBudgetView,
  saveBudgetView,
  toggledBudgetView,
} from "../../src/lib/budgetView.ts";

/** A Storage stand-in that keeps values in a Map, with the two methods the module uses. */
function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => {
      map.set(key, String(value));
    },
  };
}

const legacy = (hide, include) => {
  const initial = {};
  if (hide !== null) initial[LEGACY_HOME_HIDE_NONBUDGET_KEY] = hide;
  if (include !== null) initial[LEGACY_SUMMARY_NON_BUDGET_KEY] = include;
  return memoryStorage(initial);
};

test("the default is All spending, what Home showed before the switches merged", () => {
  assert.equal(DEFAULT_BUDGET_VIEW, "all");
  assert.equal(loadBudgetView(memoryStorage()), "all");
});

test("migration: Home hid outside-budget records, so the view is Budget view", () => {
  const storage = legacy("1", null);
  assert.equal(loadBudgetView(storage), "budget");
  // Written once under the new key; the old key is left untouched.
  assert.equal(storage.map.get(BUDGET_VIEW_KEY), "budget");
  assert.equal(storage.map.get(LEGACY_HOME_HIDE_NONBUDGET_KEY), "1");
});

test("migration: Summary left its include tick off, so the view is Budget view", () => {
  const storage = legacy(null, "0");
  assert.equal(loadBudgetView(storage), "budget");
  assert.equal(storage.map.get(BUDGET_VIEW_KEY), "budget");
  assert.equal(storage.map.get(LEGACY_SUMMARY_NON_BUDGET_KEY), "0");
});

test("migration: either old switch saying budget-only wins over the other", () => {
  assert.equal(loadBudgetView(legacy("1", "1")), "budget");
  assert.equal(loadBudgetView(legacy("0", "0")), "budget");
  assert.equal(loadBudgetView(legacy("1", "0")), "budget");
});

test("migration: both old switches permissive is All spending", () => {
  const storage = legacy("0", "1");
  assert.equal(loadBudgetView(storage), "all");
  assert.equal(storage.map.get(BUDGET_VIEW_KEY), "all");
});

test("migration: one permissive old switch and the other never touched is All spending", () => {
  assert.equal(loadBudgetView(legacy("0", null)), "all");
  assert.equal(loadBudgetView(legacy(null, "1")), "all");
});

test("migration: neither old switch ever touched keeps Home's old default", () => {
  const storage = legacy(null, null);
  assert.equal(loadBudgetView(storage), "all");
  assert.equal(storage.map.get(BUDGET_VIEW_KEY), "all");
});

test("the pure legacy reading follows the same rules", () => {
  assert.equal(budgetViewFromLegacy("1", null), "budget");
  assert.equal(budgetViewFromLegacy(null, "0"), "budget");
  assert.equal(budgetViewFromLegacy("0", "1"), "all");
  assert.equal(budgetViewFromLegacy(null, null), "all");
  assert.equal(budgetViewFromLegacy("junk", "junk"), "all");
});

test("once migrated, the new key is the answer and the old keys are not read again", () => {
  const storage = legacy("1", "0");
  assert.equal(loadBudgetView(storage), "budget");
  // The person then flips one old switch by hand; the saved view must not move.
  storage.map.set(LEGACY_HOME_HIDE_NONBUDGET_KEY, "0");
  storage.map.set(LEGACY_SUMMARY_NON_BUDGET_KEY, "1");
  assert.equal(loadBudgetView(storage), "budget");
});

test("a saved new key wins over both old keys from the first read", () => {
  const storage = legacy("1", "0");
  storage.map.set(BUDGET_VIEW_KEY, "all");
  assert.equal(loadBudgetView(storage), "all");
});

test("a new key holding neither view migrates from the old keys and is rewritten", () => {
  const storage = legacy("1", null);
  storage.map.set(BUDGET_VIEW_KEY, "everything");
  assert.equal(loadBudgetView(storage), "budget");
  assert.equal(storage.map.get(BUDGET_VIEW_KEY), "budget");
});

test("flipping the shared switch on one screen changes what the other screen reads", () => {
  const storage = memoryStorage();
  // Summary flips it to Budget view and saves; Home then reads the same view.
  saveBudgetView(toggledBudgetView(loadBudgetView(storage)), storage);
  const homeReads = loadBudgetView(storage);
  assert.equal(homeReads, "budget");
  assert.equal(includesNonBudget(homeReads), false);
  assert.equal(hidesNonBudget(homeReads), true);

  // Home flips it back to All spending; Summary then includes non-budget items.
  saveBudgetView(toggledBudgetView(homeReads), storage);
  const summaryReads = loadBudgetView(storage);
  assert.equal(summaryReads, "all");
  assert.equal(includesNonBudget(summaryReads), true);
  assert.equal(hidesNonBudget(summaryReads), false);
});

test("a storage that throws never breaks the view", () => {
  const throwing = {
    getItem: () => {
      throw new Error("denied");
    },
    setItem: () => {
      throw new Error("denied");
    },
  };
  assert.equal(loadBudgetView(throwing), "all");
  saveBudgetView("budget", throwing);
});

test("a store that refuses the migration write still answers the migrated view", () => {
  const refusing = {
    getItem: (key) => (key === LEGACY_HOME_HIDE_NONBUDGET_KEY ? "1" : null),
    setItem: () => {
      throw new Error("denied");
    },
  };
  assert.equal(loadBudgetView(refusing), "budget");
});

test("no storage anywhere reads the default and writes nowhere", () => {
  assert.equal(loadBudgetView(null), "all");
  saveBudgetView("budget", null);
  assert.equal(loadBudgetView(null), "all");
});
