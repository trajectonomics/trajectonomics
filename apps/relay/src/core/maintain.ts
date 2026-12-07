import type { Storage } from "./ports"
import { minuteOf } from "./rate"
import type { RelayConfig } from "./request"

const DAY_MS = 86_400_000
const YEAR_MS = 365 * DAY_MS

/** Drops history past `historyDays`, rate buckets older than an hour, and the log of a space deleted over a year ago (relay ADR 0001, decision 9). */
export function maintain(storage: Storage, now: number, config: RelayConfig): void {
	const rateBeforeMinute = minuteOf(now) - 60
	const historyBefore = now - config.historyDays * DAY_MS
	for (const spaceId of storage.spaceIds()) {
		const store = storage.space(spaceId)
		store.prune({ historyBefore, rateBeforeMinute })
		const tombstone = store.tombstone()
		if (
			tombstone?.kind === "deleted" &&
			tombstone.notice !== null &&
			now - tombstone.at > YEAR_MS
		) {
			store.dropLog()
		}
	}
}
