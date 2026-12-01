import { describe, expect, test } from "bun:test"
import type { HouseholdDocument, ScenarioShow, TaxProfile } from "../contract"
import { brandHouseholdHash } from "../contract/household-hash.test-support"
import { coupleBody } from "./setup-couple-fixtures.test-support"
import { setupEditSchema } from "./setup-edit"
import { taxAnswersOf } from "./setup-tax-answers"

type Shown = ScenarioShow["scenario"]
type Flow = Shown["document"]["flows"][number]

/** The two adults of the couple, one income each. */
function couplePeople(): HouseholdDocument {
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
		married: true,
	}
}

/** An income Flow carrying its stored tax label. */
function income(id: string, label: string): Flow {
	return { id, kind: "income", frequency: "monthly", start: "2026-12-01", label }
}

/** The `scenario show` of a plan whose stored profile is `profile`. */
function shown(profile: TaxProfile): Shown {
	return {
		id: "id",
		name: "My plan",
		contentHash: "jcs1:sha256:abc",
		forkedFrom: null,
		version: 1,
		createdAt: "2026-11-30T00:00:00.000Z",
		updatedAt: "2026-11-30T00:00:00.000Z",
		document: {
			currency: "THB",
			accounts: [],
			flows: [
				income("in-1", "income.section40_1@me"),
				income("in-4", "income.section40_1@partner"),
			],
		},
		household: couplePeople(),
		householdHash: brandHouseholdHash("jcs1:sha256:def"),
		tax: profile,
		taxed: true,
	}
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

describe("the tax answers read back from a stored profile", () => {
	test("the flat keys belong to the recorded holder, and the other person's come from returns", () => {
		const swapped: TaxProfile = {
			...SEPARATE,
			children: 2,
			childrenAtHigherRate: 1,
			claimsHolder: "partner",
			returns: { me: FLAT, partner: { children: 0, childrenAtHigherRate: 0 } },
		}
		const answers = taxAnswersOf(shown(swapped))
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

	test("a joint profile still holding the partner's Return reads it back as stored, so the next save refuses it", () => {
		const switched: TaxProfile = { ...JOINT, returns: { partner: FLAT } }
		const answers = taxAnswersOf(shown(switched))
		expect(answers?.returns).toEqual([
			{
				person: "me",
				claims: { children: "1", childrenAtHigherRate: "1", socialSecurity: "10500" },
			},
			{
				person: "partner",
				claims: { children: "1", childrenAtHigherRate: "1", socialSecurity: "10500" },
			},
		])
		if (answers === null) throw new Error("the stored profile states answers")
		const refused = setupEditSchema.safeParse({
			...coupleBody(),
			tax: { ...answers, filing: "joint" },
		})
		expect(refused.error?.issues[0]?.path).toEqual(["tax", "returns", 1])
		expect(refused.error?.issues[0]?.message).toContain("Ton")
	})
})
