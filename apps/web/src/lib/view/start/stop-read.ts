/**
 * The reads Stop and Your life take from the Snapshot (design PR 12 §0): the CLI's FI answer, the stored stop-work
 * date, each life's end and the projection's run-out. Pure: a read is read, never computed.
 */
import type { Fi, ProjectionRun, Snapshot } from "../../contract"
import { SETUP_PLAN_NAME, STOP_WORK } from "./setup"

/** A JSON object read defensively, or null. */
function record(value: unknown): Record<string, unknown> | null {
	return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : null
}

/** The CLI's FI answer for the setup plan, or null when the Snapshot holds no readable one. */
export function fiOf(snapshot: Snapshot): Fi["fi"] | null {
	const read = snapshot.reads.fi[SETUP_PLAN_NAME]
	return read?.ok === true ? read.data.fi : null
}

/** The stop-work Milestone's own date, as `scenario show` states it, or null when the plan has none. */
export function storedStopDate(snapshot: Snapshot): string | null {
	const read = snapshot.reads.documents[SETUP_PLAN_NAME]
	if (read?.ok !== true) return null
	const { document: planDocument } = read.data.scenario
	for (const entry of planDocument.milestones ?? []) {
		const milestone = record(entry)
		if (milestone?.["id"] !== STOP_WORK) continue
		const criteria = milestone["criteria"]
		const first = Array.isArray(criteria) ? record(criteria[0]) : null
		return typeof first?.["on"] === "string" ? first["on"] : null
	}
	return null
}

/** Each stored person's life's end, by id; a person the read states with no date maps to null. */
export function lifeEndsOf(snapshot: Snapshot): ReadonlyMap<string, string | null> {
	const read = snapshot.reads.documents[SETUP_PLAN_NAME]
	const ends = read?.ok === true ? (read.data.scenario.household?.lifeEnds ?? []) : []
	return new Map(ends.map((end) => [end.person, end.on]))
}

/** The setup plan's own projection, or null when the Snapshot holds no readable one. */
export function runOf(snapshot: Snapshot): ProjectionRun | null {
	const read = snapshot.reads.projections[SETUP_PLAN_NAME]
	return read?.ok === true ? read.data : null
}

/** The projection's run-out, or null when the money lasts to its horizon. */
export function runsOutOf(snapshot: Snapshot): ProjectionRun["runsOut"] {
	return runOf(snapshot)?.runsOut ?? null
}
