import type { Clock, LogEntry, LogState, RecordState, Remembered } from "@trajectonomics/sync-core"
import type { BatchItem, Candidate, QuarantinedChange, RecordKey, WaitingChange } from "./types"

/** One epoch's keys as bytes. They are opened from the envelopes, never snapshotted. */
export type Keys = { readonly spaceKey: Uint8Array; readonly indexKey: Uint8Array }

/** The account and the Ed25519 seed that sign this device's changes. */
export type Signer = { readonly accountId: string; readonly ed25519Seed: Uint8Array }

/** The newest key bundle the device trusts: its signer, the signer's key, and the newest version seen. */
export type BundleState = {
	readonly accountId: string
	readonly trustedSigningKey: Uint8Array
	readonly lastSeenVersion: number
}

/**
 * The engine's state. `step` never changes it: it returns a new state built from a copy, and a
 * caller may keep the old one. Keys and the identity's private key live here, never in a snapshot.
 */
export type EngineState = {
	readonly me: string
	readonly x25519: Uint8Array
	readonly spaceId: string
	readonly deviceId: string | undefined
	readonly signer: Signer | undefined
	readonly logState: LogState
	readonly entries: readonly LogEntry[]
	readonly remembered: Remembered
	readonly knownHeads: readonly string[]
	readonly keys: ReadonlyMap<number, Keys>
	readonly records: ReadonlyMap<string, RecordState>
	readonly clock: Clock
	readonly highestSeq: number
	readonly firstPull: boolean
	/** True once the owner's deletion notice has been accepted: the space has ended. */
	readonly deleted: boolean
	readonly bundle: BundleState | undefined
	readonly held: readonly Candidate[]
	readonly quarantined: readonly QuarantinedChange[]
	readonly waiting: readonly WaitingChange[]
	readonly sync: readonly Candidate[]
	readonly relaySeqs: ReadonlyMap<string, number>
	readonly dirty: ReadonlyMap<string, RecordKey>
	readonly batch: readonly BatchItem[] | undefined
	readonly cleanSincePush: boolean
	readonly lastAppliedSeq: number
	readonly generation: string | null
	readonly restore: ReadonlySet<string> | undefined
}

/** The copy one step writes into. It has the same fields as `EngineState`, with mutable collections. */
export type Working = {
	me: string
	x25519: Uint8Array
	spaceId: string
	deviceId: string | undefined
	signer: Signer | undefined
	logState: LogState
	entries: LogEntry[]
	remembered: Remembered
	knownHeads: string[]
	keys: Map<number, Keys>
	records: Map<string, RecordState>
	clock: Clock
	highestSeq: number
	firstPull: boolean
	deleted: boolean
	bundle: BundleState | undefined
	held: Candidate[]
	quarantined: QuarantinedChange[]
	waiting: WaitingChange[]
	sync: Candidate[]
	relaySeqs: Map<string, number>
	dirty: Map<string, RecordKey>
	batch: BatchItem[] | undefined
	cleanSincePush: boolean
	lastAppliedSeq: number
	generation: string | null
	restore: Set<string> | undefined
}

/** A mutable copy of `state` for one step. Records are immutable values, so copying the maps is enough. */
export function workingOf(state: EngineState): Working {
	return {
		me: state.me,
		x25519: state.x25519,
		spaceId: state.spaceId,
		deviceId: state.deviceId,
		signer: state.signer,
		logState: state.logState,
		entries: [...state.entries],
		remembered: state.remembered,
		knownHeads: [...state.knownHeads],
		keys: new Map(state.keys),
		records: new Map(state.records),
		clock: state.clock,
		highestSeq: state.highestSeq,
		firstPull: state.firstPull,
		deleted: state.deleted,
		bundle: state.bundle,
		held: [...state.held],
		quarantined: [...state.quarantined],
		waiting: [...state.waiting],
		sync: [...state.sync],
		relaySeqs: new Map(state.relaySeqs),
		dirty: new Map(state.dirty),
		batch: state.batch === undefined ? undefined : [...state.batch],
		cleanSincePush: state.cleanSincePush,
		lastAppliedSeq: state.lastAppliedSeq,
		generation: state.generation,
		restore: state.restore === undefined ? undefined : new Set(state.restore),
	}
}
