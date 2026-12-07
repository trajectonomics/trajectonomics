import type {
	Clock,
	LogEntry,
	LogState,
	mergeRecords,
	PulledChange,
	RecordState,
	Remembered,
} from "@trajectonomics/sync-core"

/** A record's wire form for one epoch, log head, signer and cause, and the signature over it (ADR 0003). */
export type Sealed = {
	readonly content: string
	readonly epoch: number
	readonly logHead: string
	readonly signer: number
	readonly cause: number | "restore" | undefined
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

/** A change whose signature verified and whose record decrypted, its clocks not yet checked. */
export type Decoded = {
	readonly change: PulledChange
	readonly key: string
	readonly blind: string
	readonly incoming: RecordState
}

/** A change held back for the person (ADR 0002, decision 4), with its decrypted version. */
export type HeldChange = {
	readonly key: string
	readonly blind: string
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

/** The record of one hold, one per author per page (ADR 0008: every hold is reported). */
export type Report = {
	readonly tick: number
	readonly space: number
	readonly author: string
	readonly count: number
}

/** The author and log head number of the latest change a device has seen for a blind id. */
export type Seen = { readonly author: string; readonly headN: number }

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
	/** Who last applied each record, at which change head, and at which of the device's own heads. */
	readonly authorOf: Map<string, { readonly author: string; readonly headN: number; readonly appliedN: number; readonly writer: boolean }>
	/** The latest change seen per blind id, applied or waiting, for a cause's previous author. */
	readonly seen: Map<string, Seen>
	/** The last sealed version of each record, reused by a push whose content has not changed since. */
	readonly sealed: Map<string, Sealed>
	cursor: number
	cleanEpoch: number | undefined
	/** The newest epoch this device held a key for while its account was a member. */
	memberEpoch: number
	/** Every epoch whose key this device has been given (ADR 0004: keys only while a member). */
	readonly usedEpochs: Set<number>
	/** Set when a pull is refused for membership: the space's pulls go on, but its pushes do not. */
	evicted: boolean
	/** Set on the first successful pull after an eviction: that pull holds nothing (ADR 0002). */
	rejoined: boolean
	/** Whether a settle drain has already tried this space's pull, which an evicted space does once per drain. */
	attempted: boolean
	/** The entries whose re-sign this device has finished (ADR 0002, decision 4). */
	readonly resignDone: Set<number>
	readonly waiting: Map<string, PulledChange>
	quarantine: Decoded[]
	held: HeldPull[]
	readonly reports: Report[]
}

/** A re-sign in progress on one device: the entry it answers and the scan's cursor (ADR 0002, decision 4). */
export type Resign = {
	readonly space: number
	readonly entry: number
	readonly target: string
	cursor: number
	more: boolean
	pushed: boolean
	attempts: number
}

/** The one request a device has in flight (ADR 0002): it times out after a few ticks. */
export type Outstanding = {
	readonly id: string
	readonly op: "push" | "pull" | "log" | "history"
	readonly purpose?: "resign"
	readonly space: number
	readonly sent: number
	readonly keys: readonly string[]
	readonly snapshot: ReadonlyMap<string, string>
	readonly epoch: number
	/** The cursor a pull asked from, so a first pull is one that asked from 0. */
	readonly from?: number
	/** The membership entry a log request carries, appended on acceptance. */
	readonly entry?: LogEntry
	readonly toTick?: number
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
	resign: Resign | undefined
	sequence: number
	holdsDetected: number
	silentApplies: number
	quarantines: number
	merge: typeof mergeRecords
}

/** A record in a device's state, keyed by its type and id. */
export const keyOf = (type: string, id: string): string => `${type}\u0000${id}`
