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

export type EndState = {
	readonly records: readonly RecordState[]
	readonly held: readonly number[]
	readonly quarantined: readonly number[]
	readonly pending: readonly number[]
	readonly highestSeq: number
	readonly log: { readonly n: number; readonly head: string }
	readonly epochs: readonly number[]
	readonly bundleVersion: number | null
	readonly clock: Clock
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
	| { readonly relay: "unavailable" | "space-deleted" }
	| {
			readonly client: "edit"
			readonly type: string
			readonly id: string
			readonly field: string
			readonly value: JsonValue
	  }

export type Scenario = { readonly start: Start; readonly steps: readonly Step[] }

export type Outcome = { readonly steps: Verdict[][]; readonly state: EndState }
