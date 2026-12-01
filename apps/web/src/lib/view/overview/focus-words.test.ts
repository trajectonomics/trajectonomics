import { describe, expect, test } from "bun:test"
import { setupFocus } from "./focus-cases"
import type { FocusView } from "./focus-types"
import { stopFlagLabel, stopFlagWords } from "./focus-words"

/** A focus view with the stop point under test; the rest is the setup answer. */
function withStop(kind: FocusView["kind"], stopDate: string | null): FocusView {
	return { ...setupFocus("plan"), kind, stopDate }
}

describe("stopFlagLabel", () => {
	test("names the stop for a reachable plan and the run-out for one that runs out", () => {
		expect(stopFlagLabel(withStop("reachable", "2040-10-01"))).toBe("Stop work")
		expect(stopFlagLabel(withStop("runsOut", "2053-02-01"))).toBe("Runs out")
	})

	test("is empty when the chart has no stop point", () => {
		expect(stopFlagLabel(withStop("unreachable", null))).toBe("")
		expect(stopFlagLabel(setupFocus("plan"))).toBe("")
	})
})

describe("stopFlagWords", () => {
	test("names the stop month for a reachable plan", () => {
		expect(stopFlagWords(withStop("reachable", "2040-10-01"))).toBe("Stop work · Oct 2040")
	})

	test("says Runs out for a plan that runs out", () => {
		expect(stopFlagWords(withStop("runsOut", "2053-02-01"))).toBe("Runs out · Feb 2053")
	})

	test("is empty when the chart has no stop point", () => {
		expect(stopFlagWords(withStop("unreachable", null))).toBe("")
		expect(stopFlagWords(setupFocus("plan"))).toBe("")
	})
})
