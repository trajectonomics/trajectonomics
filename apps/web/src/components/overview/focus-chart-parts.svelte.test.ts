import { describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import { ViewingDraft } from "../../client/viewing-date.svelte.js"
import { householdOf, personNames } from "../../lib/view/item-names"
import { chartChips, pickerJumps } from "../../lib/view/milestones/jumps"
import { focusOf } from "../../lib/view/overview/focus"
import { setupFocus } from "../../lib/view/overview/focus-cases"
import { focusLine } from "../../lib/view/overview/focus-line"
import { monthOf } from "../../lib/view/viewing-date/month"
import { viewingRange } from "../../lib/view/viewing-date/range"
import { netWorthAt } from "../../lib/view/viewing-date/rows"
import { DEMO } from "../../lib/view/what-if/fixtures.test-support"
import FocusChart from "./FocusChart.svelte"
import FocusPastLine from "./FocusPastLine.svelte"

/** The focus chart's props for the Demo's base plan, with another focus when given. */
function chartProps(focus = focusOf(DEMO, "base")) {
	const read = DEMO.reads.projections["base"]
	if (read === undefined || !read.ok) throw new Error("the Demo has base")
	return {
		focus,
		line: focusLine(DEMO, "base", read.data),
		run: read.data,
		people: personNames(householdOf(DEMO, "base")),
	}
}

describe("the focus chart's parts", () => {
	test("marks the As-of where the Demo's history joins its plan", () => {
		expect(render(FocusChart, { props: chartProps() }).body).toContain("data-focus-join")
	})

	test("in the setup state draws no line and centres the label, whatever line it is given", () => {
		const { body } = render(FocusChart, { props: chartProps(setupFocus("plan")) })
		expect(body).not.toContain("data-focus-line")
		expect(body).not.toContain("data-focus-join")
		// 640px wide by default, the label's 220px fallback box centred: 320 − 110.
		expect(body).toContain("left: 210px")
	})

	test("rounds the history's ends, so a lone month-end between gaps still paints", () => {
		expect(render(FocusPastLine, { props: { d: "M10 10h0" } }).body).toContain(
			'stroke-linecap="round"',
		)
	})

	test("marks the stop with a pennant and words, not a dashed rule or a circle", () => {
		const { body } = render(FocusChart, { props: chartProps() })
		expect(body).not.toContain('stroke-dasharray="4 4"')
		expect(body).not.toContain('r="3.5"')
		expect(body).toContain("data-focus-stop-pennant")
		expect(body).toContain('data-focus-stop=""')
		expect(body).toContain("Stop work · Oct 2040")
	})

	test("hides the pennant's words when the viewing month is the stop month", () => {
		const focus = focusOf(DEMO, "base")
		if (focus.stopDate === null) throw new Error("the Demo has a stop date")
		const month = monthOf(focus.stopDate)
		const { body } = render(FocusChart, {
			props: {
				...chartProps(focus),
				marker: {
					month,
					range: viewingRange(DEMO.params),
					draft: new ViewingDraft(),
					at: netWorthAt(DEMO, "base", month),
					jumps: [],
					chips: [],
				},
			},
		})
		expect(body).toContain("data-focus-stop-pennant")
		expect(body).not.toContain('data-focus-stop=""')
	})

	test("names the Milestones and the chart's flags as chips below it", () => {
		const read = DEMO.reads.projections["base"]
		if (read === undefined || !read.ok) throw new Error("the Demo has base")
		const focus = focusOf(DEMO, "base")
		const range = viewingRange(DEMO.params)
		const month = "2026-10"
		const reached = pickerJumps(DEMO, "base")?.reached ?? []
		const chips = chartChips(reached, focus, read.data.horizon, range)
		const { body } = render(FocusChart, {
			props: {
				...chartProps(focus),
				marker: {
					month,
					range,
					draft: new ViewingDraft(),
					at: netWorthAt(DEMO, "base", month),
					jumps: reached,
					chips,
				},
			},
		})
		for (const chip of chips) {
			expect(body).toContain(`aria-label="${chip.label}, ${chip.monthText}"`)
		}
		expect(body).toContain("Plan ends")
	})
})
