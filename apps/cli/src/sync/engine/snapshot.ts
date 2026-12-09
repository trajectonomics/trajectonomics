import type {
	Clock,
	LogEntry,
	LogState,
	PulledChange,
	RecordState,
	Remembered,
} from "@trajectonomics/sync-core"
import { compareUtf8, toBase64url } from "@trajectonomics/sync-core"
import { sortRecords } from "./keys"
import type { EngineState } from "./state"
import type { BatchItem, Candidate, QuarantinedChange, RecordKey, WaitingChange } from "./types"

/** A pulled change as JSON: its binary fields in unpadded base64url, as the relay sends them. */
export type PulledJson = Omit<
	PulledChange,
	"blind_id" | "log_head" | "ciphertext" | "signature"
> & {
	readonly blind_id: string
	readonly log_head: string
	readonly ciphertext: string
	readonly signature: string
}

/** A waiting change as JSON. */
export type WaitingJson = {
	readonly seq: number
	readonly blind: string
	readonly change: PulledJson
}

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
		dirty: [...state.dirty.values()].map(({ type, id }) => ({ type, id })),
		batch: state.batch === undefined ? null : [...state.batch],
		cleanSincePush: state.cleanSincePush,
		lastAppliedSeq: state.lastAppliedSeq,
		generation: state.generation,
		restore: state.restore === undefined ? null : [...state.restore].sort(compareUtf8),
	}
}

/** A waiting change as JSON, its wire change's bytes in base64url. */
export function waitingJson({ seq, blind, change }: WaitingChange): WaitingJson {
	const { blind_id, log_head, ciphertext, signature, ...rest } = change
	return {
		seq,
		blind,
		change: {
			...rest,
			blind_id: toBase64url(blind_id),
			log_head: toBase64url(log_head),
			ciphertext: toBase64url(ciphertext),
			signature: toBase64url(signature),
		},
	}
}
