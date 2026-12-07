import { type Clock, isClock } from "../../src/clock"
import type { JsonObject, JsonValue } from "../../src/index"
import type { Fields } from "./scenario-state"

/** Every field must be a `[value, clock]` pair with a clock in the clock format. */
export function fieldsOf(fields: JsonObject): Fields | undefined {
	const entries: [string, readonly [JsonValue, Clock]][] = []
	for (const [name, value] of Object.entries(fields)) {
		if (!Array.isArray(value) || value.length !== 2) return undefined
		const [item, clock] = value
		if (item === undefined || !isClock(clock)) return undefined
		entries.push([name, [item, clock]])
	}
	return Object.fromEntries(entries)
}
