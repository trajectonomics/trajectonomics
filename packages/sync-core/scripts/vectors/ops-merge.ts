import { isWellFormed } from "../../src/bytes"
import type { JsonObject, JsonValue } from "../../src/index"
import {
	mergeRecords,
	parseClock,
	type RecordState,
	receive,
	SyncError,
	setField,
	stateHash,
	tick,
	toHex,
} from "../../src/index"
import { type Handler, num, stateOf, str, text } from "./helpers"

/** The hybrid logical clock and the field merge (ADR 0006, decision 5). */
export const MERGE_OPS: Record<string, Handler> = {
	"clock-parse": (inputs) => {
		const parts = parseClock(inputs["clock"] as string)
		return { ms: parts.ms, counter: parts.counter, device: parts.device }
	},
	"clock-tick": (inputs) => ({ clock: tick(str(inputs, "local"), num(inputs, "nowMs")) }),
	"clock-receive": (inputs) => {
		const result = receive(str(inputs, "local"), str(inputs, "remote"), num(inputs, "nowMs"))
		return result.accepted
			? { accepted: true, local: result.local }
			: { accepted: false, reason: result.reason }
	},
	"merge-records": (inputs) => {
		const result = mergeRecords(stateOf(inputs, "a"), stateOf(inputs, "b"))
		return result as unknown as JsonObject
	},
	"state-hash": (inputs) => ({
		hashHex: toHex(stateHash(inputs["records"] as RecordState[])),
	}),
	"set-field": (inputs) => {
		// Rust `set_field_op`'s order: the state, then the clock's text, then the name and the value.
		const state = stateOf(inputs, "state")
		const clock = inputs["clock"]
		if (clock === undefined) throw new SyncError("invalid-input", 'input "clock" must be present')
		if (typeof clock !== "string" || !isWellFormed(clock))
			throw new SyncError("invalid-clock", "a clock is text")
		const name = text(inputs, "name")
		if (inputs["value"] === undefined)
			throw new SyncError("invalid-input", 'input "value" must be present')
		return {
			state: setField(state, name, inputs["value"] as JsonValue, clock) as unknown as JsonObject,
		}
	},
}
