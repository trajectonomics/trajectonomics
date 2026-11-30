import { expect, test } from "bun:test"
import { render } from "svelte/server"
import type {
	HouseholdDocument,
	ScenarioDocument,
	ScenarioShow,
	TaxProfile,
	TaxYear,
} from "../../lib/contract"
import { brandHouseholdHash } from "../../lib/contract/household-hash.test-support"
import { ONE_PLAN_MVP } from "../../lib/view/mvp"
import { planDocument } from "../../lib/view/plan-items/fixtures.test-support"
import { plainYear } from "../../lib/view/tax/brackets.test-support"
import TaxProfileCard from "./TaxProfileCard.svelte"

const HASH = `jcs1:sha256:${"0123456789abcdef".repeat(4)}`

const PROFILE: TaxProfile = {
	tax: "th-2026",
	filingStatus: "married_separate",
	children: 0,
	childrenAtHigherRate: 0,
	claimsHolder: "me",
	parents: 2,
	lifeInsurance: 15000,
	returns: {
		me: { children: 0, childrenAtHigherRate: 0, parents: 2, lifeInsurance: 15000 },
		partner: { children: 0, childrenAtHigherRate: 0, lifeInsurance: 12000 },
	},
}

const HOUSEHOLD: HouseholdDocument = {
	schemaVersion: 2,
	people: [
		{ id: "me", role: "holder", born: "1990-06", lifeExpectancy: 90 },
		{ id: "partner", role: "partner", born: "1992-02", lifeExpectancy: 88 },
	],
	anchors: [],
	owners: [],
}

const SWAPPED: HouseholdDocument = {
	...HOUSEHOLD,
	people: [
		{ id: "partner", role: "holder", born: "1992-02", lifeExpectancy: 88 },
		{ id: "me", role: "partner", born: "1990-06", lifeExpectancy: 90 },
	],
	owners: [{ path: "flows.salary", person: "partner" }],
}

function labelled(): ScenarioDocument {
	const plan = planDocument()
	return {
		...plan,
		flows: plan.flows.map((flow) =>
			flow.kind === "income" ? { ...flow, label: "income.section40_1" } : flow,
		),
	}
}

function show(household: HouseholdDocument): ScenarioShow["scenario"] {
	return {
		id: "id",
		name: "base",
		contentHash: HASH,
		householdHash: brandHouseholdHash(HASH),
		forkedFrom: null,
		version: 1,
		createdAt: "2026-11-01T00:00:00Z",
		updatedAt: "2026-11-01T00:00:00Z",
		document: {
			...labelled(),
			levies: [{ id: "th-2026-pit@me" }, { id: "th-2026-pit@partner" }],
		},
		household,
		tax: PROFILE,
		taxed: true,
		taxAllowances: {
			stated: ["parents", "lifeInsurance"],
			notStated: [
				"children",
				"healthInsurance",
				"mortgageInterest",
				"retirementContributions",
				"thaiEsg",
			],
		},
	}
}

const FILERS: readonly TaxYear[] = [
	plainYear({ filer: "me", levy: "th-2026-pit@me" }),
	plainYear({ filer: "partner", levy: "th-2026-pit@partner" }),
]

const card = (household: HouseholdDocument): string =>
	render(TaxProfileCard, {
		props: { name: "base", show: show(household), editable: true, years: FILERS },
	}).body

test.skipIf(ONE_PLAN_MVP)(
	"disable the not-stated buttons of flat claims, and name the earlier holder on them",
	() => {
		const body = card(SWAPPED)
		expect(body).toMatch(
			/<button[^>]*disabled=""[^>]*>\s*Your partner(?:&#39;|')s health insurance premiums\s*<\/button>/,
		)
		expect(body).toMatch(/<button[^>]*disabled=""[^>]*>\s*Children\s*<\/button>/)
		expect(body).toContain('href="/optimize/allowances/"')
		expect(body).toContain("ThaiESG contributions")
	},
)
