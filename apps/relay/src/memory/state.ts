import type { InviteListing, Role } from "@trajectonomics/sync-core"
import { type Envelope, entryHash, type LogEntry, toHex } from "@trajectonomics/sync-core"
import type {
	AccountRecord,
	Hex,
	HistoryChange,
	SpaceMeta,
	StoredChange,
	StoredEnvelope,
	Tombstone,
} from "../core/ports"

/** One space's rows, as the memory store keeps them. */
export type SpaceData = {
	meta?: SpaceMeta
	tombstone?: Tombstone
	log: LogEntry[]
	heads: Map<Hex, number>
	envelopes: StoredEnvelope[]
	current: Map<string, StoredChange>
	history: HistoryChange[]
	historyId: number
	rate: Map<string, Map<number, number>>
	invites: Map<Hex, InviteListing>
}

export type AccountData = { record?: AccountRecord; spaces: Map<Hex, Role> }

export type MemoryState = { spaces: Map<Hex, SpaceData>; accounts: Map<string, AccountData> }

export const emptySpace = (): SpaceData => ({
	log: [],
	heads: new Map(),
	envelopes: [],
	current: new Map(),
	history: [],
	historyId: 1,
	rate: new Map(),
	invites: new Map(),
})

export const emptyState = (): MemoryState => ({ spaces: new Map(), accounts: new Map() })

/** Adds a log entry, its head and its envelopes, as the log's rows of `appendLog` and `create`. */
export function addEntry(data: SpaceData, entry: LogEntry, envelopes: readonly Envelope[]): void {
	data.log.push(entry)
	data.heads.set(toHex(entryHash(entry)), entry.n)
	data.envelopes.push(
		...envelopes.map((envelope) => ({
			n: entry.n,
			recipient: envelope.recipient,
			epoch: envelope.epoch,
			sealed: envelope.sealed,
		})),
	)
}
