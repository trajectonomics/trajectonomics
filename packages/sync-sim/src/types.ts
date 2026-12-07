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
	readonly faults: Readonly<Record<string, number>>
	readonly holds: number
	readonly quarantines: number
	readonly conflicts: number
	readonly realTies: number
	readonly convergent: number
	readonly excluded: number
	/** Membership ops accepted by the relay, restores applied and cause checks at devices, by name. */
	readonly tally: Readonly<Record<string, number>>
	/** Changes the relay accepted with a numeric cause: re-signs (ADR 0002, decision 4). */
	readonly resigned: number
}

export type RunResult = {
	readonly ok: boolean
	readonly failures: readonly Failure[]
	readonly trace: Trace
	readonly stats: Stats
	readonly hashes: readonly string[]
}
