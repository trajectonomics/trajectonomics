import { describe, expect, test } from "bun:test"
import type { HouseholdDocument, ScenarioShow, TaxProfile } from "../contract"
import { brandHouseholdHash } from "../contract/household-hash.test-support"
import { coupleBody } from "./setup-couple-fixtures.test-support"
import type { SetupEdit, SetupTax } from "./setup-edit"
import { taxAnswersOf } from "./setup-tax-answers"
import { setupTaxCommands } from "./setup-tax-argv"
import {
	COUPLE_TAX,
	SINGLE_TAX,
	taxedBody,
	taxedCoupleBody,
} from "./setup-tax-fixtures.test-support"

type Shown = ScenarioShow["scenario"]
type Flow = Shown["document"]["flows"][number]

/** The two adults of the couple, one income each. */
function couplePeople(married: boolean): HouseholdDocument {
	return {
		schemaVersion: 3,
		people: [
			{ id: "me", role: "holder", born: "2003-06", lifeExpectancy: 90 },
			{ id: "partner", role: "partner", born: "2002-03", lifeExpectancy: 85 },
		],
		anchors: [],
		owners: [
			{ path: "flows.in-1", person: "me" },
			{ path: "flows.in-4", person: "partner" },
		],
		...(married ? { married: true as const } : {}),
	}
}

/** The single person's household, with the child. */
function singlePerson(): HouseholdDocument {
	return {
		schemaVersion: 3,
		people: [
			{ id: "me", role: "holder", born: "2003-06", lifeExpectancy: 90 },
			{ id: "dep-1", role: "dependent", relation: "child", born: "2021-06", lifeExpectancy: 90 },
		],
		anchors: [],
		owners: [],
	}
}

/** An income Flow carrying its stored tax label. */
function income(id: string, label: string): Flow {
	return { id, kind: "income", frequency: "monthly", start: "2026-12-01", label }
}

/** The `scenario show` of a plan whose stored profile is `profile`. */
function shown(profile: TaxProfile, household: HouseholdDocument, flows: Flow[]): Shown {
	return {
		id: "id",
		name: "My plan",
		contentHash: "jcs1:sha256:abc",
		forkedFrom: null,
		version: 1,
		createdAt: "2026-11-30T00:00:00.000Z",
		updatedAt: "2026-11-30T00:00:00.000Z",
		document: { currency: "THB", accounts: [], flows },
		household,
		householdHash: brandHouseholdHash("jcs1:sha256:def"),
		tax: profile,
		taxed: true,
	}
}

/** The status the body derives, read from its tax argv. */
function statusOf(body: SetupEdit): string | undefined {
	const [dry] = setupTaxCommands(body)
	const at = dry?.argv.indexOf("--filing-status") ?? -1
	return at < 0 ? undefined : dry?.argv[at + 1]
}

/** One round trip: the answers, the body they come from, and the profile the CLI stores for it. */
interface Round {
	readonly answers: SetupTax
	readonly body: SetupEdit
	readonly status: string
	readonly profile: TaxProfile
	readonly household: HouseholdDocument
	readonly flows: Flow[]
}

const FLAT = { children: 1, childrenAtHigherRate: 1, socialSecurity: 10500 }
const SEPARATE: TaxProfile = {
	tax: "th-2026",
	filingStatus: "married_separate",
	...FLAT,
	claimsHolder: "me",
	returns: { me: FLAT, partner: FLAT },
}
const JOINT: TaxProfile = {
	tax: "th-2026",
	filingStatus: "married_joint",
	...FLAT,
	claimsHolder: "me",
}
const SINGLE: TaxProfile = { tax: "th-2026", filingStatus: "single", ...FLAT }

/** The one-return answers of a couple or a lone person: the same claims, under one person. */
function oneReturn(
	person: string,
	filing: "separate" | "joint",
	labels: SetupTax["labels"],
): SetupTax {
	return {
		filing,
		labels,
		returns: [
			{ person, claims: { socialSecurity: "10500", children: "1", childrenAtHigherRate: "1" } },
		],
	}
}

const LABELS = COUPLE_TAX.labels

const ROUNDS: readonly Round[] = [
	{
		answers: SINGLE_TAX,
		body: taxedBody(),
		status: "single",
		profile: SINGLE,
		household: singlePerson(),
		flows: [income("in-1", "income.section40_1"), income("in-4", "income.section40_1")],
	},
	{
		answers: COUPLE_TAX,
		body: taxedCoupleBody(),
		status: "married_separate",
		profile: SEPARATE,
		household: couplePeople(true),
		flows: [income("in-1", "income.section40_1@me"), income("in-4", "income.section40_1@partner")],
	},
	{
		answers: oneReturn("me", "joint", LABELS),
		body: taxedCoupleBody({ tax: { ...COUPLE_TAX, filing: "joint" } }),
		status: "married_joint",
		profile: JOINT,
		household: couplePeople(true),
		flows: [income("in-1", "income.section40_1@me"), income("in-4", "income.section40_1@partner")],
	},
	{
		answers: oneReturn("partner", "separate", [{ flow: "in-1", label: "income.section40_1" }]),
		body: taxedCoupleBody({
			incomes: [coupleBody().incomes[0]].filter((income) => income !== undefined),
			tax: {
				...COUPLE_TAX,
				labels: [{ flow: "in-1", label: "income.section40_1" }],
				returns: [{ person: "partner", claims: { socialSecurity: "10500" } }],
			},
		}),
		status: "married_no_income_spouse",
		profile: { tax: "th-2026", filingStatus: "married_no_income_spouse", ...FLAT },
		household: { ...couplePeople(true), owners: [{ path: "flows.in-1", person: "partner" }] },
		flows: [income("in-1", "income.section40_1")],
	},
]

describe("the tax answers read back from scenario show", () => {
	for (const round of ROUNDS) {
		test(`the ${round.status} answers round-trip through their argv and stored profile`, () => {
			expect(statusOf(round.body)).toBe(round.status)
			expect(taxAnswersOf(shown(round.profile, round.household, round.flows))).toEqual(
				round.answers,
			)
		})
	}

	test("a plan with no stored profile reads no answers, and a flow with no label none either", () => {
		const bare = { ...shown(SINGLE, singlePerson(), [income("in-1", "income.section40_1")]) }
		expect(taxAnswersOf({ ...bare, tax: null })).toBeNull()
		const unlabelled = shown({ ...SINGLE }, singlePerson(), [
			{ id: "in-1", kind: "income", frequency: "monthly", start: "2026-12-01" },
		])
		expect(taxAnswersOf(unlabelled)?.labels).toEqual([])
	})

	test("the flat keys belong to the recorded holder, and the other person's come from returns", () => {
		const swapped: TaxProfile = {
			...SEPARATE,
			children: 2,
			childrenAtHigherRate: 1,
			claimsHolder: "partner",
			returns: { me: FLAT, partner: { children: 0, childrenAtHigherRate: 0 } },
		}
		const answers = taxAnswersOf(
			shown(swapped, couplePeople(true), [
				income("in-1", "income.section40_1@me"),
				income("in-4", "income.section40_1@partner"),
			]),
		)
		expect(answers?.returns).toEqual([
			{
				person: "me",
				claims: { children: "1", childrenAtHigherRate: "1", socialSecurity: "10500" },
			},
			{
				person: "partner",
				claims: { children: "2", childrenAtHigherRate: "1", socialSecurity: "10500" },
			},
		])
	})
})
