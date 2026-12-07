import { type Clock, compareClocks, parseClock } from "./clock"
import { SyncError } from "./errors"
import { canonicalize, type JsonObject, type JsonValue } from "./jcs"

/** One field's value and the clock of the edit that wrote it. */
export type FieldValue = [JsonValue, Clock]

/** A record as the merge sees it: its identity and every field with its clock (ADR 0006, decision 5). */
export type RecordState = {
	readonly type: string
	readonly id: string
	readonly fields: Readonly<Record<string, FieldValue>>
}

/**
 * Merges two versions of one record field by field. A field keeps the value with the greater clock,
 * and a field only one side has is kept, so unknown and app fields survive. Equal clocks must carry
 * equal values: otherwise the merge throws `clock-conflict`. The result is frozen.
 */
export function mergeRecords(a: RecordState, b: RecordState): RecordState {
	if (a.type !== b.type || a.id !== b.id) {
		throw new SyncError("invalid-input", "only versions of the same record can merge")
	}
	const names = new Set([...Object.keys(a.fields), ...Object.keys(b.fields)])
	const fields: Record<string, FieldValue> = {}
	for (const name of names) {
		fields[name] = winner(own(a.fields, name), own(b.fields, name), name)
	}
	return freezeState({ type: a.type, id: a.id, fields })
}

/** A new record state with one field set to `value` at `clock`. The input is not changed. */
export function setField(
	state: RecordState,
	name: string,
	value: JsonValue,
	clock: Clock,
): RecordState {
	parseClock(clock)
	const field: FieldValue = [value, clock]
	return freezeState({ ...state, fields: { ...state.fields, [name]: field } })
}

/** The plain values of a record, without their clocks, for validation. */
export function valuesOf(state: RecordState): JsonObject {
	const values: JsonObject = {}
	for (const [name, [value]] of Object.entries(state.fields)) values[name] = value
	return values
}

function own(fields: Readonly<Record<string, FieldValue>>, name: string): FieldValue | undefined {
	return Object.hasOwn(fields, name) ? fields[name] : undefined
}

function winner(x: FieldValue | undefined, y: FieldValue | undefined, name: string): FieldValue {
	if (x === undefined || y === undefined) return (x ?? y) as FieldValue
	const order = compareClocks(x[1], y[1])
	if (order > 0) return x
	if (order < 0) return y
	if (canonicalize(x[0]) !== canonicalize(y[0])) {
		throw new SyncError("clock-conflict", `field ${name} has two values at one clock`)
	}
	return x
}

function freezeState(state: RecordState): RecordState {
	const fields: Record<string, FieldValue> = {}
	for (const [name, [value, clock]] of Object.entries(state.fields)) {
		fields[name] = Object.freeze([value, clock]) as FieldValue
	}
	return Object.freeze({ type: state.type, id: state.id, fields: Object.freeze(fields) })
}
