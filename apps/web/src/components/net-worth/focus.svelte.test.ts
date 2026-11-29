import { describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import { preferences } from "../../client/preferences.svelte.js"
import { netWorthFocusView } from "../../lib/view/net-worth/focus"
import type { HistoryView } from "../../lib/view/net-worth/history-view"
import { netWorthPageView } from "../../lib/view/net-worth/page"
import type { NetWorthAt } from "../../lib/view/viewing-date/rows"
import { DEMO } from "../../lib/view/what-if/fixtures.test-support"
import NetWorthFocus from "./NetWorthFocus.svelte"

const PLAN = { name: "base", currency: "THB" }
const EMPTY: HistoryView = {
	series: { name: "Net worth", points: [] },
	rows: [],
	line: "The history has no month-end read to chart.",
	cut: null,
	marked: null,
}

function history(): HistoryView {
	return netWorthPageView(DEMO, "base", "2026-10").history
}

function focusOf(at: NetWorthAt, hidden = false, seen: HistoryView = history()) {
	return netWorthFocusView(at, "2026-10", PLAN, seen, hidden)
}

describe("NetWorthFocus", () => {
	test("labels the section, draws the chart and writes the total only as the figure", () => {
		const focus = focusOf({ kind: "today", read: DEMO.reads.netWorth })
		const wealth = netWorthPageView(DEMO, "base", "2026-10").wealth
		const { body } = render(NetWorthFocus, { props: { focus, wealth } })
		expect(body).toContain("What are you worth today? 1.21M THB as of 31 Oct 2026.")
		expect(body).toContain("data-focus-answer")
		expect(body).toContain("1.21M")
		expect(body).toContain("<svg")
		expect(body).toContain("Months up to today, then the plan's year-ends")
		expect(body).toContain("Today")
		expect(body).toContain('aria-hidden="true"')
		expect(body).toContain("data-focus-visual")
		expect(body).toContain("data-wealth-table")
		expect(body).not.toContain("data-primary-action")
	})

	test("names the viewing month's end on the marker at a past month", () => {
		const view = netWorthPageView(DEMO, "base", "2025-06")
		const focus = netWorthFocusView(view.at, "2025-06", PLAN, view.history, false)
		const { body } = render(NetWorthFocus, {
			props: { focus, wealth: view.wealth },
		})
		expect(body).toContain("<svg")
		expect(body).toContain("Month ending 30 Jun 2025")
		expect(body).not.toContain("Plan year ending")
	})

	test("masks the total and every chart table figure with Hide amounts on", () => {
		preferences.hidden = true
		let body = ""
		try {
			const focus = focusOf({ kind: "today", read: DEMO.reads.netWorth }, true)
			const wealth = netWorthPageView(DEMO, "base", "2026-10").wealth
			body = render(NetWorthFocus, { props: { focus, wealth } }).body
		} finally {
			preferences.hidden = false
		}
		expect(body).toContain("What are you worth today? The amount is hidden. As of 31 Oct 2026.")
		expect(body).toContain("•••••")
		expect(body).toContain("amount hidden")
		expect(body).toContain("<svg")
		expect(body).not.toContain("1.21M")
		expect(body).not.toContain("1214900.00")
		expect(body).not.toContain("169500.00")
		expect(body).not.toContain("863179.20")
	})

	test("answers with the total and its date when no month-end was read, without a line", () => {
		const focus = focusOf({ kind: "today", read: DEMO.reads.netWorth }, false, EMPTY)
		const { body } = render(NetWorthFocus, { props: { focus } })
		expect(body).toContain("What are you worth today? 1.21M THB as of 31 Oct 2026.")
		expect(body).toContain("data-focus-answer")
		expect(body).toContain("As of 31 Oct 2026")
		expect(body).toContain("1,214,900.00")
		expect(body).not.toContain("<svg")
	})

	test("shows every other currency total below the answer at the large size", () => {
		if (!DEMO.reads.netWorth.ok) throw new Error("the Demo reads net worth")
		const totals = [
			{ currency: "THB", amount: "1214900.00" },
			{ currency: "USD", amount: "33400.00" },
		]
		const read = { ...DEMO.reads.netWorth, data: { ...DEMO.reads.netWorth.data, totals } }
		const focus = focusOf({ kind: "today", read }, false, EMPTY)
		const { body } = render(NetWorthFocus, { props: { focus } })
		expect(body).toContain("What are you worth today? 1.21M THB, 33.4k USD as of 31 Oct 2026.")
		expect(body).toContain("text-lg")
		expect(body).toContain("33,400.00")
		expect(body).toContain("USD")
	})

	test("draws no line at a past month, and writes the answer without one", () => {
		const view = netWorthPageView(DEMO, "base", "2025-06")
		const focus = netWorthFocusView(view.at, "2025-06", PLAN, view.history, false)
		const { body } = render(NetWorthFocus, { props: { focus } })
		expect(body).toContain(
			"What were you worth at the end of Jun 2025? 462k THB as of 30 Jun 2025.",
		)
		expect(body).toContain("As of 30 Jun 2025")
		expect(body).not.toContain("<svg")
	})

	test("writes the ran-out label as words, with no figure and no chart", () => {
		const view = netWorthPageView(DEMO, "retire-early", "2053-03")
		const focus = netWorthFocusView(
			view.at,
			"2053-03",
			{ name: "retire-early", currency: "THB" },
			view.history,
			false,
		)
		const { body } = render(NetWorthFocus, { props: { focus } })
		expect(body).toContain(
			"What will you be worth in Mar 2053? The plan retire-early runs out on 1 Feb 2053.",
		)
		expect(body).not.toContain("data-focus-answer")
		expect(body).not.toContain("<svg")
	})
})
