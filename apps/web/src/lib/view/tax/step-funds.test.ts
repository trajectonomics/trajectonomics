import { describe, expect, test } from "bun:test"
import type { AllowanceRow, ProjectionAllowances } from "../../contract"
import { GOLDEN_ALLOWANCES } from "../allowances/fixtures.test-support"
import { STOP_WORDS } from "../allowances/words"
import { NO_PEOPLE } from "../item-names"
import { fundSteps } from "./step-funds"

function stated<T>(value: T | undefined): T {
	if (value === undefined) throw new Error("the golden has a first year and row")
	return value
}

const FIRST = stated(GOLDEN_ALLOWANCES.taxYears[0])
const ROW = stated(GOLDEN_ALLOWANCES.allowances[0])

function row(over: Partial<AllowanceRow> = {}): AllowanceRow {
	return { ...ROW, ...over }
}

function data(rows: readonly AllowanceRow[], saving = FIRST.saving): ProjectionAllowances {
	return {
		...GOLDEN_ALLOWANCES,
		taxYears: [{ ...FIRST, saving }],
		allowances: [...rows],
	}
}

const read = (rows: readonly AllowanceRow[], saving?: string) =>
	fundSteps(data(rows, saving), null, FIRST.from, NO_PEOPLE, null)

describe("fund steps", () => {
	test("names each fund, carries the CLI's extra and saving, and states the year's saving", () => {
		const result = read([
			row(),
			row({ label: "allowance.thai_esg", extra: "180000.00", saving: "10800.00" }),
		])
		expect(result.saving).toBe("28100.00")
		expect(result.steps.map((step) => step.key)).toEqual([
			"fund:allowance.retirement.rmf",
			"fund:allowance.thai_esg",
		])
		expect(result.steps.map((step) => step.name)).toEqual(["RMF", "ThaiESG"])
		expect(result.steps[0]).toMatchObject({
			kind: "fund",
			state: "todo",
			extra: "170000.00",
			saving: "17300.00",
			person: null,
			href: "/optimize/allowances/",
		})
	})

	test("leaves out SSF and rows that state no amount at all", () => {
		const result = read([
			row({ label: "allowance.retirement.ssf", extra: "99999.00" }),
			row({
				label: "allowance.retirement.pvd",
				planned: "0.00",
				extra: "0.00",
				saving: "0.00",
			}),
			row(),
		])
		expect(result.steps.map((step) => step.key)).toEqual(["fund:allowance.retirement.rmf"])
	})

	test("a row with no saving left is done, with its reason and no figure", () => {
		const result = read([row({ saving: "0.00", stoppedBy: "budget" })])
		expect(result.steps[0]).toMatchObject({
			state: "done",
			saving: null,
			why: STOP_WORDS.budget,
		})
	})

	test("a year the read does not state gives no steps and no saving", () => {
		const result = fundSteps(data([row()]), null, "2020-01-01", NO_PEOPLE, null)
		expect(result).toEqual({ steps: [], saving: null })
	})

	test("a year saving nothing states no header figure", () => {
		expect(read([row()], "0.00").saving).toBeNull()
	})
})
