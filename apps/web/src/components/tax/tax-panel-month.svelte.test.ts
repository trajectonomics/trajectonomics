import { describe, expect, test } from "bun:test"
import { ok, projectionRun } from "../../lib/view/compare/projection.test-support"
import { walkedYear } from "../../lib/view/tax/brackets.test-support"
import { panel } from "./tax-panel.test-support"

const LATER = {
	from: "2030-01-01",
	to: "2030-12-31",
	settlementDate: "2031-03-31",
	owed: "120000.00",
}

/** One Return with a year in 2026 and another in 2030: the month alone picks which is shown. */
const TWO_YEARS = projectionRun({
	asOf: "2026-10-31",
	taxYears: [walkedYear(), walkedYear(LATER)],
})

/** A separate filing whose `me` Return states 2026 and 2030, and whose partner states 2026 alone. */
const SEPARATE = projectionRun({
	asOf: "2026-10-31",
	taxYears: [
		walkedYear({ filer: "me", levy: "th-2026-pit@me", owed: "90000.00" }),
		walkedYear({ filer: "me", levy: "th-2026-pit@me", ...LATER }),
		walkedYear({ filer: "partner", levy: "th-2026-pit@partner", owed: "4600.00" }),
	],
})

/** The Tax page's panel at one month, for one plan's projection. */
function page(month: string, run = TWO_YEARS, returned = ""): string {
	return panel({ base: ok(run) }, "base", {}, {}, {}, returned, ["base"], month)
}

describe("the month the Tax page shows", () => {
	test("the body names the year the month picks, for a plan's one Return", () => {
		expect(page("2030-06")).toContain("Tax for 2030")
		expect(page("2030-06")).not.toContain("Tax for 2026")
	})

	test("the body names the year the month picks for a separate Return too", () => {
		expect(page("2030-06", SEPARATE, "me")).toContain("Tax for 2030")
		expect(page("2030-06", SEPARATE, "me")).not.toContain("Tax for 2026")
	})

	test("the focus point follows the month as well", () => {
		expect(page("2030-06")).toContain("How much tax for 2030?")
		expect(page("2030-06")).not.toContain("How much tax for 2026?")
	})

	test("says the sentence of a month before the first tax year", () => {
		expect(page("2025-03")).toContain("Tax is projected from 2026, so this is 2026.")
	})
})

describe("the heading over the shown year", () => {
	test("says This tax year when the year holds the viewing and the As-of month", () => {
		expect(page("2026-10")).toContain(">This tax year</h2>")
	})

	test("says Tax year for a later month, and not This tax year", () => {
		expect(page("2030-06")).toContain(">Tax year</h2>")
		expect(page("2030-06")).not.toContain(">This tax year</h2>")
	})

	test("says Tax year for a month before the years, even though it shows the As-of year", () => {
		expect(page("2025-03")).toContain(">Tax year</h2>")
		expect(page("2025-03")).not.toContain(">This tax year</h2>")
	})
})
