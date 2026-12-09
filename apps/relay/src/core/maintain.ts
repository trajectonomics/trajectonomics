import type { Storage } from "./ports"
import { minuteOf } from "./rate"
import type { RelayConfig } from "./request"

const DAY_MS = 86_400_000
const YEAR_MS = 365 * DAY_MS

/**
 * Drops history past `historyDays`, rate buckets older than an hour, and the log of a space deleted over a year ago
 * (relay ADR 0001, decision 9). `historyNow` is the clock history is aged by, so a lapse's paused days don't count
 * (relay ADR 0002, decision 8); the rate buckets and the deleted-log year always use `now`.
 */
export function maintain(
	storage: Storage,
	now: number,
	config: RelayConfig,
	options: { readonly historyNow?: number } = {},
): void {
	const rateBeforeMinute = minuteOf(now) - 60
	const historyBefore = (options.historyNow ?? now) - config.historyDays * DAY_MS
	for (const spaceId of storage.spaceIds()) {
		const store = storage.space(spaceId)
		store.prune({ historyBefore, rateBeforeMinute })
		store.dropExpiredInvites(now)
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
