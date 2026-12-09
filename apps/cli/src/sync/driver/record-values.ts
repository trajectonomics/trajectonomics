import type { JsonValue, RecordState } from "@trajectonomics/sync-core"

/** A field's value, or undefined when the record or the field is absent. A leaf module: the driver's other modules import it. */
export function fieldOf(record: RecordState | undefined, name: string): JsonValue | undefined {
	return record?.fields[name]?.[0]
}

/** Whether a record is a tombstone: its `deleted` field is true, which is how the engine deletes a record (ADR 0002). */
export function isGone(record: RecordState): boolean {
	return fieldOf(record, "deleted") === true
}

/** A text field's value, or null when the record or the field is absent or holds no text. */
export function textField(record: RecordState | undefined, name: string): string | null {
	const value = fieldOf(record, name)
	return typeof value === "string" ? value : null
}
