import type { Page } from "@playwright/test"
import { patchFlowLabels } from "./flow-label-patch"
import type { CashflowRow, FlowSnapshot } from "./flow-label-snapshot"

export type { FlowSnapshot } from "./flow-label-snapshot"

/**
 * The Demo snapshot with the review's labels on Cash flow's bands (see `patchFlowLabels`). The labels are
 * patched on the Reporting year 2026, the span the page reads at the Demo's As-of, so the chart draws
 * them without a write.
 */
export async function longFlowLabels(page: Page): Promise<FlowSnapshot> {
	const response = await page.request.get("/demo/snapshot.json")
	const snapshot = (await response.json()) as FlowSnapshot
	const projection = snapshot.reads.projections["base"]
	if (projection?.ok !== true || projection.data === undefined) {
		throw new Error("the Demo projects no base plan")
	}
	const document = snapshot.reads.documents["base"]?.data?.scenario.document
	if (document === undefined) throw new Error("the Demo reads no base plan")
	const table = projection.data.tables.find((one) => one.name === "cashflowYears")
	if (table === undefined) throw new Error("the Demo's base plan has no Reporting years")
	const span = table.rows.find((row) => row["year"] === 2026)
	if (span === undefined) throw new Error("the Demo's base plan has no 2026 Reporting year")
	// The As-of year is partial: it states one income, no withdrawal and no drawn money. The review's
	// labels need the first full year's whole set of bands, so date those rows into the year the page
	// shows and keep every other Reporting year as it was.
	const full = table.rows.filter((row) => row["year"] === 2027)
	if (full.length === 0) throw new Error("the Demo's base plan has no full Reporting year")
	const dated: CashflowRow[] = full.map((row) => ({
		...row,
		year: 2026,
		from: span["from"],
		to: span["to"],
		partial: span["partial"],
	}))
	const rest = table.rows.filter((row) => row["year"] !== 2026)
	table.rows.splice(0, table.rows.length, ...rest, ...dated)
	patchFlowLabels(document, { all: table.rows, rows: dated })
	return snapshot
}

/** Serves the patched Snapshot where the Demo page reads it. */
export async function serveFlowLabels(page: Page, snapshot: FlowSnapshot): Promise<void> {
	await page.route(/\/snapshot\.json$/, (route) => route.fulfill({ json: snapshot }))
}
