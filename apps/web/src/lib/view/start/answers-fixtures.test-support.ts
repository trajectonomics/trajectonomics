/** The couple's stored answers for the read-back tests: the household, its owners, the pot and the plan's Flows. */
import type { HouseholdDocument, ScenarioDocument, Snapshot } from "../../contract"
import { planLedger } from "./route-fixtures.test-support"

export const AS_OF = "2026-11-30"
export const ACCOUNT = "01a22d16-ac9e-70fa-9605-93382313e302"
export const HASH = "jcs1:sha256:abc"
export const HOUSEHOLD_HASH = "jcs1:sha256:def"

const HOLDER = {
	id: "me",
	displayLabel: "Ploy",
	role: "holder" as const,
	born: "2003-06",
	lifeExpectancy: 90,
	gender: "woman" as const,
	work: "teacher" as const,
}
const CHILD = {
	id: "dep-1",
	displayLabel: "Mai",
	role: "dependent" as const,
	relation: "child" as const,
	born: "2021-06",
	lifeExpectancy: 90,
}
const PARTNER = {
	id: "partner",
	displayLabel: "Ton",
	role: "partner" as const,
	born: "2002-03",
	lifeExpectancy: 85,
	gender: "man" as const,
	work: "tech" as const,
}

export const HOUSEHOLD: HouseholdDocument = {
	schemaVersion: 3,
	people: [HOLDER, CHILD, PARTNER],
	anchors: [
		{ path: "milestones.stop-work.criteria.age.on", person: "me", age: 55 },
		{ path: "flows.out-2.end", person: "dep-1", age: 22 },
		{ path: "flows.out-3.end", person: "dep-1", at: "lifeEnd" },
	],
	owners: [
		{ path: "flows.in-1", person: "me" },
		{ path: "flows.in-4", person: "partner" },
		{ path: "flows.out-2", person: "shared" },
		{ path: "flows.out-3", person: "partner" },
		{ path: `accounts.${ACCOUNT}`, person: "partner" },
	],
	married: true,
	pot: [
		{ person: "me", amount: "15000", frequency: "monthly" },
		{ person: "partner", amount: "14000", frequency: "monthly" },
	],
}

export const FLOWS: ScenarioDocument["flows"] = [
	{
		id: "in-1",
		kind: "income",
		displayLabel: "Salary",
		amount: "30000.00",
		frequency: "monthly",
		start: AS_OF,
		earned: true,
	},
	{
		id: "in-4",
		kind: "income",
		displayLabel: "Bonus",
		amount: "60000.00",
		frequency: "annual",
		start: AS_OF,
		earned: false,
	},
	{
		id: "out-2",
		kind: "expense",
		displayLabel: "Costs for Mai",
		amount: "8000.00",
		frequency: "monthly",
		start: AS_OF,
	},
	{
		id: "out-3",
		kind: "expense",
		displayLabel: "Food",
		amount: "6000.00",
		frequency: "monthly",
		start: AS_OF,
	},
]

/** A Snapshot whose main plan is the stored couple. */
export function coupleSnapshot(): Snapshot {
	return planLedger({ parts: { household: HOUSEHOLD, flows: FLOWS } })
}
