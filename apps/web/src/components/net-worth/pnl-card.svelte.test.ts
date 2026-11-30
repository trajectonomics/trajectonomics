import { describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import { preferences } from "../../client/preferences.svelte.js"
import type { Read } from "../../lib/contract"
import { ONE_PLAN_MVP } from "../../lib/view/mvp"
import { failedRead, okRead, pnl, row } from "../../lib/view/overview/fixtures.test-support"
import { pnlView } from "../../lib/view/overview/pnl"
import PnlCard from "./PnlCard.svelte"

const THB = (amount: string) => [{ currency: "THB", amount }]

describe("PnlCard", () => {
	test("words the total and its largest rows by direction, and keeps the ledger's figure in a title", () => {
		const data = pnl(
			[row("Salary", "income", "-900000.00"), row("Rent", "expense", "140000.00")],
			THB("760000.00"),
		)
		const { body } = render(PnlCard, {
			props: { pnl: okRead(["report", "pnl"], pnlView(data)) },
		})
		expect(body).toContain("Profit and loss, year to date")
		expect(body).toContain("Money in")
		expect(body).toContain("760k")
		expect(body).toContain("The ledger states 760,000.00 THB")
		expect(body).toContain("Money out")
		expect(body).toContain("140,000.00")
		expect(body).toContain("Salary")
		expect(body).toContain('title="The ledger states −900,000.00 THB"')
		expect(body).not.toContain("as the ledger books them")
		// The net total is money in, so the card states it in the success colour beside a check.
		expect(body).toContain("text-success")
		expect(body).toContain('aria-label="Money in this period"')
	})

	test("reads a negative total as money out", () => {
		const data = pnl(
			[row("Salary", "income", "-900000.00"), row("Rent", "expense", "950000.00")],
			THB("-50000.00"),
		)
		const { body } = render(PnlCard, {
			props: { pnl: okRead(["report", "pnl"], pnlView(data)) },
		})
		expect(body).toContain("Money out")
		expect(body).toContain("50k")
		expect(body).toContain('title="The ledger states −50,000.00')
		expect(body).toContain("text-info")
		expect(body).toContain('aria-label="Money out this period"')
		expect(body).not.toContain("text-warning")
	})

	test("reads a refunded expense as money in and a reversed income as money out, not by account type", () => {
		const refund = render(PnlCard, {
			props: {
				pnl: okRead(
					["report", "pnl"],
					pnlView(pnl([row("Refund", "expense", "-1500.00")], THB("0.00"))),
				),
			},
		}).body
		expect(refund).toContain("Money in")
		expect(refund).toContain("1,500.00")
		expect(refund).not.toContain("Money out")
		const reversal = render(PnlCard, {
			props: {
				pnl: okRead(
					["report", "pnl"],
					pnlView(pnl([row("Reversal", "income", "700.00")], THB("0.00"))),
				),
			},
		}).body
		expect(reversal).toContain("Money out")
		expect(reversal).toContain("700.00")
		expect(reversal).not.toContain("Money in")
	})

	test("gives a zero total no direction word", () => {
		const { body } = render(PnlCard, {
			props: { pnl: okRead(["report", "pnl"], pnlView(pnl([], THB("0.00")))) },
		})
		expect(body).toContain("0.00")
		expect(body).not.toContain("Money in")
		expect(body).not.toContain("Money out")
		expect(body).not.toContain("Money in this period")
		expect(body).not.toContain("Money out this period")
	})

	test("Hide amounts masks the digits and keeps the direction word", () => {
		const data = pnl([row("Salary", "income", "-900000.00")], THB("900000.00"))
		preferences.hidden = true
		let body = ""
		try {
			body = render(PnlCard, { props: { pnl: okRead(["report", "pnl"], pnlView(data)) } }).body
		} finally {
			preferences.hidden = false
		}
		expect(body).toContain("Money in")
		expect(body).toContain("•••••")
		expect(body).not.toContain("900,000.00")
		expect(body).not.toContain("The ledger states")
	})

	test("keeps the CLI's note in Details, not on the card's face", () => {
		const data = { ...pnl([], [{ currency: "THB", amount: "0.00" }]), totals: null }
		const { body } = render(PnlCard, {
			props: { pnl: okRead(["report", "pnl"], pnlView(data)) },
		})
		expect(body).toContain("<details")
		expect(body).toContain("data-provenance")
		if (ONE_PLAN_MVP)
			expect(body).toContain("Some rows could not be added up, so the total is not stated.")
		else expect(body).toContain("The total is not stated")
	})

	test("says so when the period has no income or expense", () => {
		const data = pnl([], [])
		const { body } = render(PnlCard, {
			props: { pnl: okRead(["report", "pnl"], pnlView(data)) },
		})
		expect(body).toContain("No income or expense in this period.")
	})

	test("is its own error when its Read failed", () => {
		const read: Read<ReturnType<typeof pnlView>> = failedRead(["report", "pnl"])
		expect(render(PnlCard, { props: { pnl: read } }).body).toContain(
			"Profit and loss could not be read",
		)
	})

	test("takes the viewing month's title, keeping the year-to-date default", () => {
		const read = okRead(["report", "pnl"], pnlView(pnl([], THB("0.00"))))
		expect(render(PnlCard, { props: { pnl: read, title: "P&L, Jun 2025" } }).body).toContain(
			'data-card="P&amp;L, Jun 2025"',
		)
		expect(render(PnlCard, { props: { pnl: read } }).body).toContain(
			"Profit and loss, year to date",
		)
	})

	test("shows a skeleton while the month's read is loading", () => {
		const body = render(PnlCard, { props: { title: "P&L, Jun 2025", loading: true } }).body
		expect(body).toContain("data-pnl-loading")
		expect(body).toContain("Reading the profit and loss…")
		expect(body).not.toContain("Income less expenses")
	})

	test("offers Try again on a failed read", () => {
		const read: Read<ReturnType<typeof pnlView>> = failedRead(["report", "pnl"])
		const body = render(PnlCard, {
			props: { title: "P&L, Jun 2025", pnl: read, onRetry: () => {} },
		}).body
		expect(body).toContain("Profit and loss could not be read")
		expect(body).toContain("data-pnl-retry")
		expect(body).toContain("Try again")
	})

	test("shows the future month's note instead of figures", () => {
		const body = render(PnlCard, {
			props: {
				title: "P&L, Dec 2026",
				note: "No ledger figures for a future month.",
			},
		}).body
		expect(body).toContain('data-card="P&amp;L, Dec 2026"')
		expect(body).toContain("No ledger figures for a future month.")
		expect(body).not.toContain("Income less expenses")
	})
})
