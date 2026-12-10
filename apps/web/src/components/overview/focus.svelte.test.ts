import { describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import { setTestUrl } from "../../../scripts/svelte/app-stub"
import { preferences } from "../../client/preferences.svelte.js"
import { householdOf, personNames } from "../../lib/view/item-names"
import { focusOf } from "../../lib/view/overview/focus"
import { focusLine } from "../../lib/view/overview/focus-line"
import { DEMO } from "../../lib/view/what-if/fixtures.test-support"
import ChanceGrid from "./ChanceGrid.svelte"
import FocusButtons from "./FocusButtons.svelte"
import OverviewFocus from "./OverviewFocus.svelte"

/** The props the Overview passes for one plan. */
function propsOf(plan: string) {
	const read = DEMO.reads.projections[plan]
	if (read === undefined || !read.ok) throw new Error(`the Demo has ${plan}`)
	const wanted = read.data.scenario.name
	return {
		focus: focusOf(DEMO, wanted),
		line: focusLine(DEMO, wanted, read.data),
		run: read.data,
		people: personNames(householdOf(DEMO, wanted)),
	}
}

describe("OverviewFocus", () => {
	test("labels the section with the whole answer and writes only the answer and the button on screen", () => {
		const props = propsOf("base")
		const { body } = render(OverviewFocus, { props })
		expect(body).toContain(
			"You could stop working in Oct 2040, when you are 50 and your partner is 48.",
		)
		expect(body).toContain("Your money lasts to 2053 in 193 of 200 markets tested.")
		// The big label follows the viewing date, which opens on the As-of month; the stop date is a small flag.
		expect(body).toMatch(/data-focus-answer="true"[^>]*>Oct 2026</)
		expect(body).toContain("Stop work · Oct 2040")
		expect(body).not.toContain('href="/fi/"')
		expect(body).not.toContain("See your plan")
		expect(body).not.toContain('href="/projection/"')
		expect(body).toContain("Lasts to 2053 · 193 of 200")
		expect(body).toContain(">193</span><span")
		expect(body).toContain("/200")
		expect(body).not.toContain("Where do you stand?")
	})

	test("draws the history in the muted stroke and the plan's line in the page's ink", () => {
		const { body } = render(OverviewFocus, { props: propsOf("base") })
		const past = body.match(/<path[^>]*data-focus-past[^>]*>/)?.[0] ?? ""
		expect(past).toContain("stroke-muted-foreground")
		expect(past).toContain("print:stroke-foreground")
		const lines = [...body.matchAll(/<path[^>]*data-focus-line[^>]*>/g)].map(([tag]) => tag)
		expect(lines.length).toBeGreaterThan(1)
		for (const tag of lines) {
			if (!tag.includes("data-focus-past")) expect(tag).not.toContain("stroke-muted-foreground")
		}
	})

	test("says the shortfall in the heading, and writes the month on the chart", () => {
		const props = propsOf("retire-early")
		const { body } = render(OverviewFocus, { props })
		expect(body).toContain("Your money runs out in Feb 2053, at 62.")
		expect(body).toContain("39,410.06 THB short by the end of the plan.")
		expect(body).toContain("Runs out · Feb 2053")
		expect(body).toMatch(/data-focus-answer="true"[^>]*>Oct 2026</)
		expect(body).toContain("See where it runs out")
		expect(body).toContain("−39.4k")
	})

	test("masks the shortfall with Hide amounts on, and still draws the chart", () => {
		const props = propsOf("retire-early")
		preferences.hidden = true
		let body = ""
		try {
			body = render(OverviewFocus, { props }).body
		} finally {
			preferences.hidden = false
		}
		expect(body).toContain("The amount short by the end of the plan is hidden.")
		expect(body).not.toContain("39,410.06")
		expect(body).not.toContain("39.4k")
		expect(body).toContain("•••••")
		expect(body).toContain("<svg")
	})

	test("shows no notes badge, on an answered plan or one that runs out", () => {
		setTestUrl("http://127.0.0.1/?demo=1&scenario=base")
		try {
			const answered = render(OverviewFocus, { props: propsOf("base") }).body
			const runsOut = render(OverviewFocus, { props: propsOf("retire-early") }).body
			for (const body of [answered, runsOut]) {
				expect(body).not.toContain("data-focus-chip")
				expect(body).not.toContain("thing to check")
				expect(body).not.toContain('href="/fi/')
			}
			expect(answered.match(/data-primary-action/g) ?? []).toHaveLength(0)
		} finally {
			setTestUrl("http://127.0.0.1/")
		}
	})
})

describe("ChanceGrid", () => {
	test("draws one square per market, the succeeded ones filled", () => {
		const { body } = render(ChanceGrid, { props: { counts: { succeeded: 193, paths: 200 } } })
		expect(body.match(/bg-success/g)).toHaveLength(193)
		expect(body.match(/border-muted-foreground\/70/g)).toHaveLength(7)
	})

	test("writes the lasting label over the grid when it is given the end year", () => {
		const { body } = render(ChanceGrid, {
			props: { counts: { succeeded: 193, paths: 200 }, endYear: "2053" },
		})
		expect(body).toContain("Lasts to 2053 · 193 of 200")
	})
})

describe("FocusButtons", () => {
	test("draws one primary button, as a link that keeps the page's query", () => {
		setTestUrl("http://127.0.0.1/?demo=1")
		try {
			const { body } = render(FocusButtons, {
				props: {
					button: { label: "Set up a first plan", href: "/plans/new/", external: false },
				},
			})
			expect(body.match(/data-primary-action/g)).toHaveLength(1)
			expect(body).toContain('href="/plans/new/?demo=1"')
			expect(body).not.toContain("data-focus-chip")
		} finally {
			setTestUrl("http://127.0.0.1/")
		}
	})

	test("draws an external action as a plain link", () => {
		const { body } = render(FocusButtons, {
			props: { button: { label: "Read the docs", href: "https://example.com/", external: true } },
		})
		expect(body).toContain('href="https://example.com/"')
		expect(body).not.toContain("data-focus-chip")
	})
})
