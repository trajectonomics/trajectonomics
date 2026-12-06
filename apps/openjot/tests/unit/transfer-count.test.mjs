import { test } from "node:test";
import assert from "node:assert/strict";
import { transferCountLabel } from "../../src/lib/transferCount.ts";

test("one transfer is singular in both languages", () => {
  assert.equal(transferCountLabel(1, "en"), "1 Transfer");
  assert.equal(transferCountLabel(1, "th"), "1 รายการโอน");
});

test("two or more transfers are plural in both languages", () => {
  assert.equal(transferCountLabel(2, "en"), "2 Transfers");
  assert.equal(transferCountLabel(2, "th"), "2 รายการโอน");
});

test("zero transfers keeps the plural form", () => {
  assert.equal(transferCountLabel(0, "en"), "0 Transfers");
});
