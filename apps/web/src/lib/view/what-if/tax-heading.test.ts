import { describe, expect, test } from "bun:test"
import { householdOf, personNames } from "../item-names"
import { DEMO, DEMO_COMPARE, demoLens, separateCompare } from "./fixtures.test-support"
import { overviewExtras } from "./overview"
import { taxYearHeading, taxYearTriples } from "./tax"

/** The headings of the Demo's tax years for the compare given, in the order the what-if lists them. */
function headings(compare = DEMO_COMPARE): string[] {
	return taxYearTriples(compare).map((year) => taxYearHeading(year))
}

describe("a tax year's heading", () => {
	test("the Overview's first tax year names its Filer when the plan files separately", () => {
		const lens = demoLens(separateCompare(), "separate")
		const people = personNames(householdOf(DEMO, "separate"))
		const extras = overviewExtras(lens, null, null, people)
		expect(extras.tax?.label).toBe("You: tax for 2026")
	})

	test("a joint Return names no Filer", () => {
		expect(headings()[0]).toBe("Tax for 2026")
	})
})
