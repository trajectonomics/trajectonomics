import type { RecordState } from "@trajectonomics/sync-core"

/** A restore this device owes in a space: read the history, pull, then re-stamp from the rows kept. */
export type OwedRestore = {
	readonly toTick: number
	phase: "history" | "pull" | "restamp"
	rows: HistoryRow[]
	cursor: number
	/** The current versions the restore pull read, by blind id: for a blind id with no kept history row. */
	readonly pulled: Map<string, RecordState>
}

/** One history row as the relay answers it: the wire form, with the times the relay received and replaced it. */
export type HistoryRow = {
	readonly blind_id: string
	readonly epoch: number
	readonly ciphertext: string
	readonly received_at: number
	readonly replaced_at: number
	readonly seq: number
}

/** What a finished restore hands the checker: the re-stamped states, one per record it restored. */
export type RestoredReport = {
	readonly space: number
	readonly toTick: number
	readonly records: readonly RecordState[]
}
