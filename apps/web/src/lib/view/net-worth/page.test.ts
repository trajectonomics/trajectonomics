import { describe, expect, test } from "bun:test"
import type { NetWorth, ProjectionRun, Snapshot } from "../../contract"
import { failedRead } from "../overview/fixtures.test-support"
import { monthly, monthlyRun, netWorthRead } from "../viewing-date/rows.test-support"
import { DEMO } from "../what-if/fixtures.test-support"
import { netWorthFocusView } from "./focus"
import { netWorthPageView } from "./page"

const PLAN = { name: "base", currency: "THB" }

describe("the Net worth page at a past month", () => {
	test("shows the month-end Read's focus and composition, and marks its row in the history", () => {
		const view = netWorthPageView(DEMO, "base", "2025-06")
		expect(view.at.kind).toBe("past")
		expect(view.today).toBe(false)
		expect(view.month).toBe("2025-06")
		if (view.netWorth === null || !view.netWorth.ok) throw new Error("2025-06 has a Read")
		expect(view.netWorth.data.asOf).toBe("30 Jun 2025")
		expect(view.netWorth.data.totals).toEqual([{ currency: "THB", amount: "462300.00" }])
		expect(view.netWorth.data.bars).toEqual([
			{
				currency: "THB",
				segments: [
					{ label: "Bank", amount: "332500.00", value: 332500 },
					{ label: "Fund", amount: "457800.00", value: 457800 },
				],
			},
		])
		expect(view.netWorth.data.liabilities.map((one) => one.amount)).toEqual(["-328000.00"])
		expect(view.netWorth.data.rows).toHaveLength(3)
		expect(view.history.marked).toBe(7)
		expect(view.accountsNote).toBeNull()
	})

	test("keeps every page's default at the As-of month, with no row marked", () => {
		const view = netWorthPageView(DEMO, "base", "2026-10")
		expect(view.at.kind).toBe("today")
		expect(view.today).toBe(true)
		if (view.netWorth === null || !view.netWorth.ok) throw new Error("the Demo reads net worth")
		expect(view.netWorth.data.totals).toEqual([{ currency: "THB", amount: "1214900.00" }])
		expect(view.history.marked).toBeNull()
	})
})

describe("the Net worth page at a future month", () => {
	test("takes the monthly row's focus and the plan-year end's Accounts", () => {
		const view = netWorthPageView(DEMO, "base", "2030-06")
		expect(view.at.kind).toBe("future")
		expect(view.today).toBe(false)
		expect(view.netWorth).toBeNull()
		expect(view.planBalances?.date).toBe("2030-10-31")
		expect(view.planBalances?.assets.map((asset) => asset.name)).toEqual(["Bank", "Fund", "condo"])
		expect(view.planBalances?.debts).toEqual([
			{ id: "condo-loan", name: "condo-loan", amount: "863179.20" },
		])
		expect(view.accountsNote).toBeNull()
		expect(view.history.marked).toBeNull()
		const focus = netWorthFocusView(view.at, view.month, PLAN, view.history, false)
		expect(focus?.label).toBe(
			"What will you be worth at the end of Jun 2030? 3.38M THB on 30 Jun 2030, in the plan base.",
		)
		expect(focus?.total).toBe("3380241.88")
		expect(focus?.points).toEqual([])
	})

	test("names the month when the main projection states no balances", () => {
		const read = DEMO.reads.projections["base"]
		if (read === undefined || !read.ok) throw new Error("the Demo reads the base projection")
		const snapshot: Snapshot = {
			...DEMO,
			reads: {
				...DEMO.reads,
				projections: {
					...DEMO.reads.projections,
					base: {
						...read,
						data: {
							...read.data,
							tables: read.data.tables.filter((table) => table.name !== "balances"),
						},
					},
				},
			},
		}
		const view = netWorthPageView(snapshot, "base", "2030-06")
		expect(view.planBalances).toBeNull()
		expect(view.accountsNote).toBe("This plan states no account split for Jun 2030.")
	})

	test("says no row states a month when the plan has no monthly Read", () => {
		const snapshot: Snapshot = { ...DEMO, reads: { ...DEMO.reads, monthly: {} } }
		const view = netWorthPageView(snapshot, "base", "2030-06")
		expect(view.at.kind).toBe("missing")
		expect(view.netWorth).toBeNull()
		expect(view.failure).toBeNull()
		expect(view.notice).toBe("This plan has no month-by-month figures.")
	})

	test("shows the CLI's own failed-read notice when the monthly Read failed", () => {
		const failure = failedRead<ProjectionRun>(["projection", "run", "--monthly"])
		const snapshot: Snapshot = {
			...DEMO,
			reads: { ...DEMO.reads, monthly: { base: failure } },
		}
		const view = netWorthPageView(snapshot, "base", "2030-06")
		expect(view.at.kind).toBe("missing")
		expect(view.failure).toEqual(failure)
		expect(view.notice).toBeNull()
	})
})

describe("the Net worth page at a month no Read states", () => {
	test("names a month-end Read that states no total, with no composition below it", () => {
		const index = DEMO.params.historyDates.indexOf("2025-06-30")
		const history = DEMO.reads.netWorthHistory.map((one, at) =>
			at === index ? netWorthRead("2025-06-30", null) : one,
		)
		const snapshot: Snapshot = { ...DEMO, reads: { ...DEMO.reads, netWorthHistory: history } }
		const view = netWorthPageView(snapshot, "base", "2025-06")
		expect(view.at.kind).toBe("missing")
		expect(view.netWorth).toBeNull()
		expect(view.failure).toBeNull()
		expect(view.notice).toBe("The month-end figure for Jun 2025 has no total.")
	})
})

describe("the Net worth page's words for a month no figure states", () => {
	test("names a missing month-end and a month the plan steps over, in plain words", () => {
		const index = DEMO.params.historyDates.indexOf("2025-06-30")
		const historyDates = DEMO.params.historyDates.filter((_, at) => at !== index)
		const history = DEMO.reads.netWorthHistory.filter((_, at) => at !== index)
		const gap: Snapshot = {
			...DEMO,
			params: { ...DEMO.params, historyDates },
			reads: { ...DEMO.reads, netWorthHistory: history },
		}
		expect(netWorthPageView(gap, "base", "2025-06").notice).toBe(
			"No month-end figure for Jun 2025.",
		)

		const oneRow = monthlyRun([monthly("2027-01-31", "1.00")])
		const monthlyGap: Snapshot = {
			...DEMO,
			reads: {
				...DEMO.reads,
				monthly: { base: { argv: [], ok: true, data: oneRow } },
			},
		}
		expect(netWorthPageView(monthlyGap, "base", "2030-06").notice).toBe(
			"The plan base has no figure for Jun 2030.",
		)
	})
})

describe("the Net worth page after the plan ran out", () => {
	test("retire-early at 2053-03 shows the ran-out label and no figure", () => {
		const view = netWorthPageView(DEMO, "retire-early", "2053-03")
		expect(view.at).toEqual({ kind: "ranOut", date: "2053-02-01" })
		expect(view.netWorth).toBeNull()
		expect(view.accountsNote).toBeNull()
		const focus = netWorthFocusView(
			view.at,
			view.month,
			{ name: "retire-early", currency: view.currency },
			view.history,
			false,
		)
		expect(focus?.label).toBe(
			"What will you be worth in Mar 2053? The plan retire-early runs out on 1 Feb 2053.",
		)
		expect(focus?.total).toBeNull()
	})

	test("a failed month-end Read at a past month is shown as that Read's notice", () => {
		const index = DEMO.params.historyDates.indexOf("2025-06-30")
		const history = DEMO.reads.netWorthHistory.map((one, at) =>
			at === index ? failedRead<NetWorth>(["report", "networth", "--as-of", "2025-06-30"]) : one,
		)
		const snapshot: Snapshot = { ...DEMO, reads: { ...DEMO.reads, netWorthHistory: history } }
		const view = netWorthPageView(snapshot, "base", "2025-06")
		expect(view.at.kind).toBe("missing")
		expect(view.failure?.ok).toBe(false)
		expect(view.history.marked).toBeNull()
	})
})
