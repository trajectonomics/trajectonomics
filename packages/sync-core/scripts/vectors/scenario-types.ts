import type { Clock } from "../../src/clock"
import type { DeletionNotice } from "../../src/deletion"
import type { JsonValue, LogEntry } from "../../src/index"
import type { RecordState } from "../../src/merge"

/** What the device says about one step: a list of verdicts, in seq order where a pull has them. */
export type Verdict = {
	readonly verdict: "applied" | "refused" | "held" | "warned"
	readonly seq?: number
	readonly problem?: string
}

/**
 * The device's state after a scenario. Each seq list is ascending. `stateHash` is the lowercase hex of
 * `stateHash(records)` (ADR 0008, decision 6): two devices that hold the same records have the same hash.
 */
export type EndState = {
	readonly records: readonly RecordState[]
	readonly held: readonly number[]
	readonly quarantined: readonly number[]
	readonly waiting: readonly number[]
	readonly pending: readonly number[]
	readonly highestSeq: number
	readonly log: { readonly n: number; readonly head: string }
	readonly epochs: readonly number[]
	readonly bundleVersion: number | null
	readonly clock: Clock
	readonly stateHash: string
}

export type KeyHex = {
	readonly epoch: number
	readonly spaceKey: string
	readonly indexKey: string
}

/** The state a device starts from. The log is expanded: a list of entries, not a name. */
export type Start = {
	readonly me: string
	readonly x25519: string
	readonly spaceId: string
	readonly log: readonly LogEntry[]
	readonly keys: readonly KeyHex[]
	readonly records: readonly RecordState[]
	readonly highestSeq: number
	readonly clock: Clock
	readonly nowMs: number
	readonly firstPull: boolean
	readonly bundle: {
		readonly accountId: string
		readonly trustedSigningKey: string
		readonly lastSeenVersion: number
	} | null
}

/** One thing the relay or the person does, in the order a device meets it. */
export type Step =
	| {
			readonly relay: "pull"
			readonly response: {
				readonly changes: readonly unknown[]
				readonly cursor: number
				readonly more: boolean
			}
	  }
	| { readonly relay: "log"; readonly entries: unknown }
	| { readonly relay: "deletion"; readonly notice: DeletionNotice }
	| { readonly relay: "envelope"; readonly epoch: number; readonly envelope: unknown }
	| { readonly relay: "bundle"; readonly bundle: unknown }
	/**
	 * A join request the relay delivers for an open invite whose secret this device holds (ADR 0010,
	 * decision 3). Checked with `checkJoinRequest`: the device refuses a request whose MAC or card does
	 * not bind the invitee's keys to the secret and space, and applies an honest one.
	 */
	| { readonly relay: "join-request"; readonly secret: string; readonly request: unknown }
	| { readonly relay: "unavailable" | "space-deleted" }
	/**
	 * The storage generation a relay response named (32 lowercase hex). The first one is recorded. A different
	 * one restarts the device's sync from seq 0 and drops its open state, because the seqs it holds name other
	 * changes under the new generation (ADR 0002, decision 11).
	 */
	| { readonly relay: "generation"; readonly generation: string }
	| {
			readonly client: "edit"
			readonly type: string
			readonly id: string
			readonly field: string
			readonly value: JsonValue
	  }
	/** Releases each quarantined change whose clocks the device accepts now, and checks each waiting change again. */
	| { readonly client: "recheck" }
	/** Applies each held change whose author still writes at the current log head, and refuses the rest as `not-a-writer`. */
	| { readonly client: "approve" }
	/** The device's wall clock reads `nowMs` from this step on. It is the runner's environment, not an engine input. */
	| { readonly client: "time"; readonly nowMs: number }

export type Scenario = { readonly start: Start; readonly steps: readonly Step[] }

export type Outcome = { readonly steps: Verdict[][]; readonly state: EndState }
