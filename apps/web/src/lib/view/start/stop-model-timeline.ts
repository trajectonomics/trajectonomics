/**
 * Step Stop's timeline (design PR 12 §3.2-3.4): the adults, the stored stop or the chosen month, and the CLI's FI and
 * run-out. Pure: dates from the CLI or the form, placed as labels.
 */
import type { Snapshot } from "../../contract"
import type { SetupBody } from "../../edit/setup-edit"
import { stopMonth } from "./stop"
import { adultsOf } from "./stop-adults"
import { fiOf, runOf, storedStopDate } from "./stop-read"
import { type StopTimeline, stopTimeline, type TimelineInput } from "./stop-timeline"
import type { SetupPerson } from "./you"

/** Whether the CLI's stored stop is the one on the line: unchanged, stored, and the same age. */
function fromCliOf(
	body: SetupBody,
	selected: number | null,
	draft: number | null,
	stored: string | null,
): boolean {
	const changed = draft !== null && draft !== body.stopAge
	return selected !== null && !changed && stored !== null && selected === body.stopAge
}

/** The stop the drawing puts on the line: the CLI's own date after a save, else the chosen month. */
function stopOf(
	holder: SetupPerson | null,
	selected: number | null,
	stored: string | null,
	fromCli: boolean,
): TimelineInput["stop"] {
	if (selected === null || holder === null) return null
	return {
		age: selected,
		month: fromCli && stored !== null ? stored.slice(0, 7) : stopMonth(holder.born, selected),
		fromCli,
	}
}

/** The timeline: the CLI's stored stop and run-out after a save, else the chosen month while typing. */
export function stopTimelineOf(
	body: SetupBody,
	snapshot: Snapshot,
	holder: SetupPerson | null,
	selected: number | null,
	draft: number | null,
): StopTimeline {
	const stored = storedStopDate(snapshot)
	const fromCli = fromCliOf(body, selected, draft, stored)
	const run = fromCli ? runOf(snapshot) : null
	const fi = fiOf(snapshot)
	return stopTimeline({
		asOf: snapshot.params.asOf,
		adults: adultsOf(body, snapshot),
		stop: stopOf(holder, selected, stored, fromCli),
		fi: fi?.reachable === true ? { month: fi.fiDate.slice(0, 7) } : null,
		runsOut: fromCli ? (run?.runsOut?.date ?? null) : null,
		horizon: fromCli && run !== null ? run.horizon : null,
	})
}
