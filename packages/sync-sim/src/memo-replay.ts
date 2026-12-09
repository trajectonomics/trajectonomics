import { applyEntry, type LogEntry, type ReplayResult, replayLog } from "@trajectonomics/sync-core"
import { logKey } from "./log-key"
import type { Memo } from "./memo"

/**
 * A log's replay, keyed by the hash of every entry. A log that grew from one the memo has replayed
 * extends that replay entry by entry: `replayLog` with no remembered head is a fold of `applyEntry`,
 * so the verdict is the same, and each entry's signature is checked once per run rather than once per
 * log length. A refused prefix is the whole log's verdict too, since the replay stops at its first
 * refusal; a refusal among the new entries replays the whole log, so its position is `replayLog`'s.
 */
export function replayMemo(memo: Memo, log: readonly LogEntry[], spaceId: string): ReplayResult {
	const key = `${spaceId}|${logKey(log)}`
	const known = memo.replays.get(key)
	if (known !== undefined) return known
	const result = extended(memo, log, spaceId) ?? replayLog(log, { spaceId })
	memo.replays.set(key, result)
	return result
}

function extended(memo: Memo, log: readonly LogEntry[], spaceId: string): ReplayResult | undefined {
	for (let n = log.length - 1; n >= 1; n--) {
		const prefix = memo.replays.get(`${spaceId}|${logKey(log.slice(0, n))}`)
		if (prefix === undefined) continue
		if (!prefix.ok) return prefix
		let state = prefix.state
		for (const entry of log.slice(n)) {
			const step = applyEntry(state, entry, spaceId)
			if (!step.ok) return undefined
			state = step.state
		}
		return { ok: true, state }
	}
	return undefined
}
