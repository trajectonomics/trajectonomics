import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BUDGET_ROBOT_HOP_MS,
  BUDGET_ROBOT_WIDTH,
  compareSide,
} from "../../src/lib/summaryRobot.ts";

test("budgets: the robot sits on the FAB at a readable size", () => {
  assert.ok(BUDGET_ROBOT_WIDTH >= 72 && BUDGET_ROBOT_WIDTH <= 80);
});

test("budgets: the hop clears the menu quickly enough to stay out of the way", () => {
  assert.equal(BUDGET_ROBOT_HOP_MS, 200);
});

test("compare: the robot leans in from the edge opposite the main hand", () => {
  assert.equal(compareSide("right"), "left");
  assert.equal(compareSide("left"), "right");
});
