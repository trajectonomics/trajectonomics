import { describe, expect, test } from "bun:test"
import type { ProjectionRun } from "../../contract"
import { DEMO } from "../what-if/fixtures.test-support"
import { withdrawalsFocusView } from "./focus"
import { withdrawalsView } from "./view"

const BASE = (() => {
	const read = DEMO.reads.projections["base"]
	if (read === undefined || !read.ok) throw new Error("the Demo has base")
	return read.data
})()

/** The focus of the first rule at a month, of a run whose years and end the test can set. */
function focusAt(run: ProjectionRun, month: string) {
	return withdrawalsFocusView(withdrawalsView(run, null), "both", false, month)
}

/** The Demo's base run with its last Rule year and its end moved to a run-out on the first of Feb 2053. */
function ranOut(): ProjectionRun {
	const copy = structuredClone(BASE)
	const table = copy.tables.find((one) => one.name === "spendingRules")
	if (table?.name !== "spendingRules") throw new Error("base has a spending rule")
	table.rows.at(-1)!.date = "2053-02-01"
	copy.runsOut = { date: "2053-02-01", unmet: "1.00" }
	return copy
}

describe("the first rule's focus at a viewing month (web ADR 0033)", () => {
	test("a month before the first Rule year shows it as the first year, with the sentence", () => {
		const focus = focusAt(BASE, "2026-10")
		expect(focus?.amount).toBe("862256.24")
		expect(focus?.picked).toBe("Jun 2050")
		expect(focus?.active).toBe(0)
		expect(focus?.sentence).toBe("The rule starts in Jun 2050, so this is its first year.")
	})

	test("a month in the first Rule year shows that year and has no sentence", () => {
		const focus = focusAt(BASE, "2050-06")
		expect(focus?.amount).toBe("862256.24")
		expect(focus?.active).toBe(0)
		expect(focus?.sentence).toBeNull()
	})

	test("a month in a middle Rule year picks that year's row", () => {
		const focus = focusAt(BASE, "2051-06")
		expect(focus?.amount).toBe("888123.93")
		expect(focus?.picked).toBe("Jun 2051")
		expect(focus?.active).toBe(1)
		expect(focus?.sentence).toBeNull()
	})

	test("a month in the last Rule year picks it, up to the horizon", () => {
		const focus = focusAt(BASE, "2053-12")
		expect(focus?.amount).toBe("763190.64")
		expect(focus?.picked).toBe("Jun 2053")
		expect(focus?.active).toBe(3)
		expect(focus?.sentence).toBeNull()
	})

	test("the month after a run-out shows the last year and says the plan ran out", () => {
		const focus = focusAt(ranOut(), "2053-03")
		expect(focus?.picked).toBe("Feb 2053")
		expect(focus?.sentence).toBe("The plan runs out on 1 Feb 2053, so this is its last year.")
	})

	test("the month after a plan that ends without running out shows its last year", () => {
		const focus = focusAt({ ...BASE, horizon: "2053-06-30" }, "2053-12")
		expect(focus?.sentence).toBe("The plan ends on 30 Jun 2053, so this is its last year.")
	})
})
