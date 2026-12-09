import {
	checkDeletionNotice,
	type DeletionNotice,
	type LogEntry,
	replayLog,
} from "@trajectonomics/sync-core"
import { headOf } from "./keys"
import type { Working } from "./state"
import type { Verdict } from "./types"

/** A membership log is adopted when it replays and holds the head this device remembers. A fork only warns. */
export function adoptLog(d: Working, entries: unknown): Verdict[] {
	if (!Array.isArray(entries)) return [{ verdict: "refused", problem: "bad-shape" }]
	const log = entries as LogEntry[]
	const result = replayLog(log, { spaceId: d.spaceId, remembered: d.remembered })
	if (!result.ok) return [failureOf(result.problem)]
	d.logState = result.state
	d.remembered = { n: result.state.n, head: result.state.head }
	d.knownHeads = log.map(headOf)
	d.entries = [...log]
	return [{ verdict: "applied" }]
}

/** A deletion notice the owner signed over the current head clears the space; any other notice is refused. */
export function deletion(d: Working, notice: DeletionNotice): Verdict {
	const result = checkDeletionNotice(notice, d.entries, {
		spaceId: d.spaceId,
		remembered: d.remembered,
	})
	if (!result.ok) return { verdict: "refused", problem: result.problem }
	d.records.clear()
	d.origins.clear()
	d.held = []
	d.sync = []
	d.quarantined = []
	d.waiting = []
	d.dirty.clear()
	d.batch = undefined
	d.deleted = true
	return { verdict: "applied" }
}

function failureOf(problem: string): Verdict {
	return problem === "forked" ? { verdict: "warned", problem } : { verdict: "refused", problem }
}
