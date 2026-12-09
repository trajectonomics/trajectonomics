import { canon } from "./canon"
import type { Reply } from "./differential-oracle"
import { describeThrown, type Run } from "./run"
import type { Answer } from "./target"

/** The TypeScript answer of a mutant: the target's own, or `{thrown}` for a throw that is not a `SyncError`. */
export function tsAnswerOf(run: Run): Answer {
	if (run.thrown !== undefined) return { thrown: describeThrown(run.thrown) }
	return run.answer ?? {}
}

/**
 * Whether a mutant is a JSON value: it has no non-finite number and no `undefined` element of an array. Such a
 * mutant cannot reach the oracle as the TypeScript fuzz sees it (JSON writes a non-finite number as `null`, and
 * an array's `undefined` as `null`), so it is skipped and counted, not compared. An `undefined` member of an
 * object is dropped by JSON, as the differential means it to be.
 */
export function isJsonValue(value: unknown): boolean {
	if (typeof value === "number") return Number.isFinite(value)
	if (Array.isArray(value)) return value.every((item) => item !== undefined && isJsonValue(item))
	if (typeof value === "object" && value !== null) return Object.values(value).every(isJsonValue)
	return true
}

/** The op a reply says the oracle does not mirror, or `undefined` for an answer. */
export function unmirroredOf(reply: Reply): string | undefined {
	if (reply.kind !== "line") return undefined
	try {
		const value = JSON.parse(reply.text) as { unmirrored?: unknown }
		return typeof value.unmirrored === "string" ? value.unmirrored : undefined
	} catch {
		return undefined
	}
}

/** The Rust reply in the form the comparison uses: `canon` of the reply, or `timeout` or `exited`. */
export function rustAnswerOf(reply: Reply): string {
	if (reply.kind === "timeout") return "timeout"
	if (reply.kind === "exited") return "exited"
	try {
		return canon(JSON.parse(reply.text))
	} catch {
		return reply.text
	}
}
