import { test } from "node:test";
import assert from "node:assert/strict";
import { claimBack, registerBackClaim } from "../../src/lib/backClaims.ts";

test("Back is unclaimed until something registers", () => {
  assert.equal(claimBack(), false);
});

test("the newest claim closes first, then the one under it", () => {
  const calls = [];
  const withdrawSheet = registerBackClaim(() => calls.push("sheet"));
  const withdrawNumpad = registerBackClaim(() => calls.push("numpad"));

  assert.equal(claimBack(), true);
  assert.deepEqual(calls, ["numpad"]);
  assert.equal(claimBack(), true);
  assert.deepEqual(calls, ["numpad", "sheet"]);
  assert.equal(claimBack(), false);

  withdrawSheet();
  withdrawNumpad();
});

test("a withdrawn claim is never run", () => {
  let calls = 0;
  const withdraw = registerBackClaim(() => (calls += 1));
  withdraw();

  assert.equal(claimBack(), false);
  assert.equal(calls, 0);
});

test("withdrawing twice and after a claim is harmless", () => {
  let calls = 0;
  const withdraw = registerBackClaim(() => (calls += 1));
  assert.equal(claimBack(), true);
  withdraw();
  withdraw();

  assert.equal(calls, 1);
  assert.equal(claimBack(), false);
});

test("unregistering the newest leaves the older claim in charge", () => {
  const calls = [];
  registerBackClaim(() => calls.push("older"));
  const withdrawNewest = registerBackClaim(() => calls.push("newest"));
  withdrawNewest();

  assert.equal(claimBack(), true);
  assert.deepEqual(calls, ["older"]);
  assert.equal(claimBack(), false);
});
