// Where the decorative Summary robots sit, and how they move. Pure so the unit tests
// can pin the placement without a browser.

import type { HandMode } from "./theme";

/** The Budgets robot's drawn width sitting on the Add budget button, px. */
export const BUDGET_ROBOT_WIDTH = 76;

/** How long the Budgets robot takes to hop out of the way of the FAB menu, ms. */
export const BUDGET_ROBOT_HOP_MS = 200;

/** Compare: the robot leans in from the screen edge opposite the person's main hand. */
export function compareSide(hand: HandMode): "left" | "right" {
  return hand === "right" ? "left" : "right";
}
