// The balance session's pure rules: which items it walks and in what order, what each step
// outcome is, how Back, Skip, goto and resolve move the cursor, the summary, and the storage
// that keeps today's unfinished session. The session only decides the next step; the engine
// writes each check, so these tests never need a backend.
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  BALANCE_SESSION_KEY,
  clearSession,
  counterpartAdjustments,
  counterpartChecked,
  currentKey,
  endsQuietly,
  heroAction,
  holdingKey,
  itemForKey,
  loadSession,
  reduceSession,
  saveSession,
  sessionItems,
  sessionSummary,
  shouldReopen,
  slotKey,
  startSession,
  startValue,
  stepOutcome,
} from "../../src/lib/balanceSession.ts";

const NOW = new Date(2026, 2, 18, 12);
const DAY = 24 * 60 * 60 * 1000;

function account(id, kind = "bank", nameEn = id) {
  return { id, nameEn, nameTh: nameEn, kind, bankCode: null, color: "#000000", usesSharedAlbum: false, enabled: true };
}

function wallet(id, options = {}) {
  const balance = options.balance === undefined ? 100_000 : options.balance;
  return {
    account: account(id, options.kind ?? "bank", options.nameEn ?? id),
    balanceSatang: balance,
    isComplete: true,
    main: { balanceSatang: balance, checkedAt: null },
    mainInUse: options.mainInUse ?? true,
    pockets: options.pockets ?? [],
    holdings: options.holdings ?? [],
  };
}

function pocket(id, accountId, extra = {}) {
  return {
    id,
    accountId,
    name: id,
    sortOrder: 0,
    archived: false,
    icon: null,
    color: null,
    balanceSatang: 5_000,
    checkedAt: null,
    ...extra,
  };
}

function holding(id, accountId, extra = {}) {
  return {
    id,
    accountId,
    assetClass: "crypto",
    market: null,
    name: id,
    symbol: id.toUpperCase(),
    units: "1",
    valueSatang: 100_000,
    valueAsOf: NOW.toISOString(),
    priceSource: "check",
    costSatang: null,
    gainSatang: null,
    checkedAt: NOW.toISOString(),
    ...extra,
  };
}

function payload(wallets, totalAssetsSatang = 1_000_000) {
  return { totalAssetsSatang, investedSatang: 0, owedSatang: 0, unsetCount: 0, wallets, availableAccounts: [] };
}

const SORT = { mode: "balance_desc", customOrder: [], lang: "en" };

function keysOf(items) {
  return items.map((item) => item.key);
}

function slotItem(accountId, pocketId = null) {
  return { key: slotKey(accountId, pocketId), kind: "slot", accountId, pocketId };
}

function sessionOf(keys, payloadValue = payload([])) {
  return startSession(keys.map((key) => {
    const [kind, accountId, pocketId = "main"] = key.split(":");
    return kind === "slot"
      ? slotItem(accountId, pocketId === "main" ? null : pocketId)
      : { key, kind: "holding", accountId: "x", holdingId: accountId };
  }), payloadValue, NOW);
}

const A = slotKey("a", null);
const B = slotKey("b", null);
const C = slotKey("c", null);

function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
  };
}

test("sessionItems walks wallets in the saved sort order, once for each mode, including custom", () => {
  const wallets = [
    wallet("kbank", { balance: 300_000, nameEn: "KBank" }),
    wallet("scb", { balance: 100_000, nameEn: "SCB" }),
    wallet("ttb", { balance: 200_000, nameEn: "TTB" }),
  ];
  const data = payload(wallets);
  const order = (mode, customOrder = []) =>
    keysOf(sessionItems(data, { mode, customOrder, lang: "en" }, NOW));

  assert.deepEqual(order("balance_desc"), [slotKey("kbank"), slotKey("ttb"), slotKey("scb")]);
  assert.deepEqual(order("balance_asc"), [slotKey("scb"), slotKey("ttb"), slotKey("kbank")]);
  assert.deepEqual(order("name"), [slotKey("kbank"), slotKey("scb"), slotKey("ttb")]);
  assert.deepEqual(order("custom", ["ttb", "kbank"]), [slotKey("ttb"), slotKey("kbank"), slotKey("scb")]);
});

test("sessionItems walks card wallets first, each group in the saved order", () => {
  const data = payload([
    wallet("kbank", { balance: 500_000 }),
    wallet("ktc", { kind: "card", balance: -1_245_000 }),
    wallet("scb", { balance: 200_000 }),
    wallet("uob", { kind: "card", balance: -300_000 }),
  ]);
  const items = sessionItems(data, SORT, NOW);
  assert.deepEqual(keysOf(items), [slotKey("uob"), slotKey("ktc"), slotKey("kbank"), slotKey("scb")]);
});

test("sessionItems keeps a card with no balance", () => {
  const data = payload([wallet("ktc", { kind: "card", balance: null })]);
  assert.deepEqual(keysOf(sessionItems(data, SORT, NOW)), [slotKey("ktc")]);
});

test("sessionItems puts the main slot, then pockets, then holdings inside a wallet", () => {
  const data = payload([
    wallet("kbank", {
      pockets: [pocket("p1", "kbank")],
      holdings: [holding("h1", "kbank")],
    }),
  ]);
  assert.deepEqual(keysOf(sessionItems(data, SORT, NOW)), [
    slotKey("kbank", null),
    slotKey("kbank", "p1"),
    holdingKey("h1"),
  ]);
});

test("sessionItems leaves out an investment app's unused cash slot", () => {
  const data = payload([
    wallet("broker", { kind: "invest", mainInUse: false, holdings: [holding("h1", "broker")] }),
    wallet("broker2", { kind: "invest", mainInUse: true }),
  ]);
  assert.deepEqual(keysOf(sessionItems(data, SORT, NOW)), [holdingKey("h1"), slotKey("broker2")]);
});

test("sessionItems leaves out archived pockets and sold-out holdings", () => {
  const data = payload([
    wallet("kbank", {
      pockets: [pocket("old", "kbank", { archived: true }), pocket("live", "kbank")],
      holdings: [holding("sold", "kbank", { units: "0", valueSatang: 0 })],
    }),
  ]);
  assert.deepEqual(keysOf(sessionItems(data, SORT, NOW)), [slotKey("kbank", null), slotKey("kbank", "live")]);
});

test("sessionItems leaves out a holding priced by the feed in the last 7 days and keeps an older one", () => {
  const data = payload([
    wallet("broker", {
      holdings: [
        holding("fresh", "broker", {
          priceSource: "feed",
          valueAsOf: new Date(NOW.getTime() - 2 * DAY).toISOString(),
        }),
        holding("stale", "broker", {
          priceSource: "feed",
          valueAsOf: new Date(NOW.getTime() - 10 * DAY).toISOString(),
        }),
      ],
    }),
  ]);
  assert.deepEqual(keysOf(sessionItems(data, SORT, NOW)), [slotKey("broker", null), holdingKey("stale")]);
});

test("sessionItems keeps a slot with no balance and a holding with no value", () => {
  const data = payload([
    wallet("kbank", {
      balance: null,
      holdings: [holding("h1", "kbank", { valueSatang: null, valueAsOf: null, priceSource: null })],
    }),
  ]);
  assert.deepEqual(keysOf(sessionItems(data, SORT, NOW)), [slotKey("kbank", null), holdingKey("h1")]);
});

test("sessionItems returns nothing for an empty payload", () => {
  assert.deepEqual(sessionItems(payload([]), SORT, NOW), []);
});

test("stepOutcome is checked for an equal value, updated for a different or first value", () => {
  assert.equal(stepOutcome(100_000, 100_000), "checked");
  assert.equal(stepOutcome(100_000, 90_000), "updated");
  assert.equal(stepOutcome(null, 90_000), "updated");
});

test("startValue and stepOutcome use a card's signed balance", () => {
  const data = payload([wallet("ktc", { kind: "card", balance: -1_245_000 })]);
  const item = slotItem("ktc", null);
  assert.equal(startValue(item, data), -1_245_000);
  assert.equal(stepOutcome(startValue(item, data), -1_245_000), "checked");
  assert.equal(stepOutcome(startValue(item, data), -1_300_000), "updated");
});

test("counterpartChecked is true only for an updated or checked slot", () => {
  const session = sessionOf([A, B, C]);
  const after = reduceSession(
    reduceSession(session, { type: "saved", outcome: "updated", adjustmentId: "u", at: NOW.toISOString() }),
    { type: "skip", at: NOW.toISOString() },
  );
  assert.equal(counterpartChecked(after, "a", null), true);
  assert.equal(counterpartChecked(after, "b", null), false);
  assert.equal(counterpartChecked(after, "c", null), false);
  const checked = reduceSession(session, { type: "saved", outcome: "checked", adjustmentId: null, at: NOW.toISOString() });
  assert.equal(counterpartChecked(checked, "a", null), true);
});

test("saved stores the step's adjustment id; counterpartAdjustments returns a slot's ids only while it is updated", () => {
  const session = sessionOf([A, B]);
  const updated = reduceSession(session, { type: "saved", outcome: "updated", adjustmentId: "adj-1", at: NOW.toISOString() });
  assert.deepEqual(updated.adjustmentIds[A], ["adj-1"]);
  assert.deepEqual(counterpartAdjustments(updated, "a", null), ["adj-1"]);

  const checked = reduceSession(session, { type: "saved", outcome: "checked", adjustmentId: null, at: NOW.toISOString() });
  assert.deepEqual(counterpartAdjustments(checked, "a", null), []);
});

test("saved and skip move to the next key; skip keeps an earlier saved outcome", () => {
  const session = sessionOf([A, B, C]);
  const at = NOW.toISOString();
  const saved = reduceSession(session, { type: "saved", outcome: "updated", adjustmentId: null, at });
  assert.equal(saved.cursor, 1);
  const skipped = reduceSession(saved, { type: "skip", at });
  assert.equal(skipped.cursor, 2);
  assert.equal(skipped.outcomes[B], "skipped");

  const back = reduceSession(skipped, { type: "back", at });
  const again = reduceSession(back, { type: "skip", at });
  assert.equal(again.outcomes[A], "updated");
  assert.equal(currentKey(again), C);
  assert.equal(again.outcomes[B], "skipped");
});

test("a checked save after Back keeps an updated key updated, so its adjustment ids are still returned", () => {
  const at = NOW.toISOString();
  const session = sessionOf([A, B]);
  const saved = reduceSession(session, { type: "saved", outcome: "updated", adjustmentId: "adj-1", at });
  const back = reduceSession(saved, { type: "back", at });
  const rechecked = reduceSession(back, { type: "saved", outcome: "checked", adjustmentId: null, at });
  assert.equal(rechecked.outcomes[A], "updated");
  assert.deepEqual(counterpartAdjustments(rechecked, "a", null), ["adj-1"]);
});

test("back passes over gone keys and stops at the first", () => {
  const at = NOW.toISOString();
  let session = sessionOf([A, B, C]);
  session = reduceSession(session, { type: "resolve", presentKeys: [A, C], at });
  session = reduceSession(session, { type: "saved", outcome: "updated", adjustmentId: null, at });
  assert.equal(currentKey(session), C);
  session = reduceSession(session, { type: "back", at });
  assert.equal(session.cursor, 0);
  assert.equal(currentKey(session), A);
  const first = reduceSession(session, { type: "back", at });
  assert.equal(first.cursor, 0);
});

test("goto from the end reopens a skipped key", () => {
  const at = NOW.toISOString();
  let session = sessionOf([A, B]);
  session = reduceSession(session, { type: "skip", at });
  session = reduceSession(session, { type: "skip", at });
  assert.equal(currentKey(session), null);
  session = reduceSession(session, { type: "goto", key: A, at });
  assert.equal(currentKey(session), A);
  assert.equal(session.outcomes[A], "skipped");
});

test("saving, skipping or going back on a step opened from the summary returns to the summary", () => {
  const at = NOW.toISOString();
  const finished = ["skip", "skip", "skip"].reduce(
    (session, type) => reduceSession(session, { type, at }),
    sessionOf([A, B, C]),
  );
  assert.equal(currentKey(finished), null);

  const savedFromSummary = reduceSession(reduceSession(finished, { type: "goto", key: A, at }), {
    type: "saved",
    outcome: "updated",
    adjustmentId: null,
    at,
  });
  assert.equal(savedFromSummary.cursor, 3);
  assert.equal(savedFromSummary.returnToSummary, false);

  const skipFromSummary = reduceSession(reduceSession(finished, { type: "goto", key: B, at }), { type: "skip", at });
  assert.equal(skipFromSummary.cursor, 3);

  const backFromSummary = reduceSession(reduceSession(finished, { type: "goto", key: B, at }), { type: "back", at });
  assert.equal(backFromSummary.cursor, 3);
  assert.equal(backFromSummary.returnToSummary, false);
});

test("resolve marks missing keys gone and moves past them", () => {
  const at = NOW.toISOString();
  const session = reduceSession(sessionOf([A, B, C]), { type: "resolve", presentKeys: [B, C], at });
  assert.equal(session.outcomes[A], "gone");
  assert.equal(session.outcomes[B], undefined);
  assert.equal(currentKey(session), B);
});

test("a step opened from the summary that is gone returns to the summary, not the next step", () => {
  const at = NOW.toISOString();
  let session = sessionOf([A, B]);
  session = reduceSession(session, { type: "skip", at });
  session = reduceSession(session, { type: "skip", at });
  session = reduceSession(session, { type: "goto", key: A, at });
  session = reduceSession(session, { type: "resolve", presentKeys: [B], at });
  assert.equal(currentKey(session), null);
  assert.equal(session.cursor, 2);
  assert.equal(session.returnToSummary, false);
});

test("endsQuietly is true only when finished with nothing skipped or gone", () => {
  const at = NOW.toISOString();
  const quiet = ["saved", "saved"].reduce(
    (session, type) => reduceSession(session, { type, outcome: "checked", adjustmentId: null, at }),
    sessionOf([A, B]),
  );
  assert.equal(endsQuietly(quiet), true);

  assert.equal(endsQuietly(reduceSession(sessionOf([A, B]), { type: "skip", at })), false);
  assert.equal(endsQuietly(reduceSession(quiet, { type: "goto", key: A, at })), false);

  const gone = reduceSession(sessionOf([A, B]), { type: "resolve", presentKeys: [B], at });
  assert.equal(endsQuietly(reduceSession(gone, { type: "saved", outcome: "checked", adjustmentId: null, at })), false);
  assert.equal(endsQuietly(sessionOf([A])), false);
});

test("sessionSummary counts outcomes and the total change", () => {
  const at = NOW.toISOString();
  let session = sessionOf([A, B, C]);
  session = reduceSession(session, { type: "saved", outcome: "updated", adjustmentId: null, at });
  session = reduceSession(session, { type: "saved", outcome: "checked", adjustmentId: null, at });
  session = reduceSession(session, { type: "skip", at });
  const summary = sessionSummary(session, payload([], 1_100_000));
  assert.deepEqual(summary, {
    updated: 1,
    checked: 1,
    skipped: 1,
    gone: 0,
    totalChangeSatang: 100_000,
    skippedKeys: [C],
  });
});

test("sessionSummary counts the steps that went gone", () => {
  const at = NOW.toISOString();
  let session = sessionOf([A, B, C]);
  session = reduceSession(session, { type: "resolve", presentKeys: [A, C], at });
  session = reduceSession(session, { type: "saved", outcome: "checked", adjustmentId: null, at });
  session = reduceSession(session, { type: "saved", outcome: "checked", adjustmentId: null, at });
  const summary = sessionSummary(session, payload([], 1_000_000));
  assert.equal(summary.gone, 1);
  assert.equal(summary.checked, 2);
  assert.equal(summary.skipped, 0);
});

test("heroAction offers continue for today's unfinished session, start otherwise, nothing for no items", () => {
  const items = [slotItem("a"), slotItem("b"), slotItem("c"), slotItem("d"), slotItem("e"), slotItem("f")];
  assert.deepEqual(heroAction(items, null), { kind: "start", count: 6 });
  assert.equal(heroAction([], null), null);
  assert.equal(heroAction([], sessionOf([A])), null);

  let stored = sessionOf(items.map((item) => item.key));
  stored = reduceSession(stored, { type: "saved", outcome: "checked", adjustmentId: null, at: NOW.toISOString() });
  stored = reduceSession(stored, { type: "saved", outcome: "checked", adjustmentId: null, at: NOW.toISOString() });
  assert.deepEqual(heroAction(items, stored), { kind: "continue", position: 3, total: 6 });
});

test("loadSession drops another day's session, a finished one, a malformed one and a wrong version", () => {
  const session = sessionOf([A, B]);
  const storage = memoryStorage();
  saveSession(session, storage);
  assert.deepEqual(loadSession(NOW, storage), session);

  const otherDay = { ...session, localDate: "2000-01-01" };
  saveSession(otherDay, storage);
  assert.equal(loadSession(NOW, storage), null);

  const finished = { ...session, cursor: session.keys.length };
  saveSession(finished, storage);
  assert.equal(loadSession(NOW, storage), null);

  storage.setItem(BALANCE_SESSION_KEY, "{not json");
  assert.equal(loadSession(NOW, storage), null);

  saveSession({ ...session, version: 2 }, storage);
  assert.equal(loadSession(NOW, storage), null);

  clearSession(storage);
  assert.equal(storage.getItem(BALANCE_SESSION_KEY), null);
  assert.equal(loadSession(NOW, null), null);
});

test("shouldReopen is true within 30 minutes of the last action, false after, false for a finished or yesterday's session", () => {
  const session = sessionOf([A, B]);
  const minutesAgo = (minutes) => new Date(NOW.getTime() - minutes * 60 * 1000);
  assert.equal(shouldReopen(session, NOW), true);
  assert.equal(shouldReopen(session, new Date(NOW.getTime() + 29 * 60 * 1000)), true);
  assert.equal(shouldReopen(session, new Date(NOW.getTime() + 30 * 60 * 1000)), true);
  assert.equal(shouldReopen(session, new Date(NOW.getTime() + 30 * 60 * 1000 + 1)), false);
  assert.equal(shouldReopen({ ...session, touchedAt: minutesAgo(30).toISOString() }, NOW), true);
  assert.equal(shouldReopen({ ...session, touchedAt: minutesAgo(31).toISOString() }, NOW), false);
  assert.equal(shouldReopen({ ...session, touchedAt: "not a date" }, NOW), false);
  assert.equal(shouldReopen({ ...session, cursor: session.keys.length }, NOW), false);
  assert.equal(shouldReopen({ ...session, localDate: "2000-01-01" }, NOW), false);
  assert.equal(shouldReopen(null, NOW), false);
});

test("the reducer never mutates its input", () => {
  const at = NOW.toISOString();
  const session = sessionOf([A, B, C]);
  const before = JSON.stringify(session);
  const actions = [
    { type: "saved", outcome: "updated", adjustmentId: "x", at },
    { type: "skip", at },
    { type: "back", at },
    { type: "goto", key: C, at },
    { type: "resolve", presentKeys: [A], at },
  ];
  for (const action of actions) {
    reduceSession(session, action);
    assert.equal(JSON.stringify(session), before);
  }
});

test("itemForKey finds a live slot or holding and returns null for a removed one", () => {
  const data = payload([
    wallet("kbank", { pockets: [pocket("p1", "kbank")], holdings: [holding("h1", "kbank")] }),
  ]);
  assert.deepEqual(itemForKey(slotKey("kbank", "p1"), data), slotItem("kbank", "p1"));
  assert.equal(itemForKey(slotKey("kbank", "gone"), data), null);
  assert.equal(itemForKey(slotKey("scb", null), data), null);
  assert.equal(itemForKey(holdingKey("h1"), data).accountId, "kbank");
  assert.equal(itemForKey(holdingKey("nope"), data), null);
});
