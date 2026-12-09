import type { Database } from "bun:sqlite"
import { canonicalize, type JsonObject, type JsonValue } from "@trajectonomics/sync-core"
import { keyOf, type LocalRecord, localValues } from "./mapping"
import type { StoredRecord } from "./tables-records"

/**
 * One field a local write changed, for the engine to tick and set on the record (cli ADR-0095 §5).
 * `atMs` is the row's `updated_at` in milliseconds.
 */
export type Edit = { type: string; id: string; field: string; value: JsonValue; atMs: number }

/** The local edits found, and the `applied` values each changed record now holds. */
export type LocalEdits = { edits: Edit[]; applied: Map<string, JsonObject> }

// The leg keys traj maps. A leg key it does not map is the record's own and survives a legs edit.
const MAPPED_LEG_KEYS: ReadonlySet<string> = new Set([
	"account",
	"amount",
	"currency",
	"openretire.dimensions",
])

function isObject(value: JsonValue | undefined): value is JsonObject {
	return typeof value === "object" && value !== null && !Array.isArray(value)
}

/**
 * The row's legs, with the unmapped keys of the record's legs copied onto the leg at the same index
 * when its account is the same (cli ADR-0095 §4). A leg that changed account keeps none of them.
 */
function withUnmappedLegKeys(legs: JsonValue, current: JsonValue | undefined): JsonValue {
	if (!Array.isArray(legs) || !Array.isArray(current)) return legs
	return legs.map((leg, index) => {
		const before = current[index]
		if (!isObject(leg) || !isObject(before) || before["account"] !== leg["account"]) return leg
		const kept = Object.entries(before).filter(([key]) => !MAPPED_LEG_KEYS.has(key))
		return { ...Object.fromEntries(kept), ...leg }
	})
}

// `shape` is derived from the accounts a transaction posts to, so an account's type can change it
// with no edit of the person's. It is written only with the legs it describes (cli ADR-0095 §4).
const SHAPE = "shape"

/**
 * The names of the fields whose mapped value differs from `applied`; an absent field is null.
 * `shape` is never one of them: `changedEdits` writes it with `legs` instead.
 */
function changedFields(values: JsonObject, applied: JsonObject): string[] {
	const names = new Set([...Object.keys(values), ...Object.keys(applied)])
	return [...names]
		.filter((name) => name !== SHAPE)
		.filter((name) => canonicalize(values[name] ?? null) !== canonicalize(applied[name] ?? null))
		.sort()
}

function valueFor(row: LocalRecord, field: string, record: StoredRecord): JsonValue {
	const value = row.values[field] ?? null
	if (field !== "legs") return value
	const current = record.fields["legs"]?.[0]
	return withUnmappedLegKeys(value, current)
}

function editOf(row: LocalRecord, field: string, value: JsonValue): Edit {
	return { type: row.type, id: row.id, field, value, atMs: row.updatedAtMs }
}

/** A new record's edits: every mapped field its row has, except the ones that are null. */
function newRecordEdits(row: LocalRecord): Edit[] {
	return Object.entries(row.values)
		.filter(([, value]) => value !== null)
		.map(([field, value]) => editOf(row, field, value))
}

/**
 * An existing record's edits: the fields that differ from what it last agreed with. A transaction
 * whose legs changed also gets its `shape`, the row's current one (cli ADR-0095 §4).
 */
function changedEdits(row: LocalRecord, record: StoredRecord, applied: JsonObject): Edit[] {
	const changed = changedFields(row.values, applied)
	const fields = changed.includes("legs") ? [...changed, SHAPE].sort() : changed
	return fields.map((field) => editOf(row, field, valueFor(row, field, record)))
}

/**
 * The local edits since each record last agreed with its row, found by comparing every row with
 * the record's `applied` values (cli ADR-0095 §5). Never compared with the merged fields, so a
 * remote change waiting for review is not read as a local edit that reverts it. A row no record
 * holds is a new record: each of its non-null mapped fields is an edit. A record whose `applied`
 * is null never agreed with its row, so it has no edits yet.
 */
export function localEdits(db: Database, records: readonly StoredRecord[]): LocalEdits {
	const stored = new Map(records.map((record) => [keyOf(record.type, record.id), record]))
	const edits: Edit[] = []
	const applied = new Map<string, JsonObject>()
	for (const row of localValues(db)) {
		const key = keyOf(row.type, row.id)
		const record = stored.get(key)
		if (record === undefined) {
			edits.push(...newRecordEdits(row))
			applied.set(key, row.values)
			continue
		}
		if (record.applied === null) continue
		const found = changedEdits(row, record, record.applied)
		if (found.length === 0) continue
		edits.push(...found)
		applied.set(key, row.values)
	}
	return { edits, applied }
}
