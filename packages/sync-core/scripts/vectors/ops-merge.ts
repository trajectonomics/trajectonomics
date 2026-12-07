import type { JsonObject } from "../../src/index"
import { mergeRecords, parseClock, type RecordState, receive, tick } from "../../src/index"
import { type Handler, num, str } from "./helpers"

/** The hybrid logical clock and the field merge (ADR 0006, decision 5). */
export const MERGE_OPS: Record<string, Handler> = {
	"clock-parse": (inputs) => {
		const parts = parseClock(str(inputs, "clock"))
		return { ms: parts.ms, counter: parts.counter, device: parts.device }
	},
	"clock-tick": (inputs) => ({ clock: tick(str(inputs, "local"), num(inputs, "nowMs")) }),
	"clock-receive": (inputs) => {
		const result = receive(str(inputs, "local"), str(inputs, "remote"), num(inputs, "nowMs"))
		return result.accepted
			? { accepted: true, local: result.local }
			: { accepted: false, reason: result.reason }
	},
	"merge-records": (inputs) => ({
		state: mergeRecords(
			inputs["a"] as RecordState,
			inputs["b"] as RecordState,
		) as unknown as JsonObject,
	}),
}
