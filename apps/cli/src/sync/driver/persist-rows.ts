import type { Database } from "bun:sqlite"
import {
	canonicalize,
	type JsonObject,
	type JsonValue,
	type RecordState,
} from "@trajectonomics/sync-core"
import type { EngineState } from "../engine"
import { waitingJson } from "../engine/snapshot"
import { keyOf } from "../store/mapping"
import { type StoredRecord, writeRecords } from "../store/tables"
import type { PendingChange } from "../store/tables-queue"
import type { Extra } from "./persist"

/** Writes the record rows whose fields, dirty flag, applied values or review codes changed, and deletes the rest. */
export function writeRecordRows(
	db: Database,
	state: EngineState,
	stored: ReadonlyMap<string, StoredRecord>,
	extra: Extra,
): void {
	const rows: StoredRecord[] = []
	const kept = new Set<string>()
	for (const record of state.records.values()) {
		const key = keyOf(record.type, record.id)
		kept.add(key)
		const prior = stored.get(key)
		const next = rowOf(record, key, state, prior, extra)
		if (!sameRow(prior, next)) rows.push(next)
	}
	writeRecords(db, rows)
	for (const prior of stored.values()) {
		if (!kept.has(keyOf(prior.type, prior.id))) deleteRow(db, prior)
	}
}

/** The row a record is stored as: this run's applied values and review codes where it set them, else the stored ones. */
function rowOf(
	record: RecordState,
	key: string,
	state: EngineState,
	prior: StoredRecord | undefined,
	extra: Extra,
): StoredRecord {
	return {
		type: record.type,
		id: record.id,
		fields: record.fields,
		applied: extra.applied?.has(key) ? (extra.applied.get(key) ?? null) : (prior?.applied ?? null),
		dirty: state.dirty.has(key),
		review: extra.review?.has(key) ? (extra.review.get(key) ?? null) : (prior?.review ?? null),
	}
}

/** Whether the stored row already holds what the next row holds, so the write can skip it. */
function sameRow(prior: StoredRecord | undefined, next: StoredRecord): boolean {
	return (
		prior !== undefined &&
		prior.dirty === next.dirty &&
		text(prior.fields) === text(next.fields) &&
		text(prior.applied) === text(next.applied) &&
		text(prior.review) === text(next.review)
	)
}

function deleteRow(db: Database, prior: StoredRecord): void {
	db.run("DELETE FROM sync_record WHERE type = ?1 AND id = ?2", [prior.type, prior.id])
}

function text(value: unknown): string {
	return canonicalize(value as JsonValue)
}

/** The held, quarantined and waiting changes as rows: a held change's blind id is its record key (ADR-0095 §3). */
export function pendingRows(state: EngineState): PendingChange[] {
	return [
		...state.held.map((change) =>
			pendingRow(
				change.seq,
				"held",
				keyOf(change.record.type, change.record.id),
				change.author,
				change,
			),
		),
		...state.quarantined.map((item) =>
			pendingRow(item.seq, "quarantined", item.blind, item.author, item),
		),
		...state.waiting.map((item) =>
			pendingRow(item.seq, "waiting", item.blind, item.change.author, waitingJson(item)),
		),
	]
}

function pendingRow(
	seq: number,
	kind: PendingChange["kind"],
	blindId: string,
	author: string,
	body: unknown,
): PendingChange {
	return { seq, kind, blindId, author, body: canonicalize(body as JsonObject) }
}
