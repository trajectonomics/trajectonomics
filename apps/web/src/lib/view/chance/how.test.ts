import { describe, expect, test } from "bun:test"
import { chanceHowWords } from "./how"

/** A focus point with figures the CLI might state; the words must quote them, not recompute them. */
const focus = {
	label: "How likely is your plan to last? 96.5% chance. Lasts to 2053 in 193 of 200 markets.",
	share: "96.5%",
	succeeded: 193,
	paths: 200,
	endYear: "2053",
}

describe("chanceHowWords", () => {
	test("states the paths, the seed and the lasting count in the CLI's words", () => {
		expect(chanceHowWords(focus, "0123456789abcdef")).toBe(
			"openretire runs this plan through 200 market paths. Each path draws a return for every year from the return model, from seed 0123456789abcdef, so the same plan always gives the same answer. A path succeeds when the money lasts to 2053. 193 of 200 did, so the chance is 96.5%.",
		)
	})

	test("quotes the strings it is given, without recomputing a share", () => {
		const words = chanceHowWords({ ...focus, share: "1 of 3", succeeded: 1, paths: 3 }, "beef")
		expect(words).toContain("from seed beef,")
		expect(words).toContain("1 of 3 did, so the chance is 1 of 3.")
	})
})
