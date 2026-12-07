import { type Clock, parseClock } from "../../src/clock"
import type { JsonObject, JsonValue } from "../../src/index"
import type { Fields } from "./scenario-state"

/** Every field must be a `[value, clock]` pair with a clock in the clock format. */
export function fieldsOf(fields: JsonObject): Fields | undefined {
	const out: Record<string, readonly [JsonValue, Clock]> = {}
	for (const [name, value] of Object.entries(fields)) {
		if (!Array.isArray(value) || value.length !== 2) return undefined
		const [item, clock] = value
		if (item === undefined || !isClock(clock)) return undefined
		out[name] = [item, clock]
	}
	return out
}

function isClock(value: unknown): value is Clock {
	if (typeof value !== "string") return false
	try {
		parseClock(value)
		return true
	} catch {
		return false
	}
}
