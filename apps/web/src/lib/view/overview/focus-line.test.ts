import { describe, expect, test } from "bun:test"
import { toChartNumber } from "../../chart/number"
import type { NetWorth, ProjectionRun, Read, Snapshot } from "../../contract"
import { failedRead } from "../../snapshot/fixtures.test-support"
import { annualRowsOf } from "../projection/annual"
import { monthly, monthlyRun, netWorthRead } from "../viewing-date/rows.test-support"
import { DEMO } from "../what-if/fixtures.test-support"
import { lineRows } from "./focus-chart-paths"
import { focusLine } from "./focus-line"

/** The Demo's base run, as the Overview passes it to the line. */
function baseRun(): ProjectionRun {
	const read = DEMO.reads.projections["base"]
	if (read === undefined || !read.ok) throw new Error("the Demo projects base")
	return read.data
}

/** The Demo with its history's Read at an index replaced. */
function withHistory(index: number, read: Read<NetWorth>): Snapshot {
	const history = DEMO.reads.netWorthHistory.map((one, at) => (at === index ? read : one))
	return { ...DEMO, reads: { ...DEMO.reads, netWorthHistory: history } }
}

/** The Demo with its monthly reads replaced. */
function withMonthly(reads: Snapshot["reads"]["monthly"]): Snapshot {
	return { ...DEMO, reads: { ...DEMO.reads, monthly: reads } }
}

describe("the focus chart's line", () => {
	test("runs from the first history month-end through the As-of read into the plan's months", () => {
		const line = focusLine(DEMO, "base", baseRun())
		const rows = lineRows(line)
		const asOf = DEMO.params.asOf
		expect(rows[0]?.to).toBe(DEMO.params.historyDates[0] ?? "")
		expect(line.past.at(-1)?.to).toBe(asOf)
		expect(line.future[0]).toBe(line.past.at(-1))
		expect(rows.filter((row) => row === line.future[0])).toHaveLength(1)
		expect(line.future.map((row) => row.to)).toContain("2026-11-30")
	})

	test("reads a history month-end's total in the plan's currency", () => {
		const first = DEMO.reads.netWorthHistory[0]
		if (first === undefined || !first.ok) throw new Error("the Demo read the history")
		const total = first.data.totals?.[0]
		if (total === undefined) throw new Error("the Demo history states a total")
		expect(focusLine(DEMO, "base", baseRun()).past[0]?.y).toBe(toChartNumber(total.amount))
	})

	test("leaves a gap where a history Read states no total in the plan's currency", () => {
		const date = DEMO.params.historyDates[5] ?? ""
		const argv = ["report", "networth", "--as-of", date, "--json"]
		const reads: readonly Read<NetWorth>[] = [
			netWorthRead(date, [{ currency: "USD", amount: "1000.00" }]),
			netWorthRead(date, null),
			failedRead<NetWorth>(argv),
		]
		for (const read of reads) {
			const line = focusLine(withHistory(5, read), "base", baseRun())
			expect(line.past[5]?.y).toBeNull()
			expect(line.past[4]?.y).not.toBeNull()
			expect(line.past[6]?.y).not.toBeNull()
		}
	})

	test("takes the future from the monthly rows' net worth, never from the real one", () => {
		const real = { ...monthly("2026-11-30", "2000.00"), realNetWorth: "1000.00" }
		const rows = [monthly("2026-10-31", "1500.00"), real]
		const snapshot = withMonthly({ base: { argv: [], ok: true, data: monthlyRun(rows) } })
		const line = focusLine(snapshot, "base", baseRun())
		expect(line.future.find((one) => one.to === real.date)?.y).toBe(2000)
	})

	test("draws the annual closes when the Snapshot holds no monthly read, or its read failed", () => {
		const run = baseRun()
		const closes = annualRowsOf(run).map((row) => ({
			to: row.to,
			y: toChartNumber(row.closingNetWorth),
		}))
		const failed = failedRead<ProjectionRun>(["projection", "run", "--json"])
		for (const monthlyRead of [{}, { base: failed }]) {
			expect(focusLine(withMonthly(monthlyRead), "base", run).future.slice(1)).toEqual(closes)
		}
	})

	test("draws the As-of read as the join, and nothing after it without a plan", () => {
		const line = focusLine(DEMO, null, null)
		expect(line.past.at(-1)?.to).toBe(DEMO.params.asOf)
		expect(line.future).toHaveLength(1)
	})
})

describe("the line's rows", () => {
	test("count the As-of once where the history and the plan meet", () => {
		const line = focusLine(withMonthly({}), "base", baseRun())
		const rows = lineRows(line)
		expect(rows).toHaveLength(line.past.length + line.future.length - 1)
		expect(rows.at(-1)?.to).toBe("2053-12-31")
	})
})
