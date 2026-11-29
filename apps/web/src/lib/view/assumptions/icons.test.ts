import { describe, expect, test } from "bun:test"
import { type AssumptionSection, assumptionSectionIcon } from "./icons"

const SECTIONS: readonly AssumptionSection[] = ["prices", "accounts", "chance"]

describe("the Assumptions section's icon", () => {
	test("draws one of the navigation's icons for every section, and a different one for each", () => {
		const icons = SECTIONS.map(assumptionSectionIcon)
		expect(icons).toEqual(["trending-up", "wallet", "target"])
		expect(new Set(icons).size).toBe(SECTIONS.length)
	})
})
