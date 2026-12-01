/** Shared fixtures for the save-setup tests: the CLI's decimal template and one single person's answers. */
import { type SetupEdit, setupEditSchema } from "./setup-edit"

/** A content hash the page read, as the Snapshot states it. */
export const SETUP_HASH = `jcs1:sha256:${"0123456789abcdef".repeat(4)}`
export const SETUP_HOUSEHOLD_HASH = `jcs1:sha256:${"fedcba9876543210".repeat(4)}`

/** An Account id the ledger states. */
export const ACCOUNT = "01a22d16-ac9e-70fa-9605-93382313e302"

/** A decimal template as `traj scenario apply --template --as-of --decimal` prints it. */
export const TEMPLATE = JSON.stringify(
	{
		schemaVersion: 4,
		currency: "THB",
		economy: { inflation: 250 },
		accounts: [{ id: "cash", kind: "asset", rate: 0 }],
		flows: [
			{
				id: "salary",
				kind: "income",
				earned: true,
				amount: "100000",
				frequency: "monthly",
				start: "2026-12-01",
				growth: "inflation",
			},
		],
		cashflow: { surplus: [{ account: "cash" }], contribute: [], withdraw: [] },
	},
	null,
	2,
)

/** The holder the single person's answers name. */
export const HOLDER = {
	id: "me",
	name: "Ploy",
	role: "holder",
	born: "2003-06",
	lifeExpectancy: 90,
	gender: "woman",
	work: "teacher",
}

/** The child the single person's answers name. */
export const CHILD = {
	id: "dep-1",
	name: "Mai",
	role: "dependent",
	relation: "child",
	born: "2021-06",
	lifeExpectancy: 90,
}

/** One person and a child: two incomes, two costs, a stop age, and no partner. */
export function setupBody(overrides: Record<string, unknown> = {}): SetupEdit {
	return setupEditSchema.parse({
		kind: "save-setup",
		plan: "My plan",
		asOf: "2026-12-01",
		expect: { contentHash: null, householdHash: null },
		tax: null,
		people: [HOLDER, CHILD],
		pot: [],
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
				label: "Bonus",
				amount: "60000",
				frequency: "annual",
				earned: false,
				owner: "me",
			},
		],
		costs: [
			{
				id: "out-2",
				label: "Costs for Mai",
				amount: "8000",
				frequency: "monthly",
				owner: "me",
				until: { person: "dep-1", age: 22 },
			},
			{
				id: "out-3",
				label: "Food",
				amount: "6000",
				frequency: "monthly",
				owner: "me",
				until: { person: "dep-1", at: "lifeEnd" },
			},
			{ id: "out-5", label: "Home & rent", amount: "9000", frequency: "monthly", owner: "me" },
		],
		accountOwners: [],
		stopAge: 55,
		...overrides,
	})
}
