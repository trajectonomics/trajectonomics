import type { HouseholdDocument, ScenarioDocument } from "../../contract"
import type { MilestoneBuildContext } from "./check"

/** A plan that holds a Milestone of each kind, a Flow and a payout that name one, and a household that pins two dates to ages. */
export const DOC: ScenarioDocument = {
	currency: "THB",
	accounts: [
		{ id: "cash", kind: "asset", rate: 0 },
		{ id: "home", kind: "asset", rate: 0 },
		{
			id: "fund",
			kind: "asset",
			rate: 0,
			payout: { bps: "2.00", frequency: "monthly", rounding: "halfUp", endAt: "retire" },
		},
		{ id: "loan", kind: "liability", rate: 0 },
	],
	flows: [
		{
			id: "salary",
			displayLabel: "Salary",
			kind: "income",
			frequency: "monthly",
			start: "2026-01-01",
			endAt: "retire",
		},
		{
			id: "rent",
			displayLabel: "Rent",
			kind: "expense",
			frequency: "monthly",
			start: "2026-01-01",
			startAt: "stop-work",
		},
	],
	milestones: [
		{
			id: "retire",
			displayLabel: "Retire",
			combine: "any",
			criteria: [
				{ id: "age", kind: "date", on: "2045-01-01" },
				{ id: "after", kind: "milestone", milestone: "stop-work", months: 6 },
			],
		},
		{
			id: "stop-work",
			displayLabel: "Stop work",
			combine: "all",
			criteria: [{ id: "age", kind: "date", on: "2026-10-31" }],
		},
		{
			id: "ten-million",
			displayLabel: "10M net worth",
			combine: "all",
			criteria: [
				{
					id: "wealth",
					kind: "metric",
					metric: "netWorth",
					op: "atLeast",
					amount: "10000000.00",
					terms: "nominal",
				},
			],
		},
		{
			id: "double",
			displayLabel: "Double",
			combine: "all",
			criteria: [
				{
					id: "multiple",
					kind: "multiple",
					metric: { accounts: ["home"] },
					op: "atLeast",
					base: "netWorth",
					num: 25,
					den: 10,
					terms: "real",
				},
			],
		},
	],
}

/** The stop-work Milestone the guided plan writes, whose date its household anchor pins to the holder's age. */
export const STOP_WORK_ENTRY = DOC.milestones?.[1]

/** The plan's household: one person, and an anchor on each of the two date Criteria. */
export const HOUSEHOLD: HouseholdDocument = {
	schemaVersion: 1,
	people: [{ id: "me", role: "holder", born: "1990-06", lifeExpectancy: 90 }],
	anchors: [
		{ path: "milestones.stop-work.criteria.age.on", person: "me", age: 60 },
		{ path: "milestones.retire.criteria.age.on", person: "me", age: 65 },
	],
}

/** What a build is made against: the plan's Accounts and people, the stored Milestone, the other ids and the As-of. */
export const CONTEXT: MilestoneBuildContext = {
	stored: null,
	otherIds: ["retire", "stop-work", "ten-million", "double"],
	accountIds: ["cash", "home", "fund", "loan"],
	personIds: ["me"],
	household: HOUSEHOLD,
	asOf: "2026-10-31",
}
