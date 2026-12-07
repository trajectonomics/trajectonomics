import type { SpaceStore } from "./ports"
import { type CoreResponse, refuse } from "./request"

export const MINUTE_MS = 60_000

/** The one-minute bucket a time falls in. */
export const minuteOf = (now: number): number => Math.floor(now / MINUTE_MS)

/** The sliding hour is the last 60 buckets: a bucket is in it while `minute > current - 60` (relay ADR 0001, decision 6). */
const WINDOW = 60

/**
 * The hourly limit on an author's non-exempt changes. A push of `count` changes passes when the
 * window's sum plus `count` is within `limit`. A refusal says when enough buckets have left.
 */
export function rateRefusal(
	store: SpaceStore,
	author: string,
	count: number,
	now: number,
	limit: number,
): CoreResponse | undefined {
	if (count === 0) return undefined
	const current = minuteOf(now)
	const buckets = store.rateBuckets(author, current - WINDOW + 1)
	const used = buckets.reduce((sum, bucket) => sum + bucket.count, 0)
	if (used + count <= limit) return undefined
	return refuse(429, "rate-limited", {
		retry_after: retryAfter(buckets, used + count - limit, now),
	})
}

/** Seconds until the buckets that must leave the window have left: a bucket leaves at the start of the minute `WINDOW` after it. */
function retryAfter(
	buckets: readonly { minute: number; count: number }[],
	excess: number,
	now: number,
): number {
	let remaining = excess
	for (const bucket of buckets) {
		remaining -= bucket.count
		if (remaining <= 0) return secondsUntil(bucket.minute, now)
	}
	return secondsUntil(buckets.at(-1)?.minute ?? minuteOf(now), now)
}

function secondsUntil(minute: number, now: number): number {
	return Math.max(1, Math.ceil(((minute + WINDOW) * MINUTE_MS - now) / 1000))
}
