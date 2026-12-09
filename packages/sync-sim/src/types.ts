import type { Event } from "./events"

/** A bug the simulator can be asked to plant (ADR 0008): off unless named. */
export type Bug = "tie" | "drop-ack"

/** One invariant that failed. `kind` is stable: the scenarios and the CLI name it. */
export type Failure = { readonly kind: string; readonly detail: string }

/** A recorded run: enough to replay it exactly, with the events each tick ran. */
export type Trace = {
	readonly seed: number
	readonly ticks: number
	readonly bug?: Bug
	readonly events: readonly Event[]
}

export type Stats = {
	readonly events: Readonly<Record<string, number>>
	/** Membership entries of each kind the relay appended after setup, by kind (`add`, `set-role`, …). */
	readonly appended: Readonly<Record<string, number>>
	/** Appends the relay refused `409 not-head`, so the device dropped the event. */
	readonly membersLost: number
	readonly faults: Readonly<Record<string, number>>
	readonly holds: number
	readonly quarantines: number
	readonly conflicts: number
	readonly realTies: number
	readonly restores: number
	/** Changes the relay accepted with a numeric cause (re-signs). */
	readonly resigned: number
	/** Copies devices dropped after learning their account left the space. */
	readonly evictions: number
	/** Held changes an approve refused because their author no longer writes. */
	readonly approveRefused: number
	readonly convergent: number
	readonly excluded: number
}

export type RunResult = {
	readonly ok: boolean
	readonly failures: readonly Failure[]
	readonly trace: Trace
	readonly stats: Stats
	readonly hashes: readonly string[]
}
