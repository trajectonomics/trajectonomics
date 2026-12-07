import { SyncError } from "./errors"
import { compareUtf8 } from "./order"

/**
 * One change in a pull. `kind` is `create` for a record the device does not hold yet, which never
 * counts toward the hold. `cause` is a log entry number, or `"restore"`, for a deliberate mass change.
 */
export type Incoming = {
	readonly author: string
	readonly kind: "create" | "change" | "delete"
	readonly cause?: number | "restore"
}

/** What a device knows about a pull: how many records it already holds, the changes, and whether it is a first pull. */
export type PullState = {
	readonly heldRecordCount: number
	readonly incoming: readonly Incoming[]
	readonly firstPull: boolean
}

/**
 * The authors whose changes in this pull must be held until the person approves them (ADR 0002,
 * decision 4). An author is held when its deletes and changes, without a numeric `cause` or
 * `"restore"`, are more than 20% of `heldRecordCount` or more than 500. Any other cause, such as
 * `null` or text, counts. Creates never count, and a first pull holds nothing. The caller classifies
 * each change and verifies that a cause is genuine (the log entry is the caller's to check). The
 * authors come back sorted.
 */
export function shouldHold(pull: PullState): string[] {
	if (!Number.isSafeInteger(pull.heldRecordCount) || pull.heldRecordCount < 0) {
		throw new SyncError("invalid-input", "a space's held record count is a whole number")
	}
	if (pull.incoming.some((change) => typeof change.author !== "string")) {
		throw new SyncError(
			"invalid-input",
			"an author is text, which is what a held author is sorted by",
		)
	}
	if (pull.firstPull) return []
	const counts = new Map<string, number>()
	for (const change of pull.incoming) {
		if (countsTowardHold(change)) {
			counts.set(change.author, (counts.get(change.author) ?? 0) + 1)
		}
	}
	return [...counts.keys()]
		.filter((author) => exceeds(counts.get(author) ?? 0, pull.heldRecordCount))
		.sort(compareUtf8)
}

function countsTowardHold(change: Incoming): boolean {
	if (change.kind === "create") return false
	if (change.kind !== "change" && change.kind !== "delete") {
		throw new SyncError("invalid-input", "a change is a create, a change or a delete")
	}
	return typeof change.cause !== "number" && change.cause !== "restore"
}

function exceeds(count: number, heldRecordCount: number): boolean {
	return count > 500 || count * 5 > heldRecordCount
}
