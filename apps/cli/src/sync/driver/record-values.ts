import type { JsonObject, JsonValue, RecordState } from "@trajectonomics/sync-core"

/** A field's value, or undefined when the record or the field is absent. A leaf module: the driver's other modules import it. */
export function fieldOf(record: RecordState | undefined, name: string): JsonValue | undefined {
	return record?.fields[name]?.[0]
}

/** Whether a record is a tombstone: its `deleted` field is true, which is how the engine deletes a record (ADR 0002). */
export function isGone(record: RecordState): boolean {
	return fieldOf(record, "deleted") === true
}

/**
 * A record's plain values, without their clocks and without its `deleted` field (Q4): `validateShareRecord` lists
 * `deleted` as an unknown key, and a revived record holds `deleted: false` beside its values, so no reader of a
 * sharing record's fields may see it. Undefined when the record is absent.
 */
export function shareValues(record: RecordState | undefined): JsonObject | undefined {
	if (record === undefined) return undefined
	const values: JsonObject = {}
	for (const [name, field] of Object.entries(record.fields)) {
		if (name !== "deleted") values[name] = field[0]
	}
	return values
}

/** A text field's value, or null when the record or the field is absent or holds no text. */
export function textField(record: RecordState | undefined, name: string): string | null {
	const value = fieldOf(record, name)
	return typeof value === "string" ? value : null
}
