import type { Database } from "bun:sqlite"
import type { JsonObject } from "@trajectonomics/sync-core"
import { type AppError, isAppError } from "../../errors"
import { readKeys } from "../keys/keys-io"
import { readDevice, readSpace } from "../store/tables"
import { type PendingChange, readPending } from "../store/tables-queue"
import { readRecords } from "../store/tables-records"
import type { RecordRef } from "./session"

/** `sync status` (ADR-0095 §1): what this device holds, read from the keys file and the tables, with no network. */
export type SyncStatus =
	| { readonly setUp: false; readonly missing: readonly string[] }
	| {
			readonly setUp: true
			readonly relay: string
			readonly accountId: string
			readonly spaceId: string
			readonly deviceId: string | null
			readonly generation: string | null
			readonly highestSeq: number
			readonly deleted: boolean
			readonly deletedTold: boolean
			readonly unpushed: { readonly count: number; readonly records: readonly RecordRef[] }
			readonly held: { readonly count: number; readonly records: readonly RecordRef[] }
			readonly quarantined: { readonly count: number; readonly records: readonly RecordRef[] }
			/** Waiting changes are named by blind id: their record is not decrypted until a recheck. */
			readonly waiting: { readonly count: number; readonly blindIds: readonly string[] }
			readonly review: readonly (RecordRef & { readonly codes: readonly string[] })[]
			readonly keyStore: "file"
			readonly keyNote: string
			readonly comparison: JsonObject | null
			readonly gone: JsonObject | null
	  }

export function syncStatus(home: string, db: Database): SyncStatus | AppError {
	const keys = readKeys(home)
	if (isAppError(keys)) return keys
	const device = readDevice(db)
	const row = device === null ? null : readSpace(db, device.ledgerSpace)
	const missing = [...(keys === null ? ["keys file"] : []), ...(row === null ? ["sync state"] : [])]
	if (keys === null || row === null || device === null) return { setUp: false, missing }
	const spaceId = row.spaceId
	const records = readRecords(db, spaceId)
	const pending = readPending(db, spaceId)
	const held = pending.filter((change) => change.kind === "held")
	const quarantined = pending.filter((change) => change.kind === "quarantined")
	const waiting = pending.filter((change) => change.kind === "waiting")
	return {
		setUp: true,
		relay: keys.relay,
		accountId: keys.accountId,
		spaceId,
		deviceId: device.deviceId,
		generation: row.meta.generation,
		highestSeq: row.meta.highestSeq,
		deleted: row.meta.deleted === true,
		deletedTold: row.meta.deletedTold === true,
		unpushed: refsOf(records.filter((record) => record.dirty)),
		held: { count: held.length, records: held.map(heldRef) },
		quarantined: { count: quarantined.length, records: quarantined.map(quarantinedRef) },
		waiting: { count: waiting.length, blindIds: waiting.map((change) => change.blindId) },
		review: records.flatMap((record) =>
			record.review === null ? [] : [{ type: record.type, id: record.id, codes: record.review }],
		),
		keyStore: keys.keyStore,
		keyNote: "The account root key is stored in the keys file, protected only by the file's mode.",
		comparison: row.meta.comparison,
		gone: row.meta.gone,
	}
}

function refsOf(records: readonly { readonly type: string; readonly id: string }[]): {
	readonly count: number
	readonly records: readonly RecordRef[]
} {
	return { count: records.length, records: records.map(({ type, id }) => ({ type, id })) }
}

/** A held change's blind id is its record key (ADR-0095 §3). */
function heldRef(change: PendingChange): RecordRef {
	const [type, id] = JSON.parse(change.blindId) as [string, string]
	return { type, id }
}

function quarantinedRef(change: PendingChange): RecordRef {
	const { record } = JSON.parse(change.body) as { readonly record: RecordRef }
	return { type: record.type, id: record.id }
}
