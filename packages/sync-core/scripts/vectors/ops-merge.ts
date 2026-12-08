import type { JsonObject, JsonValue } from "../../src/index"
import {
	mergeRecords,
	parseClock,
	type RecordState,
	receive,
	setField,
	stateHash,
	tick,
	toHex,
} from "../../src/index"
import { type Handler, num, str } from "./helpers"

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
		const result = mergeRecords(inputs["a"] as RecordState, inputs["b"] as RecordState)
		return result as unknown as JsonObject
	},
	"state-hash": (inputs) => ({
		hashHex: toHex(stateHash(inputs["records"] as RecordState[])),
	}),
	"set-field": (inputs) => ({
		state: setField(
			inputs["state"] as RecordState,
			inputs["name"] as string,
			inputs["value"] as JsonValue,
			inputs["clock"] as string,
		) as unknown as JsonObject,
	}),
}
