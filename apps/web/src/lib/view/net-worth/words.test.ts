import { describe, expect, test } from "bun:test"
import { planBalancesSentence } from "./words"

describe("planBalancesSentence", () => {
	test("names the plan-year end and the viewing month, in the plan's words", () => {
		expect(planBalancesSentence("2030-10-31", "2030-07", "base")).toBe(
			"Your accounts at 31 Oct 2030, the end of the plan year that holds Jul 2030, in the plan base.",
		)
	})

	test("reads a plan name and a month as they are", () => {
		expect(planBalancesSentence("2052-10-31", "2052-02", "retire-early")).toBe(
			"Your accounts at 31 Oct 2052, the end of the plan year that holds Feb 2052, in the plan retire-early.",
		)
	})
})
