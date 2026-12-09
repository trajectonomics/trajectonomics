/**
 * A re-sign a device owes in a space (ADR 0004, decision 3): re-sign, as they are, every current
 * row at the relay by one of `targets` signed at a log head before log entry `entry`. The scan is a
 * pull from 0 on its own cursor (`cursor`, with `more` from its last page), stepped like an owed
 * restore; `waitingLog` marks a scan a stale-log refusal sent back to read the log first.
 */
export type OwedResign = {
	readonly entry: number
	readonly targets: readonly string[]
	readonly source: "remove" | "key-change"
	cursor: number
	more: boolean
	phase: "pull" | "push"
	waitingLog: boolean
}
