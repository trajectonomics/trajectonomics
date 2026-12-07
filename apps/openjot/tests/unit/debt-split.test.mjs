import { test } from "node:test";
import assert from "node:assert/strict";
import { equalShareSatang } from "../../src/lib/debtSplit.ts";

test("a dinner split with three friends gives each friend a quarter, the payer keeps a quarter", () => {
  assert.equal(equalShareSatang(120000, 3), 30000);
});

test("the leftover satang stay with the payer, so the shares never exceed the bill", () => {
  assert.equal(equalShareSatang(100, 3), 25);
  assert.equal(equalShareSatang(10001, 2), 3333);
  assert.ok(3 * equalShareSatang(10001, 3) <= 10001);
});

test("one friend splits the bill in half, rounding down", () => {
  assert.equal(equalShareSatang(10001, 1), 5000);
});

test("with no owed row the payer keeps the whole bill", () => {
  assert.equal(equalShareSatang(120000, 0), 120000);
});

test("an empty or invalid bill gives no share", () => {
  assert.equal(equalShareSatang(0, 3), 0);
  assert.equal(equalShareSatang(-500, 3), 0);
  assert.equal(equalShareSatang(Number.NaN, 3), 0);
  assert.equal(equalShareSatang(12000, -2), 12000);
});
