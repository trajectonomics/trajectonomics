import { describe, expect, test } from "bun:test"
import { coupleBody } from "../../edit/setup-couple-fixtures.test-support"
import { CHILD, setupBody } from "../../edit/setup-fixtures.test-support"
import { COUPLE_TAX } from "../../edit/setup-tax-fixtures.test-support"
import { taxModel } from "./tax"
import { taxFieldId, taxRefusalAbove } from "./tax-refusal"

const COUPLE = taxModel(coupleBody({ tax: COUPLE_TAX }))

describe("where a refused Tax save shows", () => {
	test("puts a claim on its card, and a Flow's label on its row", () => {
		expect(taxFieldId(COUPLE, "socialSecurity")).toBe("tax-ss-me")
		expect(taxFieldId(COUPLE, "children")).toBe("tax-children-me")
		expect(taxFieldId(COUPLE, "parents")).toBeNull()
		expect(taxFieldId(COUPLE, "in-1")).toBe("tax-kind-me-in-1")
		expect(taxFieldId(COUPLE, "filing")).toBe("tax-filing")
	})

	test("puts a disclosure amount on its field, and the disclosure only where a parent is", () => {
		expect(taxFieldId(COUPLE, "lifeInsurance")).toBe("tax-extra-me-life")
		expect(taxFieldId(COUPLE, "parentHealthInsurance")).toBeNull()
		const body = coupleBody({
			tax: COUPLE_TAX,
			people: [
				...coupleBody().people,
				{
					id: "dep-2",
					name: "Som",
					role: "dependent",
					relation: "parent",
					born: "1958-02",
					lifeExpectancy: 85,
				},
			],
		})
		expect(taxFieldId(taxModel(body), "parentHealthInsurance")).toBe("tax-extra-me-parent-health")
	})

	test("puts a partner's stored disclosure on the partner's own field", () => {
		const body = coupleBody({
			tax: {
				...COUPLE_TAX,
				returns: [
					COUPLE_TAX.returns[0]!,
					{
						person: "partner",
						claims: { ...COUPLE_TAX.returns[1]!.claims, parentHealthInsurance: "15000" },
					},
				],
			},
		})
		const model = taxModel(body)
		expect(taxFieldId(model, "parentHealthInsurance", ["partner"])).toBe(
			"tax-extra-partner-parent-health",
		)
	})

	test("leaves a whole-tax or an unknown key above Next, and draws no card message for it", () => {
		const refusal = { row: "tax", message: "No.", hint: null, fromCli: true }
		expect(taxFieldId(COUPLE, "tax")).toBeNull()
		expect(taxRefusalAbove(COUPLE, refusal)).toEqual(refusal)
		const onField = { row: "socialSecurity", message: "No.", hint: null, fromCli: true }
		expect(taxRefusalAbove(COUPLE, onField)).toBeNull()
		expect(taxRefusalAbove(COUPLE, null)).toBeNull()
	})

	test("places a partner's parents refusal on the partner's card, not the holder's", () => {
		const body = coupleBody({
			tax: COUPLE_TAX,
			people: [
				...coupleBody().people,
				{ ...CHILD, id: "dep-2", name: "Som", relation: "parent" as const, born: "1958-02" },
			],
		})
		const model = taxModel(body)
		expect(taxFieldId(model, "parents", ["partner"])).toBe("tax-parents-partner")
		expect(taxFieldId(model, "parents")).toBe("tax-parents-me")
	})

	test("puts a shared income's refusal on one card: the named person's, else the first", () => {
		const shared = { ...coupleBody().incomes[0]!, owner: "shared" as const }
		const model = taxModel(coupleBody({ tax: null, incomes: [shared] }))
		expect(taxFieldId(model, "in-1")).toBe("tax-kind-me-in-1")
		expect(taxFieldId(model, "in-1", ["partner"])).toBe("tax-kind-partner-in-1")
	})

	test("puts a refusal about a stored-only claim on its field, not above Next", () => {
		const stored = {
			socialSecurity: "10500",
			parents: "1",
			parentHealthInsurance: "15000",
		}
		const body = coupleBody({
			tax: {
				...COUPLE_TAX,
				labels: [
					{ flow: "in-1", label: "income.section40_2" },
					{ flow: "in-4", label: "income.section40_1" },
				],
				returns: [{ person: "me", claims: stored }, COUPLE_TAX.returns[1]!],
			},
		})
		const model = taxModel(body)
		expect(taxFieldId(model, "socialSecurity", ["me"])).toBe("tax-ss-me")
		expect(taxFieldId(model, "parents")).toBe("tax-parents-me")
		expect(taxFieldId(model, "parentHealthInsurance")).toBe("tax-extra-me-parent-health")
	})

	test("leaves a child refusal above Next when no card draws the children select", () => {
		const people = coupleBody().people.filter((one) => one.id !== "dep-1")
		const model = taxModel(coupleBody({ people, costs: [], tax: null }))
		expect(taxFieldId(model, "children")).toBeNull()
		expect(taxFieldId(model, "childrenAtHigherRate")).toBeNull()
	})

	test("names no filing field for a single person, where the question is not drawn", () => {
		expect(taxFieldId(taxModel(setupBody()), "filing")).toBeNull()
	})
})
