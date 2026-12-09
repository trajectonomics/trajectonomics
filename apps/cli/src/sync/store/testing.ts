import type { Database } from "bun:sqlite"
import { formatClock, type JsonObject, type RecordState, setField } from "@trajectonomics/sync-core"
import { keyOf, localValues } from "./mapping"
import type { StoredRecord } from "./tables-records"

/** A device id in sync-core's clock format: 16 lowercase hex characters. */
export const DEVICE = "00000000000000aa"

/** The clock a device writes at `ms`: sync-core's milliseconds, a counter and the device id. */
export function clockAt(ms: number, counter = 0): string {
	return formatClock({ ms, counter, device: DEVICE })
}

/** A record of `type` and `id` whose every field holds its `values`, each stamped with `clock`. */
export function stateOf(type: string, id: string, values: JsonObject, clock: string): RecordState {
	let state: RecordState = { type, id, fields: {} }
	for (const [name, value] of Object.entries(values)) state = setField(state, name, value, clock)
	return state
}

/** Every row of a ledger as the record a device holds for it, stamped with the row's update time. */
export function statesOf(db: Database): RecordState[] {
	return localValues(db).map((row) =>
		stateOf(row.type, row.id, row.values, clockAt(row.updatedAtMs)),
	)
}

/** The stored records a device holds once `applied` is what each record last agreed with. */
export function storedOf(
	records: readonly RecordState[],
	applied: ReadonlyMap<string, JsonObject>,
): StoredRecord[] {
	return records.map((record) => ({
		...record,
		applied: applied.get(keyOf(record.type, record.id)) ?? null,
		dirty: false,
		review: null,
	}))
}

/** The record of one id in a list of records; a missing record fails the test. */
export function recordOf(records: readonly RecordState[], type: string, id: string): RecordState {
	const found = records.find((record) => record.type === type && record.id === id)
	if (found === undefined) throw new Error(`no record ${type} ${id}`)
	return found
}
