// Where the decorative Summary robot sits, and which screen edge it leans in from.
// Pure so the unit tests can pin it without a browser.

import type { HandMode } from "./theme";

export type BudgetPeekTarget = "first-budget" | "bottom";

/**
 * Budgets: the robot leans in from the left screen edge beside the first budget card,
 * or over the empty-state card when there are none.
 */
export function budgetPeekTarget(count: number): BudgetPeekTarget {
  return count > 0 ? "first-budget" : "bottom";
}

/** Compare: the robot leans in from the screen edge opposite the person's main hand. */
export function compareSide(hand: HandMode): "left" | "right" {
  return hand === "right" ? "left" : "right";
}
