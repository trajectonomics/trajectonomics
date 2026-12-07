import {
	checkCause,
	checkChange,
	type JsonObject,
	type LogEntry,
	replayLog,
	toBase64url,
	validateLogAppend,
	validatePull,
	validatePush,
	type WireResult,
} from "../../src/index"
import { counter } from "../test-support"
import { type Handler, type Inputs, str } from "./helpers"

const entriesOf = (inputs: Inputs): LogEntry[] => inputs["entries"] as LogEntry[]

/** The state after each prefix of the log, or the problem that prefix meets. */
function traceOf(entries: LogEntry[]): JsonObject {
	const states = entries.map((_, index) => {
		const replay = replayLog(entries.slice(0, index + 1))
		return (replay.ok ? replay.state : { problem: replay.problem }) as unknown as JsonObject
	})
	return { states }
}

function validityOf(inputs: Inputs): JsonObject {
	const replay = replayLog(entriesOf(inputs))
	if (!replay.ok) return { error: replay.problem }
	const claim = {
		author: str(inputs, "author"),
		logHead: str(inputs, "logHead"),
		verified: inputs["verified"] === true,
	}
	const knownHeads = inputs["knownHeads"] as string[]
	return checkChange(claim, replay.state, knownHeads) as unknown as JsonObject
}

/** A pushed ciphertext may be written as `{ "fill": n }`: n bytes of the counter pattern (byte i = (7i + 3) mod 256). */
function expandPush(inputs: Inputs): Inputs {
	const list = inputs["changes"]
	if (!Array.isArray(list)) return inputs
	return { ...inputs, changes: list.map(expandChange) }
}

function expandChange(item: unknown): unknown {
	const change = item as Record<string, unknown>
	const ciphertext = change["ciphertext"]
	if (typeof ciphertext !== "object" || ciphertext === null) return item
	const length = (ciphertext as { fill: number }).fill
	return { ...change, ciphertext: toBase64url(counter(length)) }
}

function outcomeOf(result: WireResult<unknown>): JsonObject {
	return result.ok ? { valid: true } : { valid: false, code: result.code, field: result.field }
}

/** The membership log, the change and cause checks, and the wire validators (ADR 0002 and ADR 0004). */
export const SPACE_OPS: Record<string, Handler> = {
	"log-replay": (inputs) => replayLog(entriesOf(inputs)) as unknown as JsonObject,
	"log-trace": (inputs) => traceOf(entriesOf(inputs)),
	"validity-check": (inputs) => validityOf(inputs),
	"cause-check": (inputs) => ({
		valid: checkCause(
			{
				cause: inputs["cause"] as number | "restore",
				pusher: str(inputs, "pusher"),
				previousAuthor: str(inputs, "previousAuthor"),
			},
			entriesOf(inputs),
		),
	}),
	"wire-push": (inputs) => outcomeOf(validatePush(expandPush(inputs))),
	"wire-pull": (inputs) => outcomeOf(validatePull(inputs)),
	"wire-log-append": (inputs) => outcomeOf(validateLogAppend(inputs)),
}
