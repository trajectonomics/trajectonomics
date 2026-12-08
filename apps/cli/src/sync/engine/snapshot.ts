import type { Clock, LogEntry, LogState, RecordState, Remembered } from "@trajectonomics/sync-core"
import { compareUtf8, toHex } from "@trajectonomics/sync-core"
import { ascending, sortRecords } from "./keys"
import type { BundleState, EngineState } from "./state"
import type { BatchItem, Candidate, QuarantinedChange, RecordKey } from "./types"

/**
 * Everything the engine keeps, as plain JSON. Keys, the identity's private key and the Ed25519 seed
 * are left out: a device opens its keys from the envelopes on each run (ADR-0095 §3).
 */
export type EngineSnapshot = {
	readonly me: string
	readonly spaceId: string
	readonly deviceId: string | null
	readonly entries: readonly LogEntry[]
	readonly logState: LogState
	readonly remembered: Remembered
	readonly knownHeads: readonly string[]
	readonly epochs: readonly number[]
	readonly records: readonly RecordState[]
	readonly clock: Clock
	readonly highestSeq: number
	readonly firstPull: boolean
	readonly bundle: {
		readonly accountId: string
		readonly trustedSigningKey: string
		readonly lastSeenVersion: number
	} | null
	readonly held: readonly Candidate[]
	readonly quarantined: readonly QuarantinedChange[]
	readonly sync: readonly Candidate[]
	readonly relaySeqs: Readonly<Record<string, number>>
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
		epochs: ascending([...state.keys.keys()]),
		records: sortRecords(state.records.values()).map(({ type, id, fields }) => ({
			type,
			id,
			fields,
		})),
		clock: state.clock,
		highestSeq: state.highestSeq,
		firstPull: state.firstPull,
		bundle: bundleJson(state.bundle),
		held: [...state.held],
		quarantined: [...state.quarantined],
		sync: [...state.sync],
		relaySeqs: Object.fromEntries(state.relaySeqs),
		dirty: [...state.dirty.values()].map(({ type, id }) => ({ type, id })),
		batch: state.batch === undefined ? null : [...state.batch],
		cleanSincePush: state.cleanSincePush,
		lastAppliedSeq: state.lastAppliedSeq,
		generation: state.generation,
		restore: state.restore === undefined ? null : [...state.restore].sort(compareUtf8),
	}
}

function bundleJson(bundle: BundleState | undefined): EngineSnapshot["bundle"] {
	if (bundle === undefined) return null
	return {
		accountId: bundle.accountId,
		trustedSigningKey: toHex(bundle.trustedSigningKey),
		lastSeenVersion: bundle.lastSeenVersion,
	}
}
