import { describe, expect, test } from "bun:test"
import { reportingRunFixture } from "../cashflow/fixtures.test-support"
import type { CashflowSpan } from "../cashflow/span"
import { yearSpans } from "../cashflow/span"
import { projectionRunFixture } from "../projection/fixtures.test-support"
import { baselineChance, baselineRun } from "./baseline"
import { type ComparedSpan, cashflowTriples, comparedSpan, spanTriples } from "./cashflow"
import { chanceTriple } from "./chance"
import { countChange, moneyChange } from "./change"
import { figureOf, figureTriples } from "./figures"
import { DEMO, DEMO_COMPARE, demoLens, statedCompare } from "./fixtures.test-support"
import { overviewExtras } from "./overview"
import { taxYearTriples } from "./tax"
import { ALL_YEAR_FIGURES, yearLabels, yearRows } from "./years"

describe("a change is a figure the CLI stated, with a sign and words", () => {
	test("a money change keeps the CLI's sign and says higher or lower", () => {
		expect(moneyChange("5000.00", ["higher", "lower"], "why")).toEqual({
			kind: "money",
			amount: "5000.00",
			words: "higher",
		})
		expect(moneyChange("-1.50", ["higher", "lower"], "why")).toEqual({
			kind: "money",
			amount: "-1.50",
			words: "lower",
		})
	})

	test("a zero is the same, and a null is no change with its reason: nothing is computed", () => {
		expect(moneyChange("0.00", ["more", "less"], "why")).toEqual({ kind: "same" })
		expect(moneyChange(null, ["more", "less"], "the periods differ")).toEqual({
			kind: "none",
			reason: "the periods differ",
		})
		expect(countChange(null, "month", ["earlier", "later"], "no FI")).toEqual({
			kind: "none",
			reason: "no FI",
		})
	})

	test("a count of months reads as words: negative is earlier, positive later", () => {
		const earlier = countChange(-3, "month", ["earlier", "later"], "")
		expect(earlier).toEqual({ kind: "count", text: "−3 months", words: "earlier" })
		expect(countChange(1, "month", ["earlier", "later"], "")).toEqual({
			kind: "count",
			text: "+1 month",
			words: "later",
		})
	})
})

describe("the headline figures", () => {
	test("a session with a change: each figure has the what-if, the baseline and the CLI's change", () => {
		const triples = figureTriples(statedCompare())
		const fi = triples.find((triple) => triple.key === "fi")
		expect(fi?.change).toEqual({ kind: "count", text: "−3 months", words: "earlier" })
		expect(fi?.baseline.value).toEqual({ kind: "text", text: "Oct 2040" })
		expect(fi?.whatIf.value).toEqual({ kind: "text", text: "Not reachable" })
		expect(figureOf(statedCompare(), "final-nominal")?.change).toEqual({
			kind: "money",
			amount: "1200.00",
			words: "higher",
		})
		expect(figureOf(statedCompare(), "run-out")?.change).toEqual({
			kind: "count",
			text: "+2 years",
			words: "later",
		})
		expect(figureOf(statedCompare(), "final-nominal")?.label).toBe(
			"Net worth at the end, in future money",
		)
		expect(figureOf(statedCompare(), "final-real")?.label).toBe(
			"Net worth at the end, in today's money",
		)
	})

	test("a compare with null deltas shows no change, never a computed one", () => {
		const triples = figureTriples(DEMO_COMPARE)
		for (const key of ["fi", "final-nominal", "final-real", "run-out"]) {
			expect(triples.find((triple) => triple.key === key)?.change.kind).toBe("none")
		}
		expect(JSON.stringify(triples)).not.toContain("NaN")
	})
})

describe("the years", () => {
	test("each year's closing net worth has its CLI change, and a year with a null delta has none", () => {
		const rows = yearRows(statedCompare(), ["closingNetWorth"])
		expect(rows[0]?.figures[0]?.change).toEqual({
			kind: "money",
			amount: "5000.00",
			words: "higher",
		})
		expect(rows[0]?.figures[0]?.whatIf.value).toEqual({ kind: "money", amount: "1749616.72" })
		expect(rows[0]?.figures[0]?.baseline.value).toEqual({ kind: "money", amount: "1744616.72" })
		expect(rows[1]?.figures[0]?.change.kind).toBe("none")
	})

	test("the Levy change is the CLI's, and the Levy column shows only when a year has a Levy", () => {
		const rows = yearRows(statedCompare(), ["levy"])
		expect(rows[0]?.figures[0]?.change).toEqual({
			kind: "money",
			amount: "-1000.00",
			words: "less",
		})
		expect(yearLabels(rows)).toEqual(["Tax"])
		const without = yearRows(DEMO_COMPARE, ["levy"]).map((row) => ({ ...row, figures: [] }))
		expect(yearLabels(without)).toEqual([])
	})

	test("every figure of the annual table is offered, in column order", () => {
		const rows = yearRows(DEMO_COMPARE, ALL_YEAR_FIGURES)
		expect(yearLabels(rows)).toEqual([
			"Closing net worth",
			"Income",
			"Expense",
			"Contributions",
			"Interest",
			"Tax",
		])
	})
})

describe("the chance, tax and cash flow", () => {
	test("the chance is two values and no difference", () => {
		const lens = demoLens()
		const baseline = baselineChance(DEMO, "base")
		if (lens.chance === null || baseline === null) throw new Error("the Demo has chance reads")
		const triple = chanceTriple(lens.chance, baseline)
		expect(triple.sentence).toBe(`from ${triple.baseline} to ${triple.whatIf}`)
		expect(Object.keys(triple)).not.toContain("change")
		expect(chanceTriple(lens.chance, null).sentence).toBe(triple.whatIf)
	})

	test("each tax year has the what-if figure beside the baseline's and states no change", () => {
		const years = taxYearTriples(statedCompare())
		expect(years.length).toBeGreaterThan(0)
		for (const figure of years.flatMap((year) => year.figures)) {
			expect(figure.change.kind).toBe("none")
		}
		expect(years[0]?.figures.map((figure) => figure.label)).toEqual(["Due", "Prepaid", "Owed"])
		expect(years[0]?.period).toBe("2026")
	})

	test("a tax year only one side has reads no such year on the other", () => {
		const compare = structuredClone(DEMO_COMPARE)
		compare.sides.b.taxYears = []
		const first = taxYearTriples(compare)[0]
		expect(first?.figures[0]?.whatIf.value).toEqual({ kind: "text", text: "No such year" })
		expect(first?.figures[0]?.baseline.value.kind).toBe("money")
	})

	test("the Overview adds the chance and the first tax year", () => {
		const lens = demoLens(statedCompare())
		const extras = overviewExtras(lens, baselineChance(DEMO, "base"))
		expect(extras.chance?.whatIf).toMatch(/%$/)
		expect(extras.tax?.label).toContain("Tax for")
	})

	test("the cash flow totals of a year are the CLI's rows, with no change between them", () => {
		const lens = demoLens()
		const triples = cashflowTriples(lens.run ?? failing(), baselineRun(DEMO, "base"), 0)
		expect(triples.map((triple) => triple.label)).toContain("money in")
		for (const triple of triples) expect(triple.change.kind).toBe("none")
		const alone = cashflowTriples(lens.run ?? failing(), null, 0)
		expect(alone[0]?.baseline.value).toEqual({ kind: "text", text: "No such year" })
	})
})

/** The compared span, or null when the panel shows no figures. */
function shown(result: ComparedSpan): CashflowSpan | null {
	return result !== null && "whatIf" in result ? result.whatIf : null
}

describe("the what-if of one Reporting span", () => {
	test("a span's totals are the CLI's rows beside the same span of the baseline", () => {
		const lens = yearSpans(demoLens().run ?? failing())[0]
		const baseline = yearSpans(baselineRun(DEMO, "base") ?? failing())[0]
		if (lens === undefined || baseline === undefined) throw new Error("the Demo has years")
		const triples = spanTriples(lens, baseline)
		expect(triples.map((triple) => triple.label)).toContain("money in")
		for (const triple of triples) expect(triple.change.kind).toBe("none")
		expect(spanTriples(lens, null)[0]?.baseline.value).toEqual({
			kind: "text",
			text: "No such year",
		})
	})

	test("Year view compares the same year, and clamps a viewing month first", () => {
		const lens = demoLens().run ?? failing()
		const baseline = baselineRun(DEMO, "base") ?? failing()
		expect(shown(comparedSpan(lens, baseline, "year", "2026-10", 1))?.key).toBe("2026")
		expect(shown(comparedSpan(lens, baseline, "year", "2025-03", 1))?.key).toBe("2026")
		const result = comparedSpan(lens, baseline, "year", "2027-10", 1)
		expect(result !== null && "whatIf" in result ? result.baseline?.key : null).toBe("2027")
	})

	test("another year start, a year the lens lacks or a run with no spans compares nothing", () => {
		const lens = demoLens().run ?? failing()
		expect(comparedSpan(lens, null, "year", "2026-10", 4)).toEqual({ otherYear: 2026 })
		const short = reportingRunFixture()
		expect(comparedSpan(short, null, "year", "2030-06", 1)).toEqual({ otherYear: 2026 })
		expect(
			comparedSpan(projectionRunFixture({ tables: [] }), null, "year", "2026-10", 1),
		).toBeNull()
	})
})

function failing(): never {
	throw new Error("the Demo has a run")
}
