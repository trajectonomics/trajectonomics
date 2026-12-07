import { SyncError } from "./errors"

/** One change in a pull. `cause` is a log entry number, or `"restore"`, when a deliberate mass change names one. */
export type Incoming = {
	readonly author: string
	readonly kind: "delete" | "change"
	readonly cause?: number | "restore"
}

/** What a device knows about a pull: the space's record count, the changes, and whether it is a first pull. */
export type PullState = {
	readonly spaceRecordCount: number
	readonly incoming: readonly Incoming[]
	readonly firstPull: boolean
}

/**
 * The authors whose changes in this pull must be held until the person approves them (ADR 0002,
 * decision 4). An author is held when its changes without a `cause` are more than 20% of the
 * space's records, or more than 500. A first pull holds nothing. A change with a `cause` is not
 * counted here: the caller verifies that the cause is genuine (the log entry is the caller's to
 * check). The authors come back sorted.
 */
export function shouldHold(pull: PullState): string[] {
	if (!Number.isSafeInteger(pull.spaceRecordCount) || pull.spaceRecordCount < 0) {
		throw new SyncError("invalid-input", "a space's record count is a whole number")
	}
	if (pull.firstPull) return []
	const counts = new Map<string, number>()
	for (const change of pull.incoming) {
		if (change.cause === undefined) {
			counts.set(change.author, (counts.get(change.author) ?? 0) + 1)
		}
	}
	return [...counts.keys()]
		.filter((author) => exceeds(counts.get(author) ?? 0, pull.spaceRecordCount))
		.sort()
}

function exceeds(count: number, spaceRecordCount: number): boolean {
	return count > 500 || count * 5 > spaceRecordCount
}
