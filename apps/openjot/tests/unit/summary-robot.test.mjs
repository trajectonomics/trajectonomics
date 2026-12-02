import { test } from "node:test";
import assert from "node:assert/strict";
import { budgetPeekTarget, compareSide } from "../../src/lib/summaryRobot.ts";

test("budgets: the robot sits beside the first card once one exists", () => {
  assert.equal(budgetPeekTarget(1), "first-budget");
  assert.equal(budgetPeekTarget(2), "first-budget");
  assert.equal(budgetPeekTarget(12), "first-budget");
});

test("budgets: with no budgets the robot sits on the bottom empty card", () => {
  assert.equal(budgetPeekTarget(0), "bottom");
  // A negative count is impossible, but it must not pick a card that is not there.
  assert.equal(budgetPeekTarget(-1), "bottom");
});

test("compare: the robot leans in from the edge opposite the main hand", () => {
  assert.equal(compareSide("right"), "left");
  assert.equal(compareSide("left"), "right");
});
