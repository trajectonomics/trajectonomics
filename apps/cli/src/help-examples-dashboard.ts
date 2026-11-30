/*
 * What the Dashboard's help examples need: a volatile plan, and a main plan with a household, so the
 * `--horizon-from household` example (cli ADR-0089) has a household to read.
 */
import { BASE_HOUSEHOLD } from "./help-examples-household"
import type { Setup } from "./help-examples-setup"
import { VOLATILE_PLAN } from "./projection/plan-model-testing"

export const DASHBOARD_SETUP: Setup = {
	files: {
		"volatile.json": JSON.stringify(VOLATILE_PLAN),
		"household.json": JSON.stringify(BASE_HOUSEHOLD),
	},
	steps: [
		["scenario", "apply", "volatile", "--file", "volatile.json"],
		["scenario", "household", "base", "--file", "household.json"],
		["scenario", "main", "base"],
	],
}
