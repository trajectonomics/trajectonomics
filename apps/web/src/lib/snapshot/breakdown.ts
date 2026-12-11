/**
 * The Snapshot's Reporting-year rule (web ADR 0036, §2). It holds every Reporting year from January
 * and the months of the first one; another year's months, or another year start, is a separate read.
 */
import type { ProjectionRun, Snapshot } from "../contract"
import { monthOf } from "../view/viewing-date/month"
import type { PlanParams } from "./params"
import { type PlannedRead, plainRead } from "./planned"
import { projectionFlags, scenarioFlag } from "./stage-two-projections"

export {
	type BreakdownAnswer,
	type BreakdownReply,
	type BreakdownRequest,
	breakdownAnswer,
	breakdownRequest,
} from "./breakdown-request"

/** The Snapshot's years always start in January, whatever a viewer's saved setting says. */
export const SNAPSHOT_YEAR_START = 1

/** The hosted Demo's breakdown files live under this base-free root (web ADR 0036, §4). */
export const DEMO_BREAKDOWN_ROOT = "/demo/breakdown/"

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

/** The first and last Reporting years the Snapshot's dates span for a given year start. */
export function breakdownYearRange(
	params: Pick<PlanParams, "asOf" | "horizon">,
	yearStart: number,
): { first: number; last: number } {
	return {
		first: reportingYearOf(monthOf(params.asOf), yearStart),
		last: reportingYearOf(monthOf(params.horizon), yearStart),
	}
}

/** The argv of one Reporting year's months; its Carry-in goes on standard input. */
export function breakdownRead(
	params: PlanParams,
	plan: string,
	yearStart: number,
	year: number,
): PlannedRead {
	const argv = [
		"projection",
		"run",
		scenarioFlag(plan),
		...projectionFlags(params),
		...(yearStart === 1 ? [] : ["--breakdown-years"]),
		`--breakdown-months=${year}`,
		`--year-start=${yearStart}`,
		"--json",
	]
	return params.carryIn ? { argv, carryInFor: [plan] } : plainRead(argv)
}

/** The run a breakdown is of, as `projection run` echoes it. */
export type ProjectionRunOf = Pick<ProjectionRun, "scenario" | "asOf" | "horizon" | "tables">

/** The annual table a run states, when it states one. */
function annualOf(run: ProjectionRunOf) {
	return run.tables.find((table) => table.name === "annual")
}

/**
 * Whether a read is still of the run the Snapshot holds: the same plan content and dates, and the same annual
 * table as stated. A ledger value recorded since the Snapshot moves the annual rows while leaving the plan hash
 * untouched (#1017), so the hash alone would mix two ledgers' figures on one screen.
 */
export function sameProjection(held: ProjectionRunOf, fresh: ProjectionRunOf): boolean {
	return (
		held.scenario.effectiveContentHash === fresh.scenario.effectiveContentHash &&
		held.asOf === fresh.asOf &&
		held.horizon === fresh.horizon &&
		JSON.stringify(annualOf(held)) === JSON.stringify(annualOf(fresh))
	)
}

/** The hosted Demo's files: one per distinct Reporting year of each successfully read plan, in the CLI's order. */
export function breakdownFiles(snapshot: Snapshot): { plan: string; year: number; file: string }[] {
	return Object.entries(snapshot.reads.projections).flatMap(([plan, read]) => {
		if (!read.ok) return []
		const totals = read.data.tables.find((table) => table.name === "cashflowYearTotals")
		return [...new Set((totals?.rows ?? []).map((row) => row.year))].map((year) => ({
			plan,
			year,
			file: `${encodeURIComponent(plan)}/1/${year}.json`,
		}))
	})
}
