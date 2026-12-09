import {
	checkCause,
	checkChange,
	entryHash,
	type JsonObject,
	type LogEntry,
	type LogState,
	type Remembered,
	replayLog,
	toHex,
	validateLogAppend,
	validatePull,
	validatePullResponse,
	validatePush,
	type WireResult,
} from "../../src/index"
import type { Handler, Inputs } from "./helpers"
import { text } from "./helpers"

const entriesOf = (inputs: Inputs): LogEntry[] => inputs["entries"] as LogEntry[]

/** A replayed state in a vector: its head, epoch, owner, members as account id to role, and leavers awaiting a rotate. */
function summaryOf(state: LogState): JsonObject {
	const members = Object.fromEntries(
		state.members.map((member) => [member.account_id, member.role]),
	)
	return {
		n: state.n,
		epoch: state.epoch,
		owner: state.owner,
		head: state.head,
		members,
		rotationPending: [...state.rotationPending],
	}
}

/** Replays a log for its space, or gives the problem and where it was found. */
function replayOf(entries: LogEntry[], spaceId: string, remembered?: Remembered): JsonObject {
	const replay = replayLog(
		entries,
		remembered === undefined ? { spaceId } : { spaceId, remembered },
	)
	return replay.ok
		? { ok: true, state: summaryOf(replay.state) }
		: { ok: false, at: replay.at, problem: replay.problem }
}

/** The state after each prefix of the log, or the problem that prefix meets. */
function traceOf(entries: LogEntry[]): JsonObject {
	const spaceId = entries[0]?.space_id ?? ""
	const states = entries.map((_, index) => {
		const replay = replayOf(entries.slice(0, index + 1), spaceId)
		return (replay["state"] ?? { problem: replay["problem"] }) as JsonObject
	})
	return { states }
}

/** The change check: the device has seen every head of its own log, so the known heads are the entries' hashes. */
function validityOf(inputs: Inputs): JsonObject {
	const entries = entriesOf(inputs)
	const replay = replayLog(entries, { spaceId: entries[0]?.space_id ?? "" })
	if (!replay.ok) return { error: replay.problem }
	const claim = {
		author: text(inputs, "author"),
		logHead: text(inputs, "logHead"),
		verified: inputs["verified"] === true,
	}
	const knownHeads = entries.map((entry) => toHex(entryHash(entry)))
	return checkChange(claim, replay.state, knownHeads) as unknown as JsonObject
}

function outcomeOf(result: WireResult<unknown>): JsonObject {
	return result.ok ? { valid: true } : { valid: false, code: result.code, field: result.field }
}

/** The membership log, the change and cause checks, and the wire validators (ADR 0002 and ADR 0004). */
export const SPACE_OPS: Record<string, Handler> = {
	"log-replay": (inputs) =>
		replayOf(
			entriesOf(inputs),
			typeof inputs["spaceId"] === "string"
				? inputs["spaceId"]
				: (entriesOf(inputs)[0]?.space_id ?? ""),
			inputs["remembered"] as Remembered | undefined,
		),
	"log-trace": (inputs) => traceOf(entriesOf(inputs)),
	"validity-check": (inputs) => validityOf(inputs),
	"cause-check": (inputs) => ({
		valid: checkCause(
			{
				cause: inputs["cause"] as number | "restore",
				pusher: text(inputs, "pusher"),
				previousAuthor: text(inputs, "previousAuthor"),
				previousHeadN: inputs["previousHeadN"] as number,
				newHeadN: inputs["newHeadN"] as number,
			},
			entriesOf(inputs),
		),
	}),
	"wire-push": (inputs) => outcomeOf(validatePush(inputs)),
	"wire-pull": (inputs) => outcomeOf(validatePull(inputs)),
	"wire-pull-response": (inputs) => outcomeOf(validatePullResponse(inputs)),
	"wire-log-append": (inputs) => outcomeOf(validateLogAppend(inputs)),
}
