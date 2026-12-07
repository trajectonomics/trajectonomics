import { type Clock, compareClocks, isClock, parseClock } from "./clock"
import { SyncError } from "./errors"
import { canonicalize, type JsonObject, type JsonValue } from "./jcs"
import { compareUtf8 } from "./order"

/** One field's value and the clock of the edit that wrote it. */
export type FieldValue = readonly [JsonValue, Clock]

/** A record as the merge sees it: its identity and every field with its clock (ADR 0006, decision 5). */
export type RecordState = {
	readonly type: string
	readonly id: string
	readonly fields: Readonly<Record<string, FieldValue>>
}

/**
 * The merged record, and the names of the fields whose two values carried one clock and differed
 * (sorted). A caller flags such a record under "Needs review" (ADR 0006, decision 5).
 */
export type MergeResult = { readonly state: RecordState; readonly conflicts: readonly string[] }

/**
 * Merges two versions of one record field by field. A field keeps the value with the greater clock,
 * and a field only one side has is kept, so unknown and app fields survive. Equal clocks with
 * different values keep the value whose canonical JSON is greater, and name the field in
 * `conflicts`. Every field of both sides is checked first: a field that is not a `[value, clock]`
 * pair with a valid clock throws `invalid-input`. The result is frozen.
 */
export function mergeRecords(a: RecordState, b: RecordState): MergeResult {
	if (a.type !== b.type || a.id !== b.id) {
		throw new SyncError("invalid-input", "only versions of the same record can merge")
	}
	const left = checkedFields(a)
	const right = checkedFields(b)
	const names = [...new Set([...Object.keys(left), ...Object.keys(right)])].sort(compareUtf8)
	const merged: Array<[string, FieldValue]> = []
	const conflicts: string[] = []
	for (const name of names) {
		const won = winner(own(left, name), own(right, name))
		merged.push([name, won.field])
		if (won.clash) conflicts.push(name)
	}
	return {
		state: freezeState(a.type, a.id, Object.fromEntries(merged)),
		conflicts: Object.freeze(conflicts),
	}
}

/**
 * A new record state with one field set to `value` at `clock`. The input is not changed. The clock
 * must be in the clock format and must beat the field's current clock: a local edit always ticks
 * first, so a clock that doesn't beat it is a bug and throws `invalid-input`.
 */
export function setField(
	state: RecordState,
	name: string,
	value: JsonValue,
	clock: Clock,
): RecordState {
	const current = checkedFields(state)
	parseClock(clock)
	const existing = own(current, name)
	if (existing !== undefined && compareClocks(clock, existing[1]) <= 0) {
		throw new SyncError("invalid-input", `field ${name} needs a clock that beats its current one`)
	}
	const field: FieldValue = [value, clock]
	return freezeState(state.type, state.id, { ...current, [name]: field })
}

/**
 * The plain values of a record, without their clocks, for validation. A field named `__proto__` is
 * kept as an ordinary key.
 */
export function valuesOf(state: RecordState): JsonObject {
	return Object.fromEntries(
		Object.entries(checkedFields(state)).map(([name, [value]]) => [name, value]),
	)
}

/** The record's fields after the check every merge runs: each a `[value, clock]` pair with a valid clock. */
export function checkedFields(state: RecordState): Readonly<Record<string, FieldValue>> {
	const fields: unknown = state.fields
	if (typeof fields !== "object" || fields === null || Array.isArray(fields)) {
		throw new SyncError("invalid-input", "a record's fields are an object")
	}
	for (const [name, field] of Object.entries(fields)) {
		if (!isFieldValue(field)) {
			throw new SyncError("invalid-input", `field ${name} is not a [value, clock] pair`)
		}
	}
	return state.fields
}

function isFieldValue(field: unknown): field is FieldValue {
	return Array.isArray(field) && field.length === 2 && isClock(field[1])
}

function own(fields: Readonly<Record<string, FieldValue>>, name: string): FieldValue | undefined {
	return Object.hasOwn(fields, name) ? fields[name] : undefined
}

function winner(
	x: FieldValue | undefined,
	y: FieldValue | undefined,
): { readonly field: FieldValue; readonly clash: boolean } {
	if (x === undefined || y === undefined) return { field: x ?? (y as FieldValue), clash: false }
	const order = compareClocks(x[1], y[1])
	if (order !== 0) return { field: order > 0 ? x : y, clash: false }
	const [left, right] = [canonicalize(x[0]), canonicalize(y[0])]
	if (left === right) return { field: x, clash: false }
	return { field: compareUtf8(left, right) > 0 ? x : y, clash: true }
}

function freezeState(
	type: string,
	id: string,
	fields: Readonly<Record<string, FieldValue>>,
): RecordState {
	const frozen = Object.fromEntries(
		Object.entries(fields).map(([name, [value, clock]]) => [
			name,
			Object.freeze([value, clock] as FieldValue),
		]),
	)
	return Object.freeze({ type, id, fields: Object.freeze(frozen) })
}
