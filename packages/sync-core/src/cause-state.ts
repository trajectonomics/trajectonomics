import type { LogEntry } from "./log-entry"
import { replayLog } from "./log-replay"
import type { LogState } from "./log-state"

/** The state a log replays to, or `undefined` when it does not replay. Its space is the first entry's. */
export function stateOf(entries: readonly LogEntry[]): LogState | undefined {
	const replay = replayLog(entries, { spaceId: entries[0]?.space_id ?? "" })
	return replay.ok ? replay.state : undefined
}
