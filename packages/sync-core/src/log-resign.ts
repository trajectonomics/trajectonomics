import type { JsonObject } from "./jcs"
import { bodyRole, bodyText } from "./log-body"
import type { LogEntry } from "./log-entry"
import { canWrite } from "./log-rules"
import { type LogState, memberOf } from "./log-state"
import { compareUtf8 } from "./order"

/**
 * The members whose records the writer of `entry` must re-sign after it (ADR 0004, decision 3): the
 * member a `remove` takes away, the member a `set-role` takes writing away from, and, for any entry
 * that starts an epoch, each member who left since the last one. A new epoch clears the leavers the
 * replay waits on (`rotationPending`), whether the entry is the `rotate` or a `remove` that came
 * first, and `checkCause` accepts either as their re-sign's cause (`concernedBy`). A `key-change` is
 * re-signed on the member's own device, and ADR 0010 defers writing one, so it is not listed. The ids
 * come back in UTF-8 order, each once.
 */
export function resignTargets(
	stateBefore: LogState,
	entry: Pick<LogEntry, "kind" | "body" | "key_commit">,
): readonly string[] {
	const leavers = entry.key_commit === undefined ? [] : stateBefore.rotationPending
	const targets = new Set([...leavers, ...takenAway(stateBefore, entry)])
	return [...targets].sort(compareUtf8)
}

function takenAway(stateBefore: LogState, entry: Pick<LogEntry, "kind" | "body">): string[] {
	if (entry.kind === "remove") return [bodyText(entry.body, "account_id")]
	if (entry.kind === "set-role" && takesWritingAway(stateBefore, entry.body)) {
		return [bodyText(entry.body, "account_id")]
	}
	return []
}

/** True when a `set-role` moves its member from a role that writes to one that does not (ADR 0004, decision 3). */
function takesWritingAway(state: LogState, body: JsonObject): boolean {
	const was = memberOf(state, bodyText(body, "account_id"))?.role
	return was !== undefined && canWrite(was) && !canWrite(bodyRole(body))
}
