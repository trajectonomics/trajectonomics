import { describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import type { MilestoneJumps } from "../../lib/view/milestones/jumps"
import { menuTarget } from "../../lib/view/plans/menu"
import MilestoneJumpsButton from "./MilestoneJumpsButton.svelte"
import MilestoneJumpsMenu from "./MilestoneJumpsMenu.svelte"

const JUMPS: MilestoneJumps = {
	reached: [
		{ id: "car", label: "Car paid off", unnamed: false, month: "2040-10", monthText: "Oct 2040" },
		{ id: "trip", label: "unnamed-trip", unnamed: true, month: "2041-01", monthText: "Jan 2041" },
	],
	unreached: [{ id: "sabbatical", label: "Sabbatical", unnamed: false }],
}
const noop = () => {}

describe("MilestoneJumpsButton", () => {
	test("is a menu button beside the selects, closed until pressed", () => {
		const { body } = render(MilestoneJumpsButton, {
			props: { jumps: JUMPS, month: "2040-10", onPick: noop },
		})
		expect(body).toContain('aria-haspopup="menu"')
		expect(body).toContain('aria-expanded="false"')
		expect(body).toMatch(/aria-controls="[^"]+"/)
		expect(body).toContain("Milestones")
		expect(body).not.toContain('role="menu"')
	})
})

describe("MilestoneJumpsMenu", () => {
	const menu = (month: string): string =>
		render(MilestoneJumpsMenu, {
			props: {
				jumps: JUMPS,
				month,
				id: "milestone-jumps-menu",
				initialIndex: 0,
				onPick: noop,
				onClose: noop,
				onDismiss: noop,
			},
		}).body

	test("names each reached Milestone and its month, marking the month on screen", () => {
		const body = menu("2040-10")
		expect(body).toContain('role="menu"')
		expect(body).toContain('aria-label="Milestones"')
		expect(body).toContain('id="milestone-jumps-menu"')
		expect(body).toContain("max-h-[70vh]")
		expect(body).toContain("overflow-y-auto")
		expect(body).toContain('aria-label="Car paid off, Oct 2040"')
		expect(body).toContain("Car paid off")
		expect(body).toContain("Oct 2040")
		expect(body.match(/aria-current="date"/g)).toHaveLength(1)
		expect(body).toContain("<code>unnamed-trip</code>")
	})

	test("lists unreached Milestones after a separator, focusable but not pickable", () => {
		const body = menu("2040-10")
		expect(body).toContain('role="separator"')
		const unreached = body.match(/aria-disabled="true"[^>]*>[\s\S]*?<\/button>/)?.[0] ?? ""
		expect(unreached).toContain("Sabbatical")
		expect(unreached).toContain("· not reached")
		expect(body).not.toContain('disabled=""')
		expect(body.match(/role="menuitem"/g)).toHaveLength(3)
	})

	test("the arrow keys reach the unreached items as well", () => {
		const count = JUMPS.reached.length + JUMPS.unreached.length
		expect(menuTarget("ArrowDown", -1, count)).toBe(0)
		expect(menuTarget("ArrowDown", 0, count)).toBe(1)
		expect(menuTarget("ArrowDown", 2, count)).toBe(0)
		expect(menuTarget("ArrowUp", 0, count)).toBe(2)
		expect(menuTarget("ArrowUp", -1, count)).toBe(2)
		expect(menuTarget("Home", 1, count)).toBe(0)
		expect(menuTarget("End", 0, count)).toBe(2)
	})
})
