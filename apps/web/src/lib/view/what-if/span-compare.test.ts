import { describe, expect, test } from "bun:test"
import type { ProjectionRun } from "../../contract"
import { reportingRunFixture } from "../cashflow/fixtures.test-support"
import { type CashflowSpan, monthSpans } from "../cashflow/span"
import { baselineRun } from "./baseline"
import { type ComparedSpan, comparedSpan, spanTriples } from "./cashflow"
import { DEMO } from "./fixtures.test-support"

function run(plan: string): ProjectionRun {
	const found = baselineRun(DEMO, plan)
	if (found === null) throw new Error(`the Demo projects ${plan}`)
	return found
}

function spans(result: ComparedSpan): { whatIf: CashflowSpan; baseline: CashflowSpan | null } {
	if (result === null || !("whatIf" in result)) throw new Error("the panel compares a span")
	return result
}

/** The span's own amount for a total, as the money cell states it. */
function cellOf(span: CashflowSpan | null, total: string): unknown {
	return { kind: "money", amount: span?.totals.find((row) => row.total === total)?.amount }
}

describe("a what-if span beside the baseline's same span", () => {
	test("each side reads its own run: a plan that runs out early against one that lasts", () => {
		const { whatIf, baseline } = spans(
			comparedSpan(run("retire-early"), run("base"), "year", "2053-06", 1),
		)
		expect(whatIf.to).toBe("2053-02-01")
		expect(baseline?.to).toBe("2053-12-31")
		const triples = spanTriples(whatIf, baseline)
		expect(triples.length).toBeGreaterThan(0)
		for (const triple of triples) {
			expect(triple.whatIf.value as unknown).toEqual(cellOf(whatIf, triple.label))
			expect(triple.baseline.value as unknown).toEqual(cellOf(baseline, triple.label))
		}
		const moneyIn = triples.find((triple) => triple.label === "money in")
		expect(moneyIn?.whatIf.value).not.toEqual(moneyIn?.baseline.value)
	})

	test("the viewing month is clamped against the baseline's plan, not the lens's", () => {
		const lens = reportingRunFixture()
		const baseline = reportingRunFixture({ horizon: "2026-12-31" })
		expect(spans(comparedSpan(lens, baseline, "year", "2027-06", 1)).whatIf.key).toBe("2026")
		expect(spans(comparedSpan(lens, null, "year", "2027-06", 1)).whatIf.key).toBe("2027")
	})

	test("a month the baseline lacks says so as a month", () => {
		const november = monthSpans(reportingRunFixture())[0]
		if (november === undefined) throw new Error("the fixture states November")
		expect(spanTriples(november, null)[0]?.baseline.value).toEqual({
			kind: "text",
			text: "No such month",
		})
	})
})
