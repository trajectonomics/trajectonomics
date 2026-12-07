import { stateOf } from "./cause-state"
import { bodyRole, bodyText } from "./log-body"
import type { LogEntry } from "./log-entry"
import { canWrite } from "./log-rules"
import { memberOf } from "./log-state"

/**
 * Whether the entry at `index` is a re-sign's cause for `previous`: a `remove` of them, a `set-role`
 * that takes their writing away, or a `rotate` after their `leave` (ADR 0002, decision 4).
 */
export function concernedBy(
	entries: readonly LogEntry[],
	index: number,
	previous: string,
): boolean {
	const entry = entries[index]
	if (entry === undefined) return false
	const member = bodyText(entry.body, "account_id")
	switch (entry.kind) {
		case "remove":
			return member === previous
		case "set-role":
			return member === previous && takesWritingAway(entries, index, entry.body)
		case "rotate":
			return stateOf(entries.slice(0, index))?.rotationPending.includes(previous) === true
		default:
			return false
	}
}

/** True when the role change takes the member from a writing role to one that cannot write (ADR 0004, decision 3). */
function takesWritingAway(
	entries: readonly LogEntry[],
	index: number,
	body: LogEntry["body"],
): boolean {
	const before = stateOf(entries.slice(0, index))
	const was =
		before === undefined ? undefined : memberOf(before, bodyText(body, "account_id"))?.role
	return was !== undefined && canWrite(was) && !canWrite(bodyRole(body))
}
