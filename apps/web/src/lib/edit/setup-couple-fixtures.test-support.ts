/** The couple's answers, for the tests that need a partner, shared costs, an owned Account, `married` and a pot. */

import type { SetupEdit } from "./setup-edit"
import { ACCOUNT, CHILD, HOLDER, setupBody } from "./setup-fixtures.test-support"

/** The same answers with a partner. */
export function coupleBody(overrides: Record<string, unknown> = {}): SetupEdit {
	return setupBody({
		people: [
			HOLDER,
			CHILD,
			{
				id: "partner",
				name: "Ton",
				role: "partner",
				born: "2002-03",
				lifeExpectancy: 85,
				gender: "man",
				work: "tech",
			},
		],
		incomes: [
			{
				id: "in-1",
				label: "Salary",
				amount: "30000",
				frequency: "monthly",
				earned: true,
				owner: "me",
			},
			{
				id: "in-4",
				label: "Earnings",
				amount: "28000",
				frequency: "monthly",
				earned: true,
				owner: "partner",
			},
		],
		costs: [
			{
				id: "out-2",
				label: "Costs for Mai",
				amount: "8000",
				frequency: "monthly",
				owner: "shared",
				until: { person: "dep-1", age: 22 },
			},
			{
				id: "out-3",
				label: "Food",
				amount: "6000",
				frequency: "monthly",
				owner: "partner",
				until: { person: "dep-1", at: "lifeEnd" },
			},
		],
		accountOwners: [{ account: ACCOUNT, person: "partner" }],
		married: true,
		pot: [
			{ person: "me", amount: "15000" },
			{ person: "partner", amount: "14000" },
		],
		...overrides,
	})
}
