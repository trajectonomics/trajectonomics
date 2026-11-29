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

function composition(month = "2026-10") {
	return netWorthPageView(DEMO, "base", month).composition
}

describe("NetWorthFocus", () => {
	test("draws the donut and its list, and writes the total only as the figure", () => {
		const focus = focusOf({ kind: "today", read: DEMO.reads.netWorth })
		const { body } = render(NetWorthFocus, { props: { focus, composition: composition() } })
		expect(body).toContain("What are you worth today? 1.21M THB as of 31 Oct 2026.")
		expect(body).toContain("data-focus-answer")
		expect(body).toContain("data-net-worth-donut")
		expect(body).toContain("data-net-worth-legend")
		expect(body).toContain("1.21M")
		expect(body).toContain("<svg")
		expect(body).toContain("Today, 31 Oct 2026")
		expect(body).toContain("You own")
		expect(body).toContain("You owe")
		expect(body).toContain("Net worth")
		expect(body).toContain('aria-hidden="true"')
		expect(body).toContain("data-focus-visual")
		expect(body).not.toContain("data-primary-action")
	})

	test("names the past month's end in the list under the donut", () => {
		const view = netWorthPageView(DEMO, "base", "2025-06")
		const focus = netWorthFocusView(view.at, "2025-06", PLAN, view.history, false)
		const { body } = render(NetWorthFocus, { props: { focus, composition: view.composition } })
		expect(body).toContain("Month end, 30 Jun 2025")
		expect(body).toContain("data-net-worth-donut")
	})

	test("masks the hole and every list figure with Hide amounts on", () => {
		preferences.hidden = true
		let body = ""
		try {
			const focus = focusOf({ kind: "today", read: DEMO.reads.netWorth }, true)
			body = render(NetWorthFocus, { props: { focus, composition: composition() } }).body
		} finally {
			preferences.hidden = false
		}
		expect(body).toContain("What are you worth today? The amount is hidden. As of 31 Oct 2026.")
		expect(body).toContain("•••••")
		expect(body).toContain("amount hidden")
		expect(body).toContain("<svg")
		expect(body).not.toContain("1.21M")
		expect(body).not.toContain("1214900.00")
		expect(body).not.toContain("736600.00")
		expect(body).not.toContain("662300.00")
		expect(body).not.toContain("184000.00")
	})

	test("answers with the total and its date when no month-end was read, without a donut", () => {
		const focus = focusOf({ kind: "today", read: DEMO.reads.netWorth }, false, EMPTY)
		const { body } = render(NetWorthFocus, { props: { focus } })
		expect(body).toContain("What are you worth today? 1.21M THB as of 31 Oct 2026.")
		expect(body).toContain("data-focus-answer")
		expect(body).toContain("As of 31 Oct 2026")
		expect(body).toContain("1,214,900.00")
		expect(body).not.toContain("data-net-worth-donut")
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

	test("leaves the answer on the left with no donut when the plan states no account split", () => {
		const view = netWorthPageView(DEMO, "base", "2030-07")
		const focus = netWorthFocusView(view.at, "2030-07", PLAN, view.history, false)
		const { body } = render(NetWorthFocus, { props: { focus, composition: null } })
		expect(body).toContain("On 31 Jul 2030")
		expect(body).toContain("items-start")
		expect(body).not.toContain("min-h-[200px]")
		expect(body).not.toContain("data-net-worth-donut")
	})

	test("writes the ran-out label as words, with no figure and no donut", () => {
		const view = netWorthPageView(DEMO, "retire-early", "2053-03")
		const focus = netWorthFocusView(
			view.at,
			"2053-03",
			{ name: "retire-early", currency: "THB" },
			view.history,
			false,
		)
		const { body } = render(NetWorthFocus, { props: { focus, composition: view.composition } })
		expect(body).toContain(
			"What will you be worth in Mar 2053? The plan retire-early runs out on 1 Feb 2053.",
		)
		expect(body).not.toContain("data-focus-answer")
		expect(body).not.toContain("data-net-worth-donut")
	})
})
