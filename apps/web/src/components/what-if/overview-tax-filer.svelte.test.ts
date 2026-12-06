import { describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import { householdOf, personNames } from "../../lib/view/item-names"
import { baselineChance, baselineRun } from "../../lib/view/what-if/baseline"
import { DEMO, demoLens, separateCompare } from "../../lib/view/what-if/fixtures.test-support"
import OverviewWhatIf from "./OverviewWhatIf.svelte"

describe("the Overview's what-if tax label", () => {
	test("names the Filer in the first tax year of a separate filing", () => {
		const body = render(OverviewWhatIf, {
			props: {
				lens: demoLens(separateCompare(), "separate"),
				baseline: baselineRun(DEMO, "separate"),
				baselineChance: baselineChance(DEMO, "separate"),
				people: personNames(householdOf(DEMO, "separate")),
			},
		}).body
		expect(body).toContain("You: tax for 2026")
	})
})
