import { describe, expect, test } from "bun:test"
import { demoRun, renderSpan } from "./cashflow-read.test-support"

// Slice 10a: the first year's months come from the Snapshot. These pin the skip, the marked slot and the
// screen-reader row that the strip's live read later reuses.

describe("Month view from the Snapshot", () => {
	test("a month before the As-of shows the skipped month and its sentence", () => {
		const body = renderSpan(demoRun("base"), "month", "2025-03")
		expect(body).toContain("Where does your money go in Nov 2026?")
		expect(body).toContain("Oct 2026 has one day left in the plan, so this is Nov 2026.")
	})

	test("the strip marks the month shown after the skip, not the month asked for", () => {
		const body = renderSpan(demoRun("base"), "month", "2026-10")
		expect(body).toContain(
			'class="mt-1 w-full truncate text-center text-xs font-bold border-b-2 border-accent print:border-foreground">Nov</span>',
		)
		expect(body).not.toContain(
			'font-bold border-b-2 border-accent print:border-foreground">Oct</span>',
		)
	})

	test("the screen-reader table holds the shown month's row", () => {
		const body = renderSpan(demoRun("base"), "month", "2026-10")
		expect(body).toContain('<th scope="row">Nov 2026</th>')
		expect(body).toContain("Each month of the year")
	})
})
