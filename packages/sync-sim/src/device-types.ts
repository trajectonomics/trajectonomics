import type {
	Clock,
	Envelope,
	LogEntry,
	LogState,
	mergeRecords,
	PulledChange,
	RecordState,
	Remembered,
} from "@trajectonomics/sync-core"
import type { Decoded } from "./device-decode"
import type { Report } from "./device-hold"
import type { OwedResign } from "./device-resign-types"
import type { OwedRestore, RestoredReport } from "./device-restore-types"

/** A record's wire form for one epoch, log head and cause, and the signature over it (ADR 0003). */
export type Sealed = {
	readonly content: string
	readonly epoch: number
	readonly logHead: string
	readonly cause: "restore" | undefined
	readonly blind: Uint8Array
	readonly ciphertext: Uint8Array
	readonly signature: Uint8Array
	/** The same bytes in the wire's base64url, which a re-push sends again without encoding. */
	readonly wire: {
		readonly blind_id: string
		readonly log_head: string
		readonly ciphertext: string
		readonly signature: string
	}
}

/** A change held back for the person (ADR 0002, decision 4), with its decrypted version. */
export type HeldChange = {
	readonly key: string
	readonly seq: number
	readonly author: string
	readonly headN: number
	readonly incoming: RecordState
}

export type HeldPull = {
	readonly tick: number
	readonly author: string
	readonly changes: HeldChange[]
}

/** What a device knows of one space. Each map is keyed by `keyOf` unless it says otherwise. */
export type DeviceSpace = {
	readonly index: number
	readonly spaceId: string
	log: LogEntry[]
	/** Each entry's hash in hex, kept as the log grows, so a head's number is a lookup. */
	heads: string[]
	/** The replay as it stood at `length` entries, kept until the log grows. */
	replayed: { readonly length: number; readonly state: LogState } | undefined
	remembered: Remembered | undefined
	readonly records: Map<string, RecordState>
	readonly baseSeq: Map<string, number>
	readonly dirty: Map<string, boolean>
	readonly authorOf: Map<string, { readonly author: string; readonly headN: number }>
	/** The last sealed version of each record, reused by a push whose content has not changed since. */
	readonly sealed: Map<string, Sealed>
	cursor: number
	cleanEpoch: number | undefined
	/** Set when a page names a log head this log lacks: the next pull is preceded by a log read (ADR 0004). */
	needsLog: boolean
	/** The head a log read after an unknown-head page must reach: still unknown after it, the relay is at fault. */
	refusedHead: string | undefined
	/** A head a whole log read left unknown: pages naming it are dropped without reading the log again. */
	deadHead: string | undefined
	/** The space's `Sync-Generation`, from the first answer that carried one (relay ADR 0001, decision 5). */
	generation: string | undefined
	/** The epochs whose keys this copy holds, from the envelopes addressed to its account (and its own appends). */
	readonly epochs: Set<number>
	/** The log length when a stale-log refusal last set `needsLog`: a log read that leaves it there is unexplained. */
	refusedAt: number | undefined
	readonly waiting: Map<string, PulledChange>
	quarantine: Decoded[]
	/** The owner restore owed in this space, or `undefined` when none is. */
	restore: OwedRestore | undefined
	/** The re-signs owed in this space, in the order they were owed: only the first is stepped. */
	resign: OwedResign[]
	held: HeldPull[]
	readonly reports: Report[]
}

/** The one request a device has in flight (ADR 0002): it times out after a few ticks. A log read is its own request. */
export type Outstanding = {
	readonly id: string
	readonly op: "push" | "pull" | "log" | "history" | "append" | "resign"
	readonly space: number
	readonly sent: number
	readonly keys: readonly string[]
	readonly snapshot: ReadonlyMap<string, string>
	readonly epoch: number
	/** The membership entry an `append` sent, to join the device's log when the relay accepts it. */
	readonly entry?: LogEntry
	/** The envelopes that append carried, whose epochs for this device's account it then holds. */
	readonly envelopes?: readonly Envelope[]
}

export type Device = {
	readonly index: number
	readonly id: string
	readonly account: number
	drift: number
	online: boolean
	restartAt: number | undefined
	clock: Clock
	readonly spaces: Map<number, DeviceSpace>
	outstanding: Outstanding | undefined
	/** Reports of the restores this device has finished, until the checker takes them. */
	restoredReports: RestoredReport[]
	sequence: number
	holdsDetected: number
	/** Reports handed over over the device's life, kept after a copy is evicted with its reports. */
	holdReports: number
	silentApplies: number
	quarantines: number
	merge: typeof mergeRecords
}

export { keyOf } from "./record-key"
