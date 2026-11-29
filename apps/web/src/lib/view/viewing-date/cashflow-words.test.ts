import { describe, expect, test } from "bun:test"
import { skippedSentence, spanSentence } from "./cashflow-words"

describe("the span line under the focus", () => {
	test("uses the span's own dates, and marks a partial year or month", () => {
		expect(spanSentence("2027-01-01", "2027-12-31", false)).toBe("1 Jan 2027 to 31 Dec 2027.")
		expect(spanSentence("2026-10-31", "2026-12-31", true)).toBe(
			"31 Oct 2026 to 31 Dec 2026, a partial year.",
		)
		expect(spanSentence("2026-11-01", "2026-11-30", true, "month")).toBe(
			"1 Nov 2026 to 30 Nov 2026, a partial month.",
		)
	})
})

describe("the sentence of an empty As-of month shown as the next one", () => {
	test("one day left says 'one day', and several days say their count", () => {
		expect(skippedSentence("2026-10", "2026-10", 1, "2026-11")).toBe(
			"Oct 2026 has one day left in the plan, so this is Nov 2026.",
		)
		expect(skippedSentence("2026-10", "2026-10", 3, "2026-11")).toBe(
			"Oct 2026 has 3 days left in the plan, so this is Nov 2026.",
		)
	})

	test("a viewing month before the plan starts is named first", () => {
		expect(skippedSentence("2025-03", "2026-10", 1, "2026-11")).toBe(
			"Mar 2025 is before the plan starts. Oct 2026 has one day left in the plan, so this is Nov 2026.",
		)
	})
})
