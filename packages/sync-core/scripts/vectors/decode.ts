import { isWellFormed } from "../../src/bytes"
import { type RecordState, SyncError } from "../../src/index"
import type { Inputs } from "./helpers"
import { str } from "./helpers"

/** `str`, with a lone surrogate refused as `invalid-input`, as the Rust dispatcher's `text` does. */
export function text(inputs: Inputs, name: string): string {
	const value = str(inputs, name)
	if (!isWellFormed(value)) throw new SyncError("invalid-input", `input "${name}" is ill-formed`)
	return value
}

/**
 * A record state as Rust `record_of` decodes it, in its order: an object, well-formed text `type` and `id`,
 * object `fields` of `[value, clock]` pairs whose clock is well-formed text. A clock's format is still the
 * core's check, after the decode, as it is in Rust.
 */
export function stateOf(inputs: Inputs, name: string): RecordState {
	const refuse = (): never => {
		throw new SyncError("invalid-input", "a record is a text type, id and fields")
	}
	const state = inputs[name]
	if (typeof state !== "object" || state === null || Array.isArray(state)) refuse()
	const record = state as Record<string, unknown>
	for (const key of ["type", "id"]) {
		const value = record[key]
		if (typeof value !== "string" || !isWellFormed(value)) refuse()
	}
	const fields = record["fields"]
	if (typeof fields !== "object" || fields === null || Array.isArray(fields)) refuse()
	if (!Object.values(fields as Record<string, unknown>).every(isFieldPair)) refuse()
	return state as RecordState
}

/** Whether a field is a `[value, clock]` pair whose clock is well-formed text, as `record_of` reads it. */
function isFieldPair(pair: unknown): boolean {
	if (!Array.isArray(pair) || pair.length !== 2) return false
	const clock: unknown = pair[1]
	return typeof clock === "string" && isWellFormed(clock)
}
