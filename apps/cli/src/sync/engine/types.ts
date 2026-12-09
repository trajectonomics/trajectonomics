import type { Clock, PulledChange, Random, RecordState } from "@trajectonomics/sync-core"

/** A record's identity: its type and its id. The engine keys records by it and names them in its output. */
export type RecordKey = { readonly type: string; readonly id: string }

/** A change's kind against the record it names: a new record, a change, or a delete. */
export type Kind = "create" | "change" | "delete"

/**
 * The author and log head `n` of the change a device last applied to a record. A numeric cause is checked
 * against it, so a re-sign names the entry that removed the record's previous author (ADR 0002, decision 5).
 */
export type RecordOrigin = { readonly author: string; readonly headN: number }

/**
 * A change the device has accepted for settling, or holds back for approval: its relay `seq`, author, kind and
 * record. Its `cause` is the wire's, when the change named one; settling passes it on to the hold only when
 * `checkCause` does. A key is left out, never set to `undefined`, because a stored change is canonical JSON.
 */
export type Candidate = {
	readonly seq: number
	readonly author: string
	readonly kind: Kind
	readonly record: RecordState
	readonly cause?: number | "restore"
	/** The index of the change's log head among the device's known heads, when it names one. */
	readonly headN?: number
}

/** A change whose clock is too far ahead to take yet. It keeps its author, blind id, cause and decrypted record until a recheck releases it. */
export type QuarantinedChange = {
	readonly seq: number
	readonly author: string
	readonly blind: string
	readonly record: RecordState
	readonly cause?: number | "restore"
	readonly headN?: number
}

/** A pulled change refused for now as `unknown-epoch` or `not-a-writer` (ADR-0095 §8). It keeps the wire change until a recheck settles it. */
export type WaitingChange = {
	readonly seq: number
	readonly blind: string
	readonly change: PulledChange
}

/** What the engine says about one input: a verdict per change, in seq order where a pull has them. */
export type Verdict = {
	readonly verdict: "applied" | "refused" | "held" | "warned"
	readonly seq?: number
	readonly problem?: string
}

/**
 * The end state the shared scenario vectors pin (`packages/sync-core/scripts/vectors/scenario-types.ts`).
 * `stateHash` is the lowercase hex of sync-core's `stateHash` over the records.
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

/** One epoch's keys, in hex, as a start names them. */
export type KeyHex = {
	readonly epoch: number
	readonly spaceKey: string
	readonly indexKey: string
}

/** A push batch the device sent and waits on: the record it came from, its blind id, and the fields it pushed. */
export type BatchItem = { readonly key: RecordKey; readonly blind: string; readonly pushed: string }

/** The clock and the randomness a step may use. Nothing else reaches the engine. */
export type Deps = { readonly nowMs: number; readonly random: Random }
