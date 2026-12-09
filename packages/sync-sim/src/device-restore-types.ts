/** A restore this device owes in a space: read the history, pull, then re-stamp from the rows kept. */
export type OwedRestore = {
	readonly toTick: number
	phase: "history" | "pull" | "restamp"
	rows: HistoryRow[]
	cursor: number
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

export type { RestoredReport } from "./seam"
