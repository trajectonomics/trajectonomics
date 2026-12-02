/** Your life's timeline (design PR 12 §3.5): the stored stop only, and each adult's CLI life end. Pure. */
import type { Snapshot } from "../../contract"
import type { SetupBody } from "../../edit/setup-edit"
import { ageAtMonthEnd } from "./stop"
import { adultsOf } from "./stop-adults"
import { fiOf, runOf, storedStopDate } from "./stop-read"
import { type StopTimeline, stopTimeline, type TimelineInput } from "./stop-timeline"
import { holderOf } from "./you"

/** The stored stop only: the CLI's `stop-work` date, or no stop at all. */
function stopOf(body: SetupBody, snapshot: Snapshot): TimelineInput["stop"] {
	const holder = holderOf(body.people)
	const stored = storedStopDate(snapshot)
	if (stored === null || holder === null) return null
	return {
		age: body.stopAge ?? ageAtMonthEnd(holder.born, stored.slice(0, 7)),
		month: stored.slice(0, 7),
		fromCli: true,
	}
}

/** The stored answers and the CLI's figures as one timeline; no draft and no echoed stop are read. */
export function lifeTimeline(body: SetupBody, snapshot: Snapshot): StopTimeline {
	const stop = stopOf(body, snapshot)
	const run = stop === null ? null : runOf(snapshot)
	const fi = fiOf(snapshot)
	return stopTimeline({
		asOf: snapshot.params.asOf,
		adults: adultsOf(body, snapshot),
		stop,
		fi: fi?.reachable === true ? { month: fi.fiDate.slice(0, 7) } : null,
		runsOut: stop === null ? null : (run?.runsOut?.date ?? null),
		horizon: run?.horizon ?? null,
	})
}
