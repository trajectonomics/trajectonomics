import { describe, expect, it } from "bun:test"
import type { Scenario } from "@trajectonomics/core/sim"
import { breakdownHome } from "./projection-breakdown-support"
import { planHome } from "./projection-income-support"
import { REPORTING_AS_OF, REPORTING_HORIZON } from "./projection-reporting-plan"
import { reportingHome } from "./projection-reporting-support"
import { capture } from "./test-support"

/*
 * A Reporting month with no line still gets its row (cli ADR-0086): the nine totals rows state every
 * month, so the human form reads them, not the line rows. The other rows are the sections a year
 * block prints.
 */

const CASH: Scenario = {
	schemaVersion: 4,
	currency: "THB",
	economy: { inflation: 0 },
	accounts: [{ id: "cash", kind: "asset", rate: 0 }],
	flows: [],
	cashflow: { surplus: [{ account: "cash" }], contribute: [], withdraw: ["cash"] },
}

/** The same plan with the Flows given. */
function planWith(flows: Scenario["flows"]): Scenario {
	return { ...CASH, flows }
}

/** The human form of one run of `document`, stored as `plan`. */
async function humanOf(document: Scenario, flags: string[]): Promise<string> {
	const home = await planHome(document)
	const res = await capture(["projection", "run", "--scenario", "plan", ...flags], {
		TRAJ_HOME: home,
	})
	expect(res.code).toBe(0)
	expect(res.err).toBe("")
	return res.out
}

const LATE_EXPENSE = [
	{
		id: "late",
		kind: "expense" as const,
		amount: 100_000,
		frequency: "once" as const,
		start: "2028-03-01",
		growth: { bps: 0 },
	},
]

const LATE_INCOME = [
	{
		id: "late-pay",
		kind: "income" as const,
		earned: true,
		amount: 100_000,
		frequency: "monthly" as const,
		start: "2028-01-30",
		growth: { bps: 0 },
	},
]

describe("a Reporting month with no line keeps its row", () => {
	it("prints the 2026 months before a 2028 run-out, not the run-out line", async () => {
		const out = await humanOf(planWith(LATE_EXPENSE), [
			"--as-of",
			"2026-11-15",
			"--horizon",
			"2028-06-30",
			"--breakdown-months",
			"first",
		])
		expect(out).toContain("cash flow by month, 2026")
		expect(out).toContain("2026-11*")
		expect(out).toContain("2026-12")
		// The month has no line, so every figure in its row is zero rather than missing.
		const row = out
			.split("\n")
			.find((line) => line.startsWith("2026-12"))
			?.split(/\s+/)
		expect(row?.slice(1)).toEqual(Array(6).fill("0.00"))
		expect(out).not.toContain("no months:")
	})

	it("prints a stated 2027 with no flow in it, with a zero row for every month", async () => {
		const out = await humanOf(planWith(LATE_INCOME), [
			"--as-of",
			"2026-11-15",
			"--horizon",
			"2028-06-30",
			"--breakdown-months",
			"2027",
		])
		expect(out).toContain("cash flow by month, 2027")
		for (const month of ["2027-01", "2027-06", "2027-12"]) expect(out).toContain(month)
		expect(out).not.toContain("no months:")
	})

	it("prints the one month an As-of equal to the horizon states", async () => {
		const out = await humanOf(planWith([]), [
			"--as-of",
			"2026-11-15",
			"--horizon",
			"2026-11-15",
			"--breakdown-months",
			"all",
		])
		expect(out).toContain("cash flow by month, 2026")
		expect(out).toContain("2026-11*")
	})
})

describe("the rows a year block and a month table print", () => {
	it("prints a year's tax row from its prepaid and settlement lines", async () => {
		const home = await breakdownHome()
		const res = await capture(
			[
				"projection",
				"run",
				"--scenario",
				"breakdown",
				"--as-of",
				"2026-03-31",
				"--horizon",
				"2027-03-30",
				"--breakdown-years",
			],
			{ TRAJ_HOME: home },
		)
		expect(res.code).toBe(0)
		expect(res.err).toBe("")
		expect(res.out).toMatch(/^tax\s+4500\.00$/m)
	})

	it("keeps tax and unmet in their own month columns", async () => {
		const home = await reportingHome()
		const res = await capture(
			[
				"projection",
				"run",
				"--scenario",
				"reporting-run-out",
				"--as-of",
				"2026-01-01",
				"--horizon",
				"2027-06-30",
				"--breakdown-months",
				"first",
			],
			{ TRAJ_HOME: home },
		)
		expect(res.code).toBe(0)
		expect(res.err).toBe("")
		const cells = res.out
			.split("\n")
			.find((line) => line.startsWith("2026-03*"))
			?.split(/\s+/)
		expect(cells?.[2]).toBe("0.00")
		expect(cells?.[6]).toBe("100.00")
	})
})

describe("the Reporting plan's own Reporting year", () => {
	it("states both years and the first year's months", async () => {
		const home = await reportingHome()
		const res = await capture(
			[
				"projection",
				"run",
				"--scenario",
				"reporting",
				"--as-of",
				REPORTING_AS_OF,
				"--horizon",
				REPORTING_HORIZON,
				"--breakdown-years",
			],
			{ TRAJ_HOME: home },
		)
		expect(res.code).toBe(0)
		expect(res.err).toBe("")
		expect(res.out).toContain("cash flow 2026, 2026-11-15 to 2026-12-31 (partial)")
		expect(res.out).toContain("cash flow 2027, 2027-01-01 to 2027-02-10 (partial)")
	})
})
