import type { LogState } from "@trajectonomics/sync-core"
import type { HistoryChange, SpaceMeta, StoredChange, Tombstone } from "../core/index"

/** A change row as the `changes` and `history` tables hold it. Blobs come back as fresh `Uint8Array`s. */
export type ChangeRow = {
	readonly seq: number
	readonly blind_id: string
	readonly epoch: number
	readonly author: string
	readonly log_head: string
	readonly ciphertext: Uint8Array
	readonly signature: Uint8Array
	readonly cause: string | null
	readonly received_at: number
}

export type HistoryRow = ChangeRow & { readonly history_id: number; readonly replaced_at: number }

export type SpaceRow = {
	readonly space_id: string
	readonly generation: string
	readonly seq: number
	readonly bytes: number
	readonly state: string
	readonly created_at: number
}

export type TombstoneRow = {
	readonly kind: string
	readonly at: number
	readonly notice: string | null
}

/** The columns of a change, in the order `changeOf` reads them. */
export const CHANGE_COLUMNS =
	"seq, blind_id, epoch, author, log_head, ciphertext, signature, cause, received_at"

/** `cause` is stored as JSON, and absent when the change has none, so the key is left out of the object. */
export function causeText(cause: StoredChange["cause"]): string | null {
	return cause === undefined ? null : JSON.stringify(cause)
}

export function changeOf(row: ChangeRow): StoredChange {
	return {
		seq: row.seq,
		blind_id: row.blind_id,
		epoch: row.epoch,
		author: row.author,
		log_head: row.log_head,
		ciphertext: new Uint8Array(row.ciphertext),
		signature: new Uint8Array(row.signature),
		...(row.cause === null ? {} : { cause: JSON.parse(row.cause) as number | "restore" }),
		received_at: row.received_at,
	}
}

export function historyOf(row: HistoryRow): HistoryChange {
	return { ...changeOf(row), history_id: row.history_id, replaced_at: row.replaced_at }
}

export function metaOf(row: SpaceRow): SpaceMeta {
	return {
		space_id: row.space_id,
		generation: row.generation,
		seq: row.seq,
		bytes: row.bytes,
		state: JSON.parse(row.state) as LogState,
		created_at: row.created_at,
	}
}

export function tombstoneOf(row: TombstoneRow): Tombstone {
	if (row.kind === "lapsed") return { kind: "lapsed", at: row.at }
	const notice = row.notice === null ? null : JSON.parse(row.notice)
	return { kind: "deleted", at: row.at, notice }
}

/** A deleted space's notice as stored, or `null` when there is none to keep. */
export function noticeText(tombstone: Tombstone): string | null {
	return tombstone.kind === "deleted" && tombstone.notice !== null
		? JSON.stringify(tombstone.notice)
		: null
}
