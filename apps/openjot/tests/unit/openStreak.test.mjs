import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { currentStreak, loadOpenStreak, recordOpen, saveOpenStreak } from "../../src/lib/openStreak.ts";

const store = new Map();
globalThis.window = {
  localStorage: {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, value),
  },
};

beforeEach(() => store.clear());

test("the first open starts a one-day streak", () => {
  assert.deepEqual(recordOpen(null, "2026-12-01"), { last: "2026-12-01", days: 1, best: 1 });
});

test("opening twice on the same day does not count twice", () => {
  const once = recordOpen(null, "2026-12-01");
  assert.equal(recordOpen(once, "2026-12-01"), once);
  assert.deepEqual(recordOpen(once, "2026-12-01"), { last: "2026-12-01", days: 1, best: 1 });
});

test("consecutive days grow the streak and the best", () => {
  let s = recordOpen(null, "2026-11-29");
  s = recordOpen(s, "2026-11-30");
  s = recordOpen(s, "2026-12-01");
  assert.deepEqual(s, { last: "2026-12-01", days: 3, best: 3 });
});

test("a month boundary is the next day", () => {
  const s = recordOpen({ last: "2026-11-30", days: 4, best: 7 }, "2026-12-01");
  assert.deepEqual(s, { last: "2026-12-01", days: 5, best: 7 });
});

test("a year boundary is the next day", () => {
  const s = recordOpen({ last: "2026-12-31", days: 2, best: 2 }, "2027-01-01");
  assert.deepEqual(s, { last: "2027-01-01", days: 3, best: 3 });
});

test("a leap day is the next day, both into and out of February 29", () => {
  const into = recordOpen({ last: "2028-02-28", days: 1, best: 1 }, "2028-02-29");
  assert.deepEqual(into, { last: "2028-02-29", days: 2, best: 2 });
  const out = recordOpen(into, "2028-03-01");
  assert.deepEqual(out, { last: "2028-03-01", days: 3, best: 3 });
});

test("a two-day gap starts a new streak and keeps the best", () => {
  const s = recordOpen({ last: "2026-11-29", days: 3, best: 8 }, "2026-12-02");
  assert.deepEqual(s, { last: "2026-12-02", days: 1, best: 8 });
});

test("a clock that went backwards starts a new streak", () => {
  const s = recordOpen({ last: "2026-12-02", days: 6, best: 6 }, "2026-12-01");
  assert.deepEqual(s, { last: "2026-12-01", days: 1, best: 6 });
});

test("the saved streak round-trips through localStorage", () => {
  assert.equal(loadOpenStreak(), null);
  saveOpenStreak({ last: "2026-12-01", days: 3, best: 5 });
  assert.equal(store.get("openjot_open_streak"), JSON.stringify({ last: "2026-12-01", days: 3, best: 5 }));
  assert.deepEqual(loadOpenStreak(), { last: "2026-12-01", days: 3, best: 5 });
});

test("unusable stored values load as no streak", () => {
  for (const raw of ["not json", "null", "{}", '{"last":"2026-1-1","days":1,"best":1}', '{"last":"2026-12-01","days":0,"best":1}', '{"last":"2026-12-01","days":3,"best":1}']) {
    store.set("openjot_open_streak", raw);
    assert.equal(loadOpenStreak(), null, raw);
  }
});

test("the current streak counts a run that ends today or yesterday", () => {
  const s = { last: "2026-12-01", days: 5, best: 9 };
  assert.equal(currentStreak(s, "2026-12-01"), 5);
  assert.equal(currentStreak(s, "2026-12-02"), 5);
});

test("the current streak is zero once a day is missed", () => {
  const s = { last: "2026-12-01", days: 5, best: 9 };
  assert.equal(currentStreak(s, "2026-12-03"), 0);
  assert.equal(currentStreak(s, "2027-01-01"), 0);
});

test("the current streak is zero with no streak or a clock that went backwards", () => {
  assert.equal(currentStreak(null, "2026-12-01"), 0);
  assert.equal(currentStreak({ last: "2026-12-02", days: 3, best: 3 }, "2026-12-01"), 0);
});
