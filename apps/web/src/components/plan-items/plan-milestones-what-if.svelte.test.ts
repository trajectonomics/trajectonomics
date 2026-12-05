import { describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import { openDemoSession, useSessionHooks } from "../../client/what-if.test-support"
import { DEMO, statedCompare } from "../../lib/view/what-if/fixtures.test-support"
import PlanItemTabs from "./PlanItemTabs.svelte"

useSessionHooks()

/** The Plan's Milestones tab, the compact cards the what-if marks. */
function tabs(): string {
	return render(PlanItemTabs, {
		props: {
			snapshot: DEMO,
			scenario: "base",
			editable: true,
			items: "milestones",
			onItems: () => {},
		},
	}).body
}

describe("the Plan's compact Milestone cards in a What-if session", () => {
	test("with no session a card shows the plan's own date, with nothing marked", () => {
		const body = tabs()
		expect(body).toContain("1 Jan 2031")
		expect(body).not.toContain("<s ")
		expect(body).not.toContain("Off in this what-if")
	})

	test("a Milestone moved shows the what-if's date with the baseline struck through and named", async () => {
		await openDemoSession()
		const body = tabs()
		expect(body).toContain("1 Oct 2030")
		expect(body).toMatch(/<s [^>]*>.*Baseline:.*1 Jan 2031/s)
	})

	test("a Milestone reached only in the what-if reads its date beside Not reached", async () => {
		await openDemoSession()
		const body = tabs()
		expect(body).toContain("1 Feb 2041")
		expect(body).toMatch(/<s [^>]*>.*Baseline:.*Not reached/s)
	})

	test("a Milestone the what-if no longer declares is dimmed and says it is off", async () => {
		const compare = structuredClone(statedCompare())
		compare.sides.b.milestones = compare.sides.b.milestones?.filter(
			(row) => row.id !== "car-paid-off",
		)
		await openDemoSession("base", compare)
		const body = tabs()
		expect(body).toContain("opacity-60")
		expect(body.split("Off in this what-if").length - 1).toBe(1)
	})
})
