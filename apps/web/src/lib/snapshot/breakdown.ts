/**
 * The Snapshot's Reporting-year rule (web ADR 0036, §2). It holds every Reporting year from January
 * and the months of the first one; another year's months, or another year start, is a separate read.
 */

/** The Snapshot's years always start in January, whatever a viewer's saved setting says. */
export const SNAPSHOT_YEAR_START = 1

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
