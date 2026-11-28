import type { LineMarker, LineSeries } from "../../chart"
import type { ProjectionRun, Snapshot } from "../../contract"
import { isCliError } from "../../edit/failure"
import { type ItemLabel, itemLabel, snapshotItemNames } from "../item-names"
import { projectionView } from "../overview/projection"
import { type PlanChart, planChart } from "./chart"
import { type CardChance, type CardFi, chanceOf, fiOf } from "./chips"
import { type NotesPreview, notesPreview } from "./notes"
import type { Range } from "./range"
import { type PlanRow, planRows } from "./rows"

/** Net worth at the end of the plan's run, as the CLI states it. */
export interface CardNetWorth {
	readonly amount: string
	readonly currency: string
	readonly endDate: string
}

/** A Milestone the card's chart draws a rule for: its words in this card's plan, and the CLI's date. */
export interface CardMilestone {
	readonly label: ItemLabel
	readonly date: string
}

/** One plan side by side with the others: its facts, each only when the Snapshot holds the read. */
export interface PlanCard {
	readonly row: PlanRow
	readonly notes: NotesPreview | null
	readonly fi: CardFi | null
	readonly chance: CardChance | null
	readonly netWorth: CardNetWorth | null
	readonly series: readonly LineSeries[]
	readonly markers: readonly LineMarker[]
	/** The Milestones the chart draws a rule for, named by this plan's document, in date order. */
	readonly milestones: readonly CardMilestone[]
	/** The CLI's message when the plan's projection could not be read; null otherwise. */
	readonly problem: string | null
	/** Whether that message is the CLI's own words, rather than the Dashboard's. */
	readonly problemFromCli: boolean
}

function netWorthOf(run: ProjectionRun): CardNetWorth | null {
	const view = projectionView(run)
	return view === null
		? null
		: { amount: view.nominal, currency: view.currency, endDate: view.endDate }
}

/** The card of one projected plan over a range. Everything on it is a Read the Snapshot holds, shown as it stands. */
export function planCard(snapshot: Snapshot, row: PlanRow, range: Range): PlanCard {
	const { reads } = snapshot
	const shown = reads.documents[row.name]
	const run = reads.projections[row.name]
	const names = snapshotItemNames(snapshot, row.name)
	const chart: PlanChart | null = run?.ok ? planChart(run.data, range, names) : null
	const failure = run !== undefined && !run.ok ? run.error : null
	return {
		row,
		notes: notesPreview(shown?.ok ? shown.data.scenario.notes : null),
		fi: fiOf(reads.fi[row.name], names.people),
		chance: chanceOf(reads.chance[row.name]),
		netWorth: run?.ok ? netWorthOf(run.data) : null,
		series: chart?.series ?? [],
		markers: chart?.markers ?? [],
		milestones: (chart?.milestones ?? []).map((milestone) => ({
			label: itemLabel(names, "milestone", milestone.id),
			date: milestone.date,
		})),
		problem: failure?.message ?? null,
		problemFromCli: failure !== null && isCliError(failure),
	}
}

/** The cards of the plans this dashboard projects: the main plan first, then by name. */
export function planCards(snapshot: Snapshot, range: Range): PlanCard[] {
	return planRows(snapshot)
		.filter((row) => row.projected)
		.map((row) => planCard(snapshot, row, range))
}

/** The plans the ledger holds that this dashboard does not project, in the same order. */
export function notProjected(snapshot: Snapshot): PlanRow[] {
	return planRows(snapshot).filter((row) => !row.projected)
}
