import { afterAll, beforeEach, describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import { navigations, setTestUrl } from "../../../scripts/svelte/app-stub"
import { setViewingDate, ViewingDraft } from "../../client/viewing-date.svelte.js"
import { pickerJumps } from "../../lib/view/milestones/jumps"
import type { PlotBox } from "../../lib/view/overview/focus-chart-axis"
import { type MarkerStop, markerStops, nearestMonth } from "../../lib/view/overview/viewing-marker"
import { viewingRange } from "../../lib/view/viewing-date/range"
import { netWorthAt } from "../../lib/view/viewing-date/rows"
import { DEMO } from "../../lib/view/what-if/fixtures.test-support"
import MilestoneChips from "./MilestoneChips.svelte"
import MilestoneDots from "./MilestoneDots.svelte"
import ViewingMarker from "./ViewingMarker.svelte"

const JUMPS = pickerJumps(DEMO, "base")?.reached ?? []
const RANGE = viewingRange(DEMO.params)
const PLOT: PlotBox = { left: 10, right: 610, top: 10, bottom: 170 }

beforeEach(() => {
	navigations.length = 0
	setTestUrl("http://127.0.0.1/tax/?demo=1&scenario=base")
})
afterAll(() => setTestUrl("http://127.0.0.1/"))

describe("MilestoneChips", () => {
	test("names each reached Milestone in text, and marks the month on screen", () => {
		const { body } = render(MilestoneChips, {
			props: {
				jumps: JUMPS,
				month: JUMPS[0]?.month ?? "",
				range: RANGE,
				draft: new ViewingDraft(),
			},
		})
		const shown = body.replace(/<!--.*?-->/gs, "")
		expect(shown).toContain('<ul aria-label="Dates on the chart"')
		expect(shown.match(/<button/g)).toHaveLength(JUMPS.length)
		for (const jump of JUMPS) {
			expect(shown).toContain(`aria-label="${jump.label}, ${jump.monthText}"`)
			expect(shown).toContain(`${jump.label} · ${jump.monthText}`)
		}
		expect(shown.match(/aria-current="date"/g)).toHaveLength(1)
		expect(body).not.toContain("aria-pressed")
		expect(body).toContain("print:inline-block!")
	})

	test("shows a Milestone the document does not name in code", () => {
		const { body } = render(MilestoneChips, {
			props: {
				jumps: [
					{
						id: "trip",
						label: "unnamed-trip",
						unnamed: true,
						month: "2031-01",
						monthText: "Jan 2031",
					},
				],
				month: "2031-01",
				range: RANGE,
				draft: new ViewingDraft(),
			},
		})
		expect(body).toContain("<code>unnamed-trip</code>")
	})

	test("picking the first Milestone writes its month to the address", async () => {
		const first = JUMPS[0]
		if (first === undefined) throw new Error("the Demo has a reached Milestone")
		const draft = new ViewingDraft()
		draft.show("2040-10")
		draft.cancel()
		await setViewingDate(first.month, RANGE)
		expect(draft.month).toBeNull()
		expect(navigations.at(-1)).toBe("/tax/?demo=1&scenario=base&at=2031-01")
	})
})

describe("MilestoneDots", () => {
	const stops: readonly MarkerStop[] = [
		{ month: "2040-10", x: 100 },
		{ month: "2041-01", x: 200 },
	]
	const rows = [
		{ to: "2040-10-31", y: 100 },
		{ to: "2041-01-31", y: 50 },
	]

	test("draws one dot per reached Milestone on the chart's own scale", () => {
		const { body } = render(MilestoneDots, {
			props: { milestoneStops: stops, rows, plot: PLOT, width: 620, height: 180 },
		})
		expect(body).toContain('aria-hidden="true"')
		expect(body).toContain('viewBox="0 0 620 180"')
		expect(body.match(/data-milestone-dot=/g)).toHaveLength(2)
		expect(body).toContain('cx="100"')
		expect(body).toContain('cy="10"')
		expect(body).toContain('cy="90"')
	})

	test("draws a short tick at the plot's bottom when the line states no value", () => {
		const { body } = render(MilestoneDots, {
			props: {
				milestoneStops: [{ month: "2040-10", x: 100 }],
				rows: [{ to: "2040-10-31", y: null }],
				plot: PLOT,
				width: 620,
				height: 180,
			},
		})
		expect(body).toContain('y1="164"')
		expect(body).toContain('y2="170"')
		expect(body).not.toContain("<circle")
	})

	test("the Milestone name stays out of the visible rule, but is spoken and hoverable", () => {
		const month = JUMPS[0]?.month ?? "2031-01"
		const label = JUMPS[0]?.label ?? "Car paid off"
		const { body } = render(ViewingMarker, {
			props: {
				month,
				range: RANGE,
				draft: new ViewingDraft(),
				at: netWorthAt(DEMO, "base", month),
				rows: [{ to: "2031-01-31", y: 10 }],
				stops: [{ month, x: 50 }],
				milestones: [{ month, x: 50 }],
				milestone: label,
				plot: PLOT,
				width: 620,
				currency: "THB",
				hidden: false,
			},
		})
		expect(body).not.toContain(`${label} · `)
		expect(body).toMatch(new RegExp(`data-viewing-marker[^-][^>]*title="[^"]*, ${label}"`))
		expect(body).toMatch(new RegExp(`aria-valuetext="[^"]*, ${label}"`))
	})

	test("the stops it draws are the chart's own month stops", () => {
		const drawn = markerStops(RANGE, (month) => `${month}-28`, rows, null, PLOT)
		expect(nearestMonth(drawn[0]?.x ?? 0, drawn)).toBe(drawn[0]?.month ?? null)
	})
})
