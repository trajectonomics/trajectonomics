import { entryHash, type JsonObject, type LogEntry, toHex } from "../../src/index"
import { resolveLog } from "../../src/vector-inputs"
import { FIX } from "./fixtures"
import { fixedHex, type Inputs } from "./helpers"
import { LOG_DEFS } from "./log-defs"
import { seedOf } from "./log-people"
import { runCase } from "./ops"

/** The hash of entry `index` of a named log: the head the log holds at that point. */
export const headOf = (log: string, index: number): string =>
	toHex(entryHash(resolveLog(LOG_DEFS, log)[index] as LogEntry))

export const OTHER_SPACE: string = fixedHex("another space id", 16)

/** The notice a key names signs over the head of `log` at entry `index`, computed by the sign operation. */
export async function noticeOf(
	keyName: string,
	log: string,
	index: number,
	spaceId: string = FIX.spaceId,
): Promise<JsonObject> {
	const signed = await runCase("deletion-sign", {
		spaceId,
		logHead: headOf(log, index),
		seed: toHex(seedOf(keyName)),
	})
	return signed["notice"] as JsonObject
}

/** The inputs of a `deletion-check` over a named log, with the space checked and an optional remembered head. */
export const checkInputs = (notice: unknown, log: string, extra: Inputs = {}): Inputs => ({
	entries: { log },
	spaceId: FIX.spaceId,
	notice,
	...extra,
})

/** A notice with one field removed. */
export const without = (notice: JsonObject, key: string): JsonObject =>
	Object.fromEntries(Object.entries(notice).filter(([name]) => name !== key))

/** The first `take` entries of a named log as `{log, at}` references, so no new fixture is needed. */
export const prefixOf = (log: string, take: number): Inputs[] =>
	Array.from({ length: take }, (_, at) => ({ log, at }))
