import { aggregateSamples } from "../aggregate"
import type { CollectorContext, UsageRow, UsageSample } from "../types"
import { asNumber, asObject, asString, type JsonObject } from "./parse"

/**
 * The model a turn carries when it names none: Grok Build's own fallback for a turn recorded
 * without a primary model.
 */
const UNKNOWN_MODEL = "unknown-grok"

/** Parses one session's `usage.json`, or null when the file is not a JSON object. */
function parseUsageFile(text: string): JsonObject | null {
	try {
		return asObject(JSON.parse(text))
	} catch {
		return null
	}
}

/**
 * The key a turn is counted under. A forked session copies its turns, so `turnId` dedupes them
 * across files. Without one, the session, turn number and end are the best identity: a subagent's
 * turn carries its own turn number in the parent's file.
 */
function turnKey(turn: JsonObject, sessionId: string): string {
	const id = asString(turn["turnId"])
	if (id !== null && id.length > 0) return `id:${id}`
	const number = asNumber(turn["turnNumber"])
	const endedAt = asString(turn["endedAt"]) ?? ""
	return `session:${sessionId}:${number ?? ""}:${endedAt}`
}

/** A turn's model calls, or one request when the source states none or states zero. */
function requestsOf(value: unknown): number {
	const calls = asNumber(value)
	return calls !== null && calls >= 1 ? calls : 1
}

/**
 * One sample from a set of token counts, or null when every count is absent or zero. `inputTokens`
 * includes the cached prompt, so the cache parts come out of it; reasoning is already inside
 * `outputTokens` and is never added.
 */
function sampleFromCounts(
	counts: JsonObject,
	model: string,
	timestamp: string,
): UsageSample | null {
	const input = asNumber(counts["inputTokens"])
	const cacheRead = asNumber(counts["cachedReadTokens"])
	const cacheWrite = asNumber(counts["cacheCreationTokens"])
	const output = asNumber(counts["outputTokens"])
	const counted = [input, cacheRead, cacheWrite, output].some(
		(value) => value !== null && value !== 0,
	)
	if (!counted) return null
	return {
		plan: "cursor",
		model: model.length > 0 ? model : UNKNOWN_MODEL,
		timestamp,
		tokensIn: input === null ? null : Math.max(input - (cacheRead ?? 0) - (cacheWrite ?? 0), 0),
		tokensOut: output,
		cacheRead,
		cacheWrite,
		requests: requestsOf(counts["modelCalls"]),
		source: "grok-build",
	}
}

/** One sample per model the turn used, or one from the turn's own counts when it names none. */
function samplesFromTurn(turn: JsonObject): UsageSample[] {
	const timestamp = asString(turn["endedAt"])
	if (timestamp === null || Number.isNaN(Date.parse(timestamp))) return []
	const entries = Object.entries(asObject(turn["modelUsage"]) ?? {})
	if (entries.length === 0) {
		const primary = asString(turn["primaryModelId"]) ?? UNKNOWN_MODEL
		const sample = sampleFromCounts(turn, primary, timestamp)
		return sample === null ? [] : [sample]
	}
	return entries.flatMap(([model, raw]) => {
		const counts = asObject(raw)
		if (counts === null) return []
		const sample = sampleFromCounts(counts, model, timestamp)
		return sample === null ? [] : [sample]
	})
}

/** One turn's samples and the key it is deduped under, read from one usage.json. */
type TurnSamples = { key: string; samples: UsageSample[] }

/** Every counted turn in one file; a malformed file or turn drops only itself. */
function turnsOfFile(text: string): TurnSamples[] {
	const file = parseUsageFile(text)
	if (file === null) return []
	const sessionId = asString(file["sessionId"]) ?? ""
	const turns = file["turns"]
	if (!Array.isArray(turns)) return []
	const found: TurnSamples[] = []
	for (const raw of turns) {
		const turn = asObject(raw)
		if (turn === null) continue
		const samples = samplesFromTurn(turn)
		if (samples.length === 0) continue
		found.push({ key: turnKey(turn, sessionId), samples })
	}
	return found
}

/**
 * Extracts Grok Build usage from per-session `usage.json` files. Only `turns` is read, never the
 * file's `session` totals, and a turn is counted once across every file. A malformed file or turn
 * drops only itself.
 */
export function extractGrok(files: Iterable<string>, context: CollectorContext): UsageRow[] {
	const samples: UsageSample[] = []
	const seen = new Set<string>()
	for (const text of files) {
		for (const turn of turnsOfFile(text)) {
			if (seen.has(turn.key)) continue
			seen.add(turn.key)
			samples.push(...turn.samples)
		}
	}
	return aggregateSamples(samples, context)
}
