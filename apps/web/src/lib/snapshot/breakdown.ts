/**
 * The Snapshot's Reporting-year rule (web ADR 0036, §2). It holds every Reporting year from January
 * and the months of the first one; another year's months, or another year start, is a separate read.
 */

/** The Snapshot's years always start in January, whatever a viewer's saved setting says. */
export const SNAPSHOT_YEAR_START = 1

/**
 * The Reporting year a month falls in (sim ADR 0034): its own year when the month is at or after the year's
 * start, else the year before. A `YYYY-MM` is read as text; no date or clock is used.
 */
export function reportingYearOf(month: string, yearStart: number): number {
	const year = Number(month.slice(0, 4))
	const number = Number(month.slice(5, 7))
	return number >= yearStart ? year : year - 1
}

/** The flags added after `--breakdown` to the Snapshot's projection run and every what-if's run. */
export function snapshotBreakdownFlags(): string[] {
	return [
		"--breakdown-years",
		"--breakdown-months",
		"first",
		"--year-start",
		String(SNAPSHOT_YEAR_START),
	]
}
