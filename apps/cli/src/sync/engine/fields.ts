import {
	type FieldValue,
	isClock,
	type JsonObject,
	type RecordState,
} from "@trajectonomics/sync-core"
import type { Kind } from "./types"

export type Fields = Readonly<Record<string, FieldValue>>

/** Every field must be a `[value, clock]` pair with a clock in the clock format. Anything else is undefined. */
export function fieldsOf(fields: JsonObject): Fields | undefined {
	const entries: [string, FieldValue][] = []
	for (const [name, value] of Object.entries(fields)) {
		if (!Array.isArray(value) || value.length !== 2) return undefined
		const [item, clock] = value
		if (item === undefined || !isClock(clock)) return undefined
		const field: FieldValue = [item, clock]
		entries.push([name, field])
	}
	return Object.fromEntries(entries)
}

/** A create when the device holds no such record, a delete when it sets `deleted` and the record did not, else a change. */
export function kindOf(local: RecordState | undefined, fields: Fields): Kind {
	if (local === undefined) return "create"
	return deletes(fields) && !deletes(local.fields) ? "delete" : "change"
}

const deletes = (fields: Fields): boolean => fields["deleted"]?.[0] === true
