/**
 * The Milestones and flags that jump the viewing date (web ADR 0037): one month for each reached Milestone a plan's
 * projection states, then the chart's stop flag and its end-of-plan flag as chips. Every date is the CLI's own, cut
 * to a month; no figure is computed here (web ADR 0002, ADR 0030).
 */
import type { ProjectionRun, Snapshot } from "../../contract"
import { formatMonth } from "../../format"
import { type ItemNames, itemLabel, snapshotItemNames } from "../item-names"
import type { FocusView } from "../overview/focus-types"
import { stopFlagLabel } from "../overview/focus-words"
import { chooseScenario } from "../plan"
import { monthOf } from "../viewing-date/month"
import type { ViewingRange } from "../viewing-date/range"
import { milestoneView } from "./milestones"

/** A reached Milestone the person can jump to. */
export interface Jump {
	readonly id: string
	readonly label: string
	/** Whether the id is shown in code, because the plan states no name (ADR 0029). */
	readonly unnamed: boolean
	/** The month to write to `?at=`, `YYYY-MM`. */
	readonly month: string
	/** The month as a person reads it, such as "Oct 2040". */
	readonly monthText: string
}

/** A Milestone the projection did not reach, shown in the menu but not pickable. */
export interface UnreachedJump {
	readonly id: string
	readonly label: string
	readonly unnamed: boolean
}

/** The Milestone jumps of one projection, reached in date order, then the unreached ones in Scenario order. */
export interface MilestoneJumps {
	readonly reached: readonly Jump[]
	readonly unreached: readonly UnreachedJump[]
}

/** The jumps of one projection, or null when it has no milestones table. */
export function milestoneJumps(run: ProjectionRun, names: ItemNames): MilestoneJumps | null {
	const view = milestoneView(run)
	if (view === null) return null
	return {
		reached: view.reached.map((milestone) => {
			const label = itemLabel(names, "milestone", milestone.id)
			return {
				id: milestone.id,
				label: label.text,
				unnamed: !label.named,
				month: monthOf(milestone.date),
				monthText: formatMonth(milestone.date),
			}
		}),
		unreached: view.unreached.map((milestone) => {
			const label = itemLabel(names, "milestone", milestone.id)
			return { id: milestone.id, label: label.text, unnamed: !label.named }
		}),
	}
}

/** The jumps of the plan the pages show, read from the Snapshot's own projection, never a What-if lens. */
export function pickerJumps(snapshot: Snapshot, scenario: string): MilestoneJumps | null {
	const plan = chooseScenario(snapshot.params.scenarios, scenario)
	if (plan === null) return null
	const read = snapshot.reads.projections[plan]
	if (read === undefined || !read.ok) return null
	const jumps = milestoneJumps(read.data, snapshotItemNames(snapshot, plan))
	if (jumps === null || (jumps.reached.length === 0 && jumps.unreached.length === 0)) return null
	return jumps
}

/** The id prefix of a chip for the chart's flags, so a flag never collides with a Milestone's own id. */
const FLAG = "flag:"

/**
 * The chips under the Overview chart: the plan's reached Milestones, then the stop flag and the end-of-plan flag.
 * A flag outside the viewing range, or one whose label and month a reached Milestone already states, is left out.
 * The result is sorted by month; a Milestone sorts before a flag in the same month.
 */
export function chartChips(
	reached: readonly Jump[],
	focus: FocusView,
	horizon: string | null,
	range: ViewingRange,
): readonly Jump[] {
	const flags: Jump[] = []
	const stop = stopFlagLabel(focus)
	if (focus.stopDate !== null && stop !== "") {
		flags.push({
			id: `${FLAG}stop`,
			label: stop,
			unnamed: false,
			month: monthOf(focus.stopDate),
			monthText: formatMonth(focus.stopDate),
		})
	}
	if (horizon !== null) {
		flags.push({
			id: `${FLAG}end`,
			label: "Plan ends",
			unnamed: false,
			month: monthOf(horizon),
			monthText: formatMonth(horizon),
		})
	}
	const inside = (chip: Jump) => chip.month >= range.first && chip.month <= range.last
	const kept = flags.filter(
		(flag) =>
			inside(flag) &&
			!reached.some(
				(milestone) => milestone.label === flag.label && milestone.month === flag.month,
			),
	)
	const entries = [
		...reached.map((chip) => ({ chip, flag: false })),
		...kept.map((chip) => ({ chip, flag: true })),
	]
	entries.sort((a, b) => {
		if (a.chip.month !== b.chip.month) return a.chip.month < b.chip.month ? -1 : 1
		return Number(a.flag) - Number(b.flag)
	})
	return entries.map((entry) => entry.chip)
}
