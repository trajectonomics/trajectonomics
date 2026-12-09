import type { StoredRecord } from "../store/tables-records"

/**
 * A record stored with exactly the code `too-large`, which this push round does not hold, has its code cleared
 * (ADR-0095 §4). The round sends what fits; a code it no longer sets must not stay behind as if the record were
 * still too large. `review` is the round's own map, where `null` clears a stored code.
 */
export function clearStaleTooLarge(
	stored: ReadonlyMap<string, StoredRecord>,
	review: Map<string, string[] | null>,
): void {
	for (const [key, record] of stored) {
		if (!review.has(key) && isTooLargeOnly(record.review)) review.set(key, null)
	}
}

function isTooLargeOnly(codes: readonly string[] | null): boolean {
	return codes !== null && codes.length === 1 && codes[0] === "too-large"
}
