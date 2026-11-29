import { join } from "node:path"
import { render } from "svelte/server"
import { DEMO_BREAKDOWN_DIR } from "../../../scripts/demo-snapshot"
import { type BreakdownEntry, breakdownReads } from "../../client/breakdown-reads.svelte.js"
import type { ProjectionRun, Read } from "../../lib/contract"
import { formatMonth } from "../../lib/format/date"
import { type BreakdownRequest, breakdownAnswer } from "../../lib/snapshot/breakdown"
import { NO_ITEM_NAMES } from "../../lib/view/item-names"
import { DEMO } from "../../lib/view/what-if/fixtures.test-support"
import CashFlowSpanView from "./CashFlowSpanView.svelte"

/** The Demo's own run, as the Snapshot holds it. */
export function demoRun(name: string): ProjectionRun {
	const read = DEMO.reads.projections[name]
	if (read === undefined || !read.ok) throw new Error(`the Demo projects ${name}`)
	return read.data
}

/** The full success body of one Demo breakdown file, as the loopback transport answers it. */
export async function demoRead(plan: string, year: number): Promise<Read<ProjectionRun>> {
	const path = join(DEMO_BREAKDOWN_DIR, encodeURIComponent(plan), "1", `${year}.json`)
	const answer = breakdownAnswer.parse(await Bun.file(path).json())
	if (!answer.ok || !answer.breakdown.ok) throw new Error(`${path} is not a successful read`)
	return answer.breakdown
}

/** The request a view makes for a year of the Demo's `base` plan. */
export function requestOf(year = 2030, yearStart = 1): BreakdownRequest {
	return { plan: "base", yearStart, year }
}

/** Puts one entry in the tab's cache, as `load` would after the transport answered. */
export function setEntry(request: BreakdownRequest, entry: BreakdownEntry): void {
	breakdownReads.entries = {
		[JSON.stringify([request.plan, request.yearStart, request.year])]: entry,
	}
}

/** Leaves no read behind for the next render. */
export function resetReads(): void {
	breakdownReads.entries = {}
}

/** Renders the span view the way a page does, with the Demo's plan names. */
export function renderSpan(
	run: ProjectionRun,
	view: "year" | "month",
	month: string,
	name = "base",
	yearStart = 1,
): string {
	return render(CashFlowSpanView, {
		props: { run, name, view, month, names: NO_ITEM_NAMES, yearStart },
	}).body
}

/** The name a read in `month` shows while it runs. */
export function reading(month: string): string {
	return `Reading the year that holds ${formatMonth(month)}…`
}
