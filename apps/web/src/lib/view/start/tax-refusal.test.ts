import { describe, expect, test } from "bun:test"
import { coupleBody } from "../../edit/setup-couple-fixtures.test-support"
import { setupBody } from "../../edit/setup-fixtures.test-support"
import { COUPLE_TAX } from "../../edit/setup-tax-fixtures.test-support"
import { taxModel } from "./tax"
import { taxFieldId, taxRefusalAbove } from "./tax-refusal"

const COUPLE = taxModel(coupleBody({ tax: COUPLE_TAX }))

describe("where a refused Tax save shows", () => {
	test("puts a claim on its card, and a Flow's label on its row", () => {
		expect(taxFieldId(COUPLE, "socialSecurity")).toBe("tax-ss-me")
		expect(taxFieldId(COUPLE, "children")).toBe("tax-children-me")
		expect(taxFieldId(COUPLE, "parents")).toBeNull()
		expect(taxFieldId(COUPLE, "in-1")).toBe("tax-kind-in-1")
		expect(taxFieldId(COUPLE, "filing")).toBe("tax-filing")
	})

	test("puts a disclosure amount on its field, and the disclosure only where a parent is", () => {
		expect(taxFieldId(COUPLE, "lifeInsurance")).toBe("tax-extra-life")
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
		expect(taxFieldId(taxModel(body), "parentHealthInsurance")).toBe("tax-extra-parent-health")
	})

	test("leaves a whole-tax or an unknown key above Next, and draws no card message for it", () => {
		const refusal = { row: "tax", message: "No.", hint: null, fromCli: true }
		expect(taxFieldId(COUPLE, "tax")).toBeNull()
		expect(taxRefusalAbove(COUPLE, refusal)).toEqual(refusal)
		const onField = { row: "socialSecurity", message: "No.", hint: null, fromCli: true }
		expect(taxRefusalAbove(COUPLE, onField)).toBeNull()
		expect(taxRefusalAbove(COUPLE, null)).toBeNull()
	})

	test("names no filing field for a single person, where the question is not drawn", () => {
		expect(taxFieldId(taxModel(setupBody()), "filing")).toBeNull()
	})
})
