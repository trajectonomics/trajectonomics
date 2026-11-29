/**
 * The Milestones that jump the viewing date (web ADR 0037): one month for each reached Milestone a plan's
 * projection states, and the unreached ones shown but not pickable. Every date is the CLI's own, cut to a month;
 * no figure is computed here (web ADR 0002, ADR 0030).
 */
import type { ProjectionRun, Snapshot } from "../../contract"
import { formatMonth } from "../../format"
import { type ItemNames, itemLabel, snapshotItemNames } from "../item-names"
import { chooseScenario } from "../plan"
import { monthOf } from "../viewing-date/month"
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
