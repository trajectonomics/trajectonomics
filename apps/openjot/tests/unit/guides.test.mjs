import { test } from "node:test";
import assert from "node:assert/strict";
import {
  GUIDES,
  dismissGuide,
  emptyGuideStore,
  featureGuideFor,
  featureGuidesFor,
  guideForScreen,
  howToHint,
  jotDetailsChanged,
  markReminderPrompted,
  mayOpenGuide,
  readGuideStore,
  reminderWasPrompted,
  shouldPromptDailyReminder,
  shouldShowWidgetGuide,
  writeGuideStore,
} from "../../src/lib/guides.ts";

function memory(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    dump: () => Object.fromEntries(map),
  };
}

const throwing = {
  getItem() {
    throw new Error("blocked");
  },
  setItem() {
    throw new Error("blocked");
  },
};

const open = { replay: false, dismissed: false, shownThisSession: false, blocked: false };

test("the registry is one entry per screen, each with two or three points", () => {
  assert.deepEqual(
    GUIDES.map((guide) => guide.id),
    [
      "wallet",
      "invest",
      "debts",
      "summary",
      "budget",
      "not-in-budget",
      "slips",
      "widget",
      "reminder",
    ],
  );
  for (const guide of GUIDES) {
    assert.ok(guide.points.length >= 2 && guide.points.length <= 3, guide.id);
  }
});

test("the How to use row lists the tour and one row per guide, in both languages", () => {
  assert.equal(howToHint("en"), "Tour and 9 guides");
  assert.equal(howToHint("th"), "ทัวร์แนะนำและคู่มือ 9 เรื่อง");
  assert.ok(howToHint("en").includes(String(GUIDES.length)));
});

test("Home offers the slips just imported, then not-in-budget, in that order", () => {
  const home = {
    tab: "home",
    slipsImported: false,
    scanning: false,
    homeHasNonBudget: false,
    screenGuideWillOpen: false,
  };
  assert.deepEqual(featureGuidesFor(home), []);
  assert.deepEqual(featureGuidesFor({ ...home, homeHasNonBudget: true }), ["not-in-budget"]);
  assert.deepEqual(featureGuidesFor({ ...home, slipsImported: true }), ["slips"]);
  assert.deepEqual(featureGuidesFor({ ...home, slipsImported: true, homeHasNonBudget: true }), [
    "slips",
    "not-in-budget",
  ]);
  assert.deepEqual(
    featureGuidesFor({ ...home, slipsImported: true, scanning: true, homeHasNonBudget: true }),
    ["not-in-budget"],
  );
  assert.deepEqual(featureGuidesFor({ ...home, slipsImported: true, scanning: true }), []);
  assert.equal(
    featureGuideFor({ ...home, slipsImported: true, homeHasNonBudget: true }),
    "slips",
  );
  assert.equal(
    featureGuideFor({ ...home, slipsImported: true, scanning: true, homeHasNonBudget: true }),
    "not-in-budget",
  );
});

test("Wallet offers investments only when its own guide will not open", () => {
  const wallet = {
    tab: "wallet",
    slipsImported: false,
    scanning: false,
    homeHasNonBudget: false,
    screenGuideWillOpen: false,
  };
  assert.deepEqual(featureGuidesFor(wallet), ["invest"]);
  assert.equal(featureGuideFor(wallet), "invest");
  assert.deepEqual(featureGuidesFor({ ...wallet, screenGuideWillOpen: true }), []);
  assert.equal(featureGuideFor({ ...wallet, screenGuideWillOpen: true }), null);
  assert.deepEqual(
    featureGuidesFor({ ...wallet, tab: "summary", slipsImported: true, homeHasNonBudget: true }),
    [],
  );
});

test("each screen the page opens maps to its guide", () => {
  assert.equal(guideForScreen("wallet", "overview"), "wallet");
  assert.equal(guideForScreen("debts", "overview"), "debts");
  assert.equal(guideForScreen("summary", "overview"), "summary");
  assert.equal(guideForScreen("summary", "budgets"), "budget");
  assert.equal(guideForScreen("home", "overview"), null);
  assert.equal(guideForScreen("settings", "budgets"), null);
});

test("a guide auto-shows once per session until it is dismissed", () => {
  assert.equal(mayOpenGuide(open), true);
  assert.equal(mayOpenGuide({ ...open, shownThisSession: true }), false);
  assert.equal(mayOpenGuide({ ...open, dismissed: true }), false);
  assert.equal(mayOpenGuide({ ...open, blocked: true }), false);
});

test("a replay from How to ignores dismissed and the session", () => {
  assert.equal(
    mayOpenGuide({ replay: true, dismissed: true, shownThisSession: true, blocked: false }),
    true,
  );
  assert.equal(
    mayOpenGuide({ replay: true, dismissed: true, shownThisSession: true, blocked: true }),
    false,
  );
});

test("the dismissed map round-trips, and a bad store is empty", () => {
  const store = dismissGuide(dismissGuide(emptyGuideStore(), "wallet"), "widget");
  const saved = memory();
  writeGuideStore(saved, store);
  assert.deepEqual(readGuideStore(saved).dismissed, { wallet: true, widget: true });

  const junk = memory({ openjot_guides: "not json" });
  assert.deepEqual(readGuideStore(junk).dismissed, {});
  const partial = memory({ openjot_guides: JSON.stringify({ dismissed: { wallet: true, no: true, debts: "yes" } }) });
  assert.deepEqual(readGuideStore(partial).dismissed, { wallet: true });

  assert.deepEqual(readGuideStore(throwing).dismissed, {});
  assert.doesNotThrow(() => writeGuideStore(throwing, store));
  assert.deepEqual(readGuideStore(null).dismissed, {});
});

test("the widget guide waits for a streak of 2 and an empty home screen", () => {
  const ready = { streakDays: 2, widgetCount: 0, dismissed: false, shownThisSession: false, blocked: false };
  assert.equal(shouldShowWidgetGuide(ready), true);
  assert.equal(shouldShowWidgetGuide({ ...ready, streakDays: 1 }), false);
  assert.equal(shouldShowWidgetGuide({ ...ready, widgetCount: 1 }), false);
  assert.equal(shouldShowWidgetGuide({ ...ready, dismissed: true }), false);
  assert.equal(shouldShowWidgetGuide({ ...ready, shownThisSession: true }), false);
  assert.equal(shouldShowWidgetGuide({ ...ready, blocked: true }), false);
});

test("the reminder prompt is the first qualifying save after the tour, while the reminder is off", () => {
  const ask = {
    onboardingDone: true,
    reminderEnabled: false,
    alreadyPrompted: false,
    isNew: true,
    detailsChanged: false,
  };
  assert.equal(shouldPromptDailyReminder(ask), true);
  assert.equal(shouldPromptDailyReminder({ ...ask, isNew: false, detailsChanged: true }), true);
  assert.equal(shouldPromptDailyReminder({ ...ask, isNew: false, detailsChanged: false }), false);
  assert.equal(shouldPromptDailyReminder({ ...ask, onboardingDone: false }), false);
  assert.equal(shouldPromptDailyReminder({ ...ask, reminderEnabled: true }), false);
  assert.equal(shouldPromptDailyReminder({ ...ask, alreadyPrompted: true }), false);
});

test("an edit qualifies when the type, category or words change", () => {
  const before = { kind: "spending", categoryId: "cat_food", payeeRaw: "Lunch", note: null };
  assert.equal(jotDetailsChanged(before, { ...before }), false);
  assert.equal(jotDetailsChanged(before, { ...before, note: null }), false);
  assert.equal(jotDetailsChanged(before, { ...before, kind: "income" }), true);
  assert.equal(jotDetailsChanged(before, { ...before, categoryId: "cat_transport" }), true);
  assert.equal(jotDetailsChanged(before, { ...before, payeeRaw: "Dinner" }), true);
  assert.equal(jotDetailsChanged(before, { ...before, note: "with Ann" }), true);
  assert.equal(jotDetailsChanged(before, { ...before, payeeRaw: "" }), true);
});

test("the reminder prompt is remembered, and a blocked store counts as already asked", () => {
  const saved = memory();
  assert.equal(reminderWasPrompted(saved), false);
  markReminderPrompted(saved);
  assert.equal(saved.dump().openjot_reminder_prompted, "1");
  assert.equal(reminderWasPrompted(saved), true);
  assert.equal(reminderWasPrompted(throwing), true);
  assert.doesNotThrow(() => markReminderPrompted(throwing));
});
