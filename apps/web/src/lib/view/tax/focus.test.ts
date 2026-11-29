import { describe, expect, test } from "bun:test"
import type { ProjectionAllowances } from "../../contract"
import { inYear } from "../allowances/fixtures.test-support"
import { projectionRun } from "../compare/projection.test-support"
import { plainYear, schedule, walkedYear } from "./brackets.test-support"
import { saveLabel, taxFocusView } from "./focus"

/** A projection whose first year is the walked 2026 tax year, and the golden allowances read in it. */
const RUN = projectionRun({
	asOf: "2026-10-31",
	taxYears: [walkedYear({ owed: "99000.00" })],
})
const ALLOWANCES = inYear("2026-10-31")

/** The golden as a separate filing read: one tax year per Filer, each with its own saving. */
function separate(savings: readonly [string, string]): ProjectionAllowances {
	const data = structuredClone(ALLOWANCES)
	const year = data.taxYears[0]
	if (year === undefined) throw new Error("the golden has a tax year")
	data.taxYears = [
		{ ...year, filer: "me", levy: "th-2026-pit@me", saving: savings[0] },
		{ ...year, filer: "partner", levy: "th-2026-pit@partner", saving: savings[1] },
	]
	return data
}

const SEPARATE_RUN = projectionRun({
	asOf: "2026-10-31",
	taxYears: [
		walkedYear({ filer: "me", levy: "th-2026-pit@me", owed: "90000.00" }),
		walkedYear({ filer: "partner", levy: "th-2026-pit@partner", owed: "4600.00" }),
	],
})

describe("taxFocusView", () => {
	test("states the year's tax, its due date and the saving, and stacks its brackets as a pyramid", () => {
		const view = taxFocusView(RUN, ALLOWANCES, false, "2026-10")
		if (view === null) throw new Error("the walked year has brackets")
		expect(view.label).toContain("How much tax for 2026?")
		expect(view.label).toContain("due 31 Mar 2027.")
		expect(view.label).toContain("You could still save")
		expect(view.due).toBe("31 Mar 2027")
		expect(view.refund).toBe(false)
		expect(view.pyramid?.bands.length).toBe(8)
		expect(view.pyramid?.topRate).toBe("10%")
		expect(view.pyramid?.share).toBe("3.12%")
		expect(view.pyramid?.bands.some((band) => band.reached)).toBe(true)
		expect(view.action?.href).toBe("/optimize/allowances/")
		expect(view.action?.label).toBe("Save up to 28.1k →")
	})

	test("follows the Return it is given, its year and its saving", () => {
		const allowances = separate(["1000.00", "0.00"])
		const me = taxFocusView(SEPARATE_RUN, allowances, false, "2026-10", "me")
		const partner = taxFocusView(SEPARATE_RUN, allowances, false, "2026-10", "partner")
		expect(me?.label).toContain("90k THB")
		expect(me?.saving).toBe("1000.00")
		expect(me?.action?.label).toBe("Save up to 1k →")
		expect(partner?.label).toContain("4.6k THB")
		expect(partner?.label).not.toContain("You could still save")
		expect(partner?.saving).toBeNull()
		expect(partner?.action).toBeUndefined()
	})

	test("says a refund in words and drops the leading minus from the figure", () => {
		const run = projectionRun({
			asOf: "2026-10-31",
			taxYears: [walkedYear({ owed: "-17500.00" })],
		})
		const view = taxFocusView(run, null, false, "2026-10")
		expect(view?.refund).toBe(true)
		expect(view?.label).toContain("A refund of 17.5k THB")
		expect(view?.action).toBeUndefined()
	})

	test("offers Save tax only for a saving above zero, read from the CLI's string", () => {
		const saving = (value: string): ProjectionAllowances => {
			const data = structuredClone(ALLOWANCES)
			const year = data.taxYears[0]
			if (year === undefined) throw new Error("the golden has a tax year")
			year.saving = value
			return data
		}
		expect(taxFocusView(RUN, saving("0.00"), false, "2026-10")?.action).toBeUndefined()
		expect(taxFocusView(RUN, saving("0"), false, "2026-10")?.action).toBeUndefined()
		expect(taxFocusView(RUN, saving("-100.00"), false, "2026-10")?.action).toBeUndefined()
		expect(taxFocusView(RUN, saving("1.00"), false, "2026-10")?.action?.label).toBe(
			"Save up to 1.00 →",
		)
		expect(taxFocusView(RUN, saving("1.00"), false, "2026-10")?.saving).toBe("1.00")
	})

	test("masks the tax and the saving together, and still offers the action", () => {
		const view = taxFocusView(RUN, ALLOWANCES, true, "2026-10")
		expect(view?.label).toContain("The amount is hidden.")
		expect(view?.label).toContain("You could still save an amount that is hidden.")
		expect(view?.action?.label).toBe("Save up to ••••• →")
		expect(view?.saving).toBe("28100.00")
	})

	test("states a hand-written Levy's tax with a baseline instead of no focus point", () => {
		const run = projectionRun({ taxYears: [plainYear({ owed: "17500.00" })] })
		const view = taxFocusView(run, ALLOWANCES, false, "2026-10")
		expect(view?.label).toBe(
			"How much tax for 2026? 17.5k THB due 31 Mar 2027. You could still save 28.1k THB.",
		)
		expect(view?.pyramid).toBeNull()
	})

	test("keeps a zero-income year's brackets as an empty pyramid rather than a blank", () => {
		const run = projectionRun({ taxYears: [walkedYear({ brackets: schedule([]) })] })
		const view = taxFocusView(run, null, false, "2026-10")
		expect(view?.pyramid?.bands).toHaveLength(8)
		expect(view?.pyramid?.bands.some((band) => band.reached)).toBe(false)
	})

	test("has no answer for a run with no tax rules", () => {
		expect(
			taxFocusView(
				projectionRun({ tax: "not_applied", taxYears: [] }),
				ALLOWANCES,
				false,
				"2026-10",
			),
		).toBeNull()
	})
})

/** A run whose tax years run from 2026 through 2030: a month picks one of them. */
const THREE_YEARS = projectionRun({
	asOf: "2026-10-31",
	taxYears: [
		walkedYear({ owed: "99000.00" }),
		walkedYear({
			from: "2027-01-01",
			to: "2027-12-31",
			settlementDate: "2028-03-31",
			owed: "91080.00",
		}),
		walkedYear({
			from: "2030-01-01",
			to: "2030-12-31",
			settlementDate: "2031-03-31",
			owed: "120000.00",
		}),
	],
})

describe("the year the viewing month picks", () => {
	test("a month before the first tax year reads it, with the sentence that says where tax starts", () => {
		const view = taxFocusView(THREE_YEARS, null, false, "2025-12")
		expect(view?.label).toContain("How much tax for 2026?")
		expect(view?.sentence).toBe("Tax is projected from 2026, so this is 2026.")
	})

	test("a month inside a year reads that year, with no sentence", () => {
		const spring = taxFocusView(THREE_YEARS, null, false, "2026-03")
		expect(spring?.label).toContain("How much tax for 2026?")
		expect(spring?.sentence).toBeNull()
		const summer = taxFocusView(THREE_YEARS, null, false, "2030-06")
		expect(summer?.label).toContain("How much tax for 2030?")
		expect(summer?.label).toContain("120k THB")
		expect(summer?.sentence).toBeNull()
	})

	test("the saving is the shown year's, not the As-of year's", () => {
		const allowances = structuredClone(ALLOWANCES)
		const base = allowances.taxYears[0]
		if (base === undefined) throw new Error("the golden has a tax year")
		allowances.taxYears = [
			{ ...base, from: "2026-01-01", to: "2026-12-31", saving: "28100.00" },
			{ ...base, from: "2027-01-01", to: "2027-12-31", saving: "60100.00" },
		]
		expect(taxFocusView(THREE_YEARS, allowances, false, "2026-06")?.saving).toBe("28100.00")
		expect(taxFocusView(THREE_YEARS, allowances, false, "2027-06")?.saving).toBe("60100.00")
	})

	test("the second Filer's Return at a later month reads its own year and its own saving", () => {
		const run = projectionRun({
			asOf: "2026-10-31",
			taxYears: [
				walkedYear({ filer: "me", levy: "th-2026-pit@me", owed: "90000.00" }),
				walkedYear({ filer: "partner", levy: "th-2026-pit@partner", owed: "4600.00" }),
				walkedYear({
					filer: "partner",
					levy: "th-2026-pit@partner",
					from: "2030-01-01",
					to: "2030-12-31",
					settlementDate: "2031-03-31",
					owed: "5600.00",
				}),
			],
		})
		const allowances = inYear("2026-10-31")
		const base = allowances.taxYears[0]
		if (base === undefined) throw new Error("the golden has a tax year")
		allowances.taxYears = [
			{ ...base, filer: "me", from: "2026-01-01", to: "2026-12-31", saving: "1000.00" },
			{ ...base, filer: "partner", from: "2026-01-01", to: "2026-12-31", saving: "2000.00" },
			{ ...base, filer: "partner", from: "2030-01-01", to: "2030-12-31", saving: "3000.00" },
		]
		const later = taxFocusView(run, allowances, false, "2030-06", "partner")
		expect(later?.label).toContain("How much tax for 2030?")
		expect(later?.label).toContain("5.6k THB")
		expect(later?.saving).toBe("3000.00")
		expect(later?.action?.label).toBe("Save up to 3k →")
		const earlier = taxFocusView(run, allowances, false, "2026-06", "partner")
		expect(earlier?.label).toContain("How much tax for 2026?")
		expect(earlier?.saving).toBe("2000.00")
	})
})

describe("saveLabel", () => {
	test("names the saving the CLI stated, compact with the arrow, or masks it", () => {
		expect(saveLabel("91700.00", false)).toBe("Save up to 91.7k →")
		expect(saveLabel("1000.00", false)).toBe("Save up to 1k →")
		expect(saveLabel("91700.00", true)).toBe("Save up to ••••• →")
	})
})
