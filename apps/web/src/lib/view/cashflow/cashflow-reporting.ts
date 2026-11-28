import type { ProjectionRun, Read } from "../../contract"

/**
 * Whether a Read carries the Reporting year totals (`cashflowYearTotals`), which only a run with
 * `--breakdown-years` has; `--breakdown-months` alone states none. Older figures answer "No cash flow".
 */
export function hasReporting(read: Read<ProjectionRun> | undefined): boolean {
	return read?.ok === true && read.data.tables.some((table) => table.name === "cashflowYearTotals")
}

/** A band the person picked in a Reporting span, named by the span's key. */
export interface SpanPick {
	readonly span: string
	readonly key: string
}

/** The key of the band picked in the span shown, or null when the pick was made in another span. */
export function spanPickedKey(pick: SpanPick | null, span: string | undefined): string | null {
	return pick !== null && pick.span === span ? pick.key : null
}
