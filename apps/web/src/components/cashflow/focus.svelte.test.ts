import { describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import { preferences } from "../../client/preferences.svelte.js"
import type { ProjectionRun } from "../../lib/contract"
import { projectionRunFixture } from "../../lib/view/projection/fixtures.test-support"
import { DEMO } from "../../lib/view/what-if/fixtures.test-support"
import CashFlowFocus from "./CashFlowFocus.svelte"

const READ = DEMO.reads.projections["base"]
if (READ === undefined || !READ.ok) throw new Error("the Demo has a projection for base")

function focusOf(run: ProjectionRun, month: string): string {
	return render(CashFlowFocus, { props: { run, month, yearStart: 1 } }).body
}

describe("CashFlowFocus", () => {
	test("labels the first Reporting year with what is left over and its span", () => {
		const body = focusOf(READ.data, "2026-10")
		expect(body).toContain(
			"Where does your money go in 2026? 49.1k THB left over. From 180k THB coming in.",
		)
		expect(body).toContain("31 Oct 2026 to 31 Dec 2026, a partial year.")
		expect(body).not.toContain("is in the year from")
		expect(body).toContain("data-focus-answer")
		expect(body).toContain("49.1k")
		expect(body).toContain("left over")
		expect(body).toContain("180k")
		expect(body).toContain("data-waterfall")
		expect(body).toContain('data-waterfall-column="total"')
		expect(body).toContain("Money in: 180000.00 THB")
		expect(body).toContain("spending: 84000.00 THB")
		expect(body).toContain("<li>Money in <span")
		expect(body).not.toContain("data-primary-action")
	})

	test("follows the Reporting year that holds the viewing month", () => {
		const body = focusOf(READ.data, "2027-10")
		expect(body).toContain("Where does your money go in 2027?")
		expect(body).toContain("1 Jan 2027 to 31 Dec 2027.")
	})

	test("says a month before the plan starts is its first year, then the span", () => {
		const body = focusOf(READ.data, "2025-03")
		expect(body).toContain("Mar 2025 is before the plan starts, so this is its first year.")
		expect(body).toContain(
			"Mar 2025 is before the plan starts, so this is its first year. 31 Oct 2026 to 31 Dec 2026, a partial year.",
		)
	})

	test("masks the answer and the money in with Hide amounts on", () => {
		preferences.hidden = true
		let body = ""
		try {
			body = focusOf(READ.data, "2026-10")
		} finally {
			preferences.hidden = false
		}
		expect(body).toContain(
			"Where does your money go in 2026? The amount is hidden, and it is left over. From an amount that is hidden coming in.",
		)
		expect(body).toContain("•••••")
		expect(body).toContain("Money in: amount hidden")
		expect(body).not.toContain("49.1k")
		expect(body).not.toContain("180k")
		expect(body).not.toContain("180000.00")
	})

	test("draws no focus when the run states no Reporting year; the body says so", () => {
		expect(focusOf(projectionRunFixture(), "2026-10")).not.toContain("Where does your money go")
	})
})
