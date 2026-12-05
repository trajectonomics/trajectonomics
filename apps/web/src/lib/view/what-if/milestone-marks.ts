import type { ProjectionCompare } from "../../contract"
import { formatDate } from "../../format"

type Row = NonNullable<ProjectionCompare["sides"]["a"]["milestones"]>[number]

/** What a What-if session changes in one Milestone card: the date it moves to, or the card switched off. */
export interface MilestoneMark {
	/** The what-if no longer declares the Milestone: the card dims and says so. */
	readonly off: boolean
	/** The what-if's date as the card prints it: a day, or "Not reached"; absent when the session states none. */
	readonly whatIf?: string
	/** The baseline's date as the card prints it, struck through beside the what-if's when the two differ. */
	readonly was?: string
}

/** The marks of every Milestone card, by Milestone id. Empty with no session, or no change. */
export type MilestoneMarks = Readonly<Record<string, MilestoneMark>>

/** The mark a Milestone card with no session, or no change, has. */
export const NO_MILESTONE_MARK: MilestoneMark = { off: false }

/** A side's date for a Milestone as its card prints it: the day, or "Not reached" for one it does not reach. */
function dateText(row: Row): string {
	return row.date === null ? "Not reached" : formatDate(row.date)
}

/**
 * The What-if session's marks of the plan's Milestones, from its compare: the what-if's date with the baseline's
 * when the two differ, or off for a Milestone the what-if no longer declares. A Milestone the session leaves alone
 * has no mark, so its card stays the plan's own.
 */
export function milestoneMarksOf(data: ProjectionCompare | null): MilestoneMarks {
	if (data === null) return {}
	const whatIf = data.sides.b.milestones ?? []
	const marks: Record<string, MilestoneMark> = {}
	for (const row of data.sides.a.milestones ?? []) {
		const tried = whatIf.find((candidate) => candidate.id === row.id)
		if (tried === undefined) {
			marks[row.id] = { off: true }
			continue
		}
		const before = dateText(row)
		const after = dateText(tried)
		if (before !== after) marks[row.id] = { off: false, whatIf: after, was: before }
	}
	return marks
}
