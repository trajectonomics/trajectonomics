import type { JsonObject } from "./jcs"
import { bodyRole, bodyText } from "./log-body"
import type { LogEntry } from "./log-entry"
import { canWrite } from "./log-rules"
import { type LogState, memberOf } from "./log-state"

/**
 * The members whose records the writer of `entry` must re-sign after it (ADR 0004, decision 3): the
 * member a `remove` takes away, the member a `set-role` takes writing away from, and each leaver a
 * `rotate` starts an epoch for. Nothing else lists anyone. A `key-change` is re-signed on the member's
 * own device, and ADR 0010 defers writing one, so it is not listed. The ids come back in UTF-8 order.
 */
export function resignTargets(
	stateBefore: LogState,
	entry: Pick<LogEntry, "kind" | "body">,
): readonly string[] {
	if (entry.kind === "remove") return [bodyText(entry.body, "account_id")]
	if (entry.kind === "set-role" && takesWritingAway(stateBefore, entry.body)) {
		return [bodyText(entry.body, "account_id")]
	}
	if (entry.kind === "rotate") return [...stateBefore.rotationPending]
	return []
}

/** True when a `set-role` moves its member from a role that writes to one that does not (ADR 0004, decision 3). */
function takesWritingAway(state: LogState, body: JsonObject): boolean {
	const was = memberOf(state, bodyText(body, "account_id"))?.role
	return was !== undefined && canWrite(was) && !canWrite(bodyRole(body))
}
