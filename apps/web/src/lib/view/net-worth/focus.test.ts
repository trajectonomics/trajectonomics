import { describe, expect, test } from "bun:test"
import type { NetWorthAt } from "../viewing-date/rows"
import { monthly, netWorthRead } from "../viewing-date/rows.test-support"
import { netWorthFocusView } from "./focus"
import type { HistoryView } from "./history-view"

const PLAN = { name: "base", currency: "THB" }
const THB = (amount: string) => [{ currency: "THB", amount }]

const HISTORY: HistoryView = {
	series: {
		name: "Net worth",
		points: [
			{ x: 0, xLabel: "Sep 2026", y: 100, display: "100.00" },
			{ x: 1, xLabel: "Oct 2026", y: 200, display: "200.00" },
		],
	},
	rows: [],
	line: "The history uses 2 month-end reads, from Sep 2026 to Oct 2026.",
	cut: null,
	marked: null,
}

const TODAY: NetWorthAt = {
	kind: "today",
	read: netWorthRead("2026-10-31", THB("1214900.00")),
}

describe("netWorthFocusView", () => {
	test("at the As-of states the total, its date, and places each month-end with its own month", () => {
		const view = netWorthFocusView(TODAY, "2026-10", PLAN, HISTORY, false)
		expect(view?.label).toBe("What are you worth today? 1.21M THB as of 31 Oct 2026.")
		expect(view?.total).toBe("1214900.00")
		expect(view?.currency).toBe("THB")
		expect(view?.when).toBe("As of 31 Oct 2026")
		expect(view?.points).toEqual([
			{ x: 0, y: 100, label: "Sep 2026" },
			{ x: 1, y: 200, label: "Oct 2026" },
		])
		expect(view?.months).toBe(2)
	})

	test("keeps the history's own month count when the last month could not be read", () => {
		const rows: HistoryView["rows"] = [0, 1, 2, 3].map((index) => ({
			index,
			asOf: "",
			totals: null,
			code: null,
			unstated: false,
		}))
		const view = netWorthFocusView(TODAY, "2026-10", PLAN, { ...HISTORY, rows }, false)
		expect(view?.months).toBe(4)
	})

	test("names every currency total in its heading, and leaves the others for below it", () => {
		const totals = [
			{ currency: "THB", amount: "1214900.00" },
			{ currency: "USD", amount: "33400.00" },
		]
		const at: NetWorthAt = { kind: "today", read: netWorthRead("2026-10-31", totals) }
		const view = netWorthFocusView(at, "2026-10", PLAN, HISTORY, false)
		expect(view?.label).toBe("What are you worth today? 1.21M THB, 33.4k USD as of 31 Oct 2026.")
		expect(view?.others).toEqual([{ currency: "USD", amount: "33400.00" }])
	})

	test("says the amount is hidden with Hide amounts on, rather than stating it", () => {
		const view = netWorthFocusView(TODAY, "2026-10", PLAN, HISTORY, true)
		expect(view?.label).toBe("What are you worth today? The amount is hidden. As of 31 Oct 2026.")
	})

	test("answers even with no month-end history, which is the page's mark without a line", () => {
		const empty: HistoryView = {
			...HISTORY,
			series: { name: "Net worth", points: [] },
			line: "The history has no month-end read to chart.",
		}
		const view = netWorthFocusView(TODAY, "2026-10", PLAN, empty, false)
		expect(view?.points).toEqual([])
		expect(view?.months).toBe(1)
		expect(view?.label).toBe("What are you worth today? 1.21M THB as of 31 Oct 2026.")
	})

	test("has no answer when the CLI states no total", () => {
		const at: NetWorthAt = { kind: "today", read: netWorthRead("2026-10-31", null) }
		expect(netWorthFocusView(at, "2026-10", PLAN, HISTORY, false)).toBeNull()
	})

	test("a past month states that month-end's total and draws no line, which reaches today", () => {
		const at: NetWorthAt = {
			kind: "past",
			read: netWorthRead("2025-03-31", THB("1020000.00")),
		}
		const view = netWorthFocusView(at, "2025-03", PLAN, HISTORY, false)
		expect(view?.label).toBe(
			"What were you worth at the end of Mar 2025? 1.02M THB as of 31 Mar 2025.",
		)
		expect(view?.total).toBe("1020000.00")
		expect(view?.when).toBe("As of 31 Mar 2025")
		expect(view?.points).toEqual([])
	})

	test("a future month states the monthly row in the plan's currency, with no line", () => {
		const at: NetWorthAt = { kind: "future", row: monthly("2031-03-31", "3400000.00") }
		const view = netWorthFocusView(at, "2031-03", PLAN, HISTORY, false)
		expect(view?.label).toBe(
			"What will you be worth at the end of Mar 2031? 3.4M THB on 31 Mar 2031, in the plan base.",
		)
		expect(view?.total).toBe("3400000.00")
		expect(view?.currency).toBe("THB")
		expect(view?.when).toBe("On 31 Mar 2031")
		expect(view?.points).toEqual([])
	})

	test("a month after the plan ran out names it with no figure at all", () => {
		const at: NetWorthAt = { kind: "ranOut", date: "2053-02-01" }
		const plan = { name: "retire-early", currency: "THB" }
		const view = netWorthFocusView(at, "2053-03", plan, HISTORY, false)
		expect(view?.label).toBe(
			"What will you be worth in Mar 2053? The plan retire-early runs out on 1 Feb 2053.",
		)
		expect(view?.total).toBeNull()
		expect(view?.when).toBeNull()
	})
})
