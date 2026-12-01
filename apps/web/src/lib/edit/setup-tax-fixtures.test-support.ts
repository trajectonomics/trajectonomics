/** The tax section a single person's and a couple's answers send, and the bodies that carry them. */
import { coupleBody } from "./setup-couple-fixtures.test-support"
import type { SetupEdit } from "./setup-edit"
import { setupBody } from "./setup-fixtures.test-support"

/** The tax the single person's answers send: a 40(1) salary and bonus, and the child claimed once. */
export const SINGLE_TAX = {
	filing: "separate" as const,
	labels: [
		{ flow: "in-1", label: "income.section40_1" as const },
		{ flow: "in-4", label: "income.section40_1" as const },
	],
	returns: [
		{
			person: "me",
			claims: { socialSecurity: "10500", children: "1", childrenAtHigherRate: "1" },
		},
	],
}

/** The tax the couple's answers send: 40(1) salaries, and a separate return each claiming the child. */
export const COUPLE_TAX = {
	filing: "separate" as const,
	labels: [
		{ flow: "in-1", label: "income.section40_1" as const },
		{ flow: "in-4", label: "income.section40_1" as const },
	],
	returns: [
		{
			person: "me",
			claims: { socialSecurity: "10500", children: "1", childrenAtHigherRate: "1" },
		},
		{
			person: "partner",
			claims: { socialSecurity: "10500", children: "1", childrenAtHigherRate: "1" },
		},
	],
}

/** The single person's answers with their tax section. */
export function taxedBody(overrides: Record<string, unknown> = {}): SetupEdit {
	return setupBody({ tax: SINGLE_TAX, ...overrides })
}

/** The couple's answers with their tax section. */
export function taxedCoupleBody(overrides: Record<string, unknown> = {}): SetupEdit {
	return coupleBody({ tax: COUPLE_TAX, ...overrides })
}
