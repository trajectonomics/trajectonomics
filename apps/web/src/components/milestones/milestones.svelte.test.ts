import { describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import { brandHouseholdHash } from "../../lib/contract/household-hash.test-support"
import { MILESTONE_ROWS, withMilestones } from "../../lib/view/milestones/fixtures.test-support"
import type { MilestonePlan } from "../../lib/view/milestones/plan"
import { DOC, HOUSEHOLD } from "../../lib/view/milestones/plans.test-support"
import { projectionRunFixture } from "../../lib/view/projection/fixtures.test-support"
import { DEMO } from "../../lib/view/what-if/fixtures.test-support"
import PlanMilestonesTab from "../plan-items/PlanMilestonesTab.svelte"
import MilestonesBody from "./MilestonesBody.svelte"
import MilestonesView from "./MilestonesView.svelte"

const ARGV = ["projection", "run", "--scenario", "base", "--json"]
const PLAN: MilestonePlan = {
	name: "base",
	doc: DOC,
	household: HOUSEHOLD,
	contentHash: "content",
	householdHash: brandHouseholdHash("household"),
	asOf: "2026-10-31",
}

function renderBody(run: ReturnType<typeof projectionRunFixture>): string {
	return render(MilestonesBody, { props: { run, argv: ARGV, terms: "both", onTerms: () => {} } })
		.body
}

describe("MilestonesBody", () => {
	test("lists the reached Milestones in date order, each with its date", () => {
		const body = renderBody(withMilestones(MILESTONE_ROWS))
		expect(body).toContain('<time class="text-success" datetime="2026-12-31">31 Dec 2026</time>')
		expect(body).toContain('<time class="text-success" datetime="2027-10-31">31 Oct 2027</time>')
		expect(body.indexOf("first-year")).toBeLessThan(body.indexOf("second-year"))
	})

	test("lists the unreached Milestones apart, labelled with the horizon when the plan did not run out", () => {
		const body = renderBody(withMilestones(MILESTONE_ROWS))
		expect(body).toContain("Unreached")
		expect(body).toContain("never")
		expect(body).toContain('Not reached by <time datetime="2028-12-31">31 Dec 2028</time>')
	})

	test("labels the unreached Milestones with the run-out date when the plan ran out", () => {
		const body = renderBody(
			withMilestones(MILESTONE_ROWS, { runsOut: { date: "2028-04-01", unmet: "70359.24" } }),
		)
		expect(body).toContain('Not reached by <time datetime="2028-04-01">1 Apr 2028</time>')
	})

	test("draws a mark on the chart for each reached Milestone, and repeats it in a list below", () => {
		const body = renderBody(withMilestones(MILESTONE_ROWS))
		expect(body).toContain("<title>first-year</title>")
		// The page's own timeline shows the Milestones, so the chart's list is for a screen reader only.
		expect(body).toContain('<ul class="space-y-1 text-xs sr-only">')
		expect(body).not.toContain("not-sr-only")
		expect(body).toMatch(
			/data-item="first-year"[^>]*>first-year<\/code>(<!--.*?-->)*: reached on 31 Dec 2026/,
		)
		expect(body).not.toContain("never: reached")
	})

	test("says the plan declares no milestones when its projection has no milestones table", () => {
		const body = renderBody(projectionRunFixture())
		expect(body).toContain("This plan declares no milestones")
		expect(body).not.toContain("Unreached")
	})

	test("says no milestone is reached when every one is unreached", () => {
		const body = renderBody(withMilestones([{ id: "never", reached: false, date: null }]))
		expect(body).toContain("No milestone reached")
		expect(body).toContain("Not reached by")
	})

	test("renders the drawer only when the plan is editable, so the Demo and hosted builds render no form", () => {
		const run = withMilestones(MILESTONE_ROWS)
		const props = { run, argv: ARGV, terms: "both", onTerms: () => {}, plan: PLAN }
		const hidden = render(MilestonesBody, { props: { ...props, editable: false } }).body
		expect(hidden).not.toContain("Add a milestone")
		const shown = render(MilestonesBody, { props: { ...props, editable: true } }).body
		expect(shown).toContain("Add a milestone")
	})
})

describe("MilestonesView", () => {
	test("says there is no plan to show when the Snapshot holds no projection", () => {
		const body = render(MilestonesView, {
			props: {
				names: [],
				projections: {},
				documents: {},
				chances: {},
				scenario: "",
				asOf: "2026-10-31",
				terms: "both",
				onTerms: () => {},
				editable: false,
			},
		}).body
		expect(body).toContain("No plan to show milestones for")
	})

	test("shows the chosen Scenario's milestones, and the first one when the request names none", () => {
		const read = { argv: ARGV, ok: true as const, data: withMilestones(MILESTONE_ROWS) }
		const body = render(MilestonesView, {
			props: {
				names: ["base"],
				projections: { base: read },
				documents: {},
				chances: {},
				scenario: "",
				asOf: "2026-10-31",
				terms: "both",
				onTerms: () => {},
				editable: false,
			},
		}).body
		expect(body).toContain("Not reached by")
		expect(body).toContain("first-year")
	})
})

describe("PlanMilestonesTab", () => {
	const read = DEMO.reads.documents["base"]
	if (read?.ok !== true) throw new Error("the Demo reads its base plan")
	const props = { name: "base", show: read.data, asOf: "2026-10-31", cards: [] }

	test("renders the drawer only when the plan is editable", () => {
		const hidden = render(PlanMilestonesTab, { props: { ...props, editable: false } }).body
		expect(hidden).not.toContain("Add a milestone")
		const shown = render(PlanMilestonesTab, { props: { ...props, editable: true } }).body
		expect(shown).toContain("Add a milestone")
	})
})
