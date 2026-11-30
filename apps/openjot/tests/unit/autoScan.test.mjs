import { test } from "node:test";
import assert from "node:assert/strict";
import {
  AUTO_SCAN_COOLDOWN_MS,
  LAST_SCAN_AT_KEY,
  autoScanDue,
  autoScanSinceSec,
  loadLastScanAt,
  saveLastScanAt,
} from "../../src/lib/autoScan.ts";

const sec = (date) => Math.floor(date.getTime() / 1000);
const now = new Date(2026, 10, 15, 12).getTime();

test("auto scans are ten minutes apart", () => {
  assert.equal(AUTO_SCAN_COOLDOWN_MS, 10 * 60 * 1000);
  assert.equal(autoScanDue(null, now), true);
  assert.equal(autoScanDue(Number.NaN, now), true);
  assert.equal(autoScanDue(now - 9 * 60 * 1000, now), false);
  assert.equal(autoScanDue(now - AUTO_SCAN_COOLDOWN_MS + 1, now), false);
  assert.equal(autoScanDue(now - AUTO_SCAN_COOLDOWN_MS, now), true);
});

test("a clock that moved back makes the next entry due", () => {
  assert.equal(autoScanDue(now + 60_000, now), true);
});

function withStorage(storage, run) {
  const saved = globalThis.window;
  globalThis.window = { localStorage: storage };
  try {
    return run();
  } finally {
    if (saved === undefined) delete globalThis.window;
    else globalThis.window = saved;
  }
}

test("the last-scan time is stored and read back under one key", () => {
  const values = new Map();
  const storage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => void values.set(key, value),
  };
  withStorage(storage, () => {
    assert.equal(loadLastScanAt(), null);
    saveLastScanAt(now);
    assert.deepEqual([...values.keys()], [LAST_SCAN_AT_KEY]);
    assert.equal(loadLastScanAt(), now);
    values.set(LAST_SCAN_AT_KEY, "not a number");
    assert.equal(loadLastScanAt(), null);
  });
});

test("storage restrictions do not break a scan", () => {
  const blocked = {
    getItem() { throw new Error("blocked"); },
    setItem() { throw new Error("blocked"); },
  };
  withStorage(blocked, () => {
    assert.equal(loadLastScanAt(), null);
    assert.doesNotThrow(() => saveLastScanAt(now));
  });
});

test("with no scanned months the current period starts the scan", () => {
  assert.equal(autoScanSinceSec([], 1, now), sec(new Date(2026, 10, 1)));
  assert.equal(autoScanSinceSec(["garbage", "2027-01"], 1, now), sec(new Date(2026, 10, 1)));
});

test("the newest scanned period that is not in the future starts the scan", () => {
  assert.equal(autoScanSinceSec(["2026-08", "2026-10", "2026-09"], 1, now), sec(new Date(2026, 9, 1)));
  assert.equal(autoScanSinceSec(["2026-10", "2026-12"], 1, now), sec(new Date(2026, 9, 1)));
});

test("the range never reaches further back than the first-run scan", () => {
  assert.equal(autoScanSinceSec(["2024-01"], 1, now), sec(new Date(2026, 8, 1)));
});

test("custom month start days move the period boundaries", () => {
  const midMonth = new Date(2026, 10, 15, 12).getTime();
  assert.equal(autoScanSinceSec([], 25, midMonth), sec(new Date(2026, 9, 25)));
  assert.equal(autoScanSinceSec(["2026-09"], 25, midMonth), sec(new Date(2026, 8, 25)));
  assert.equal(autoScanSinceSec(["2026-06"], 25, midMonth), sec(new Date(2026, 7, 25)));
});
