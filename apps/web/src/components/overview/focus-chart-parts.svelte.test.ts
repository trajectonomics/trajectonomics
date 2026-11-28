import { describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import { householdOf, personNames } from "../../lib/view/item-names"
import { focusOf } from "../../lib/view/overview/focus"
import { setupFocus } from "../../lib/view/overview/focus-cases"
import { focusLine } from "../../lib/view/overview/focus-line"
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
})
