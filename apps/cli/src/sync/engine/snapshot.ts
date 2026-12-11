import type { Clock, LogEntry, LogState, RecordState, Remembered } from "@trajectonomics/sync-core"
import { compareUtf8 } from "@trajectonomics/sync-core"
import { sortRecords } from "./keys"
import { type WaitingJson, waitingJson } from "./snapshot-waiting"
import type { EngineState } from "./state"
import type { BatchItem, Candidate, QuarantinedChange, RecordKey, RecordOrigin } from "./types"

/**
 * Everything the engine keeps, as plain JSON. Keys, the identity's private key, the Ed25519 seed and the
 * bundle's trust anchor are left out (ADR-0095 §3): a device reads them from its keys on each run. The
 * snapshot keeps only the newest bundle version the device has seen.
 */
export type EngineSnapshot = {
	readonly me: string
	readonly spaceId: string
	readonly deviceId: string | null
	readonly entries: readonly LogEntry[]
	readonly logState: LogState
	readonly remembered: Remembered
	readonly knownHeads: readonly string[]
	readonly records: readonly RecordState[]
	readonly clock: Clock
	readonly highestSeq: number
	readonly firstPull: boolean
	/** Absent in a snapshot saved before the field existed, which loads as not deleted. */
	readonly deleted?: boolean
	readonly bundleVersion: number | null
	readonly held: readonly Candidate[]
	readonly quarantined: readonly QuarantinedChange[]
	readonly waiting: readonly WaitingJson[]
	readonly sync: readonly Candidate[]
	readonly relaySeqs: Readonly<Record<string, number>>
	/** Absent in a snapshot saved before the field existed, which loads with no origins. */
	readonly origins?: Readonly<Record<string, RecordOrigin>>
	readonly dirty: readonly RecordKey[]
	readonly batch: readonly BatchItem[] | null
	readonly cleanSincePush: boolean
	readonly lastAppliedSeq: number
	readonly generation: string | null
	readonly restore: readonly string[] | null
}

/** The engine as a snapshot: plain JSON that a later change can persist. */
export function snapshotOf(state: EngineState): EngineSnapshot {
	return {
		me: state.me,
		spaceId: state.spaceId,
		deviceId: state.deviceId ?? null,
		entries: [...state.entries],
		logState: state.logState,
		remembered: state.remembered,
		knownHeads: [...state.knownHeads],
		records: sortRecords(state.records.values()).map(({ type, id, fields }) => ({
			type,
			id,
			fields,
		})),
		clock: state.clock,
		highestSeq: state.highestSeq,
		firstPull: state.firstPull,
		deleted: state.deleted,
		bundleVersion: state.bundle?.lastSeenVersion ?? null,
		held: [...state.held],
		quarantined: [...state.quarantined],
		waiting: state.waiting.map(waitingJson),
		sync: [...state.sync],
		relaySeqs: Object.fromEntries(state.relaySeqs),
		origins: Object.fromEntries(state.origins),
		dirty: [...state.dirty.values()].map(({ type, id }) => ({ type, id })),
		batch: state.batch === undefined ? null : [...state.batch],
		cleanSincePush: state.cleanSincePush,
		lastAppliedSeq: state.lastAppliedSeq,
		generation: state.generation,
		restore: state.restore === undefined ? null : [...state.restore].sort(compareUtf8),
	}
}
