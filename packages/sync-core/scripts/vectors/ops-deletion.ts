import {
	checkDeletionNotice,
	type DeletionCheck,
	deletionMessage,
	type JsonObject,
	type LogEntry,
	type Remembered,
	type ReplayOptions,
	signDeletionNotice,
	toHex,
	validateDeletion,
	type WireResult,
} from "../../src/index"
import type { Handler, Inputs } from "./helpers"
import { bytesOf, str } from "./helpers"

const entriesOf = (inputs: Inputs): LogEntry[] => inputs["entries"] as LogEntry[]

function optionsOf(inputs: Inputs): ReplayOptions {
	const remembered = inputs["remembered"] as Remembered | undefined
	const spaceId = str(inputs, "spaceId")
	return remembered === undefined ? { spaceId } : { spaceId, remembered }
}

function checkOutcome(check: DeletionCheck): JsonObject {
	if (check.ok) return { ok: true }
	return {
		ok: false,
		problem: check.problem,
		...(check.replay === undefined ? {} : { replay: check.replay }),
	}
}

function wireOutcome(result: WireResult<unknown>): JsonObject {
	return result.ok ? { ok: true } : { ok: false, code: result.code, field: result.field }
}

/** The owner's deletion notice (ADR 0004, decision 10): its signed bytes, the notice, and the check against the log. */
export const DELETION_OPS: Record<string, Handler> = {
	"deletion-sign": (inputs) => {
		const change = {
			spaceId: bytesOf(inputs, "spaceId"),
			logHead: bytesOf(inputs, "logHead"),
		}
		return {
			messageHex: toHex(deletionMessage(change)),
			notice: signDeletionNotice({ ...change, ed25519Seed: bytesOf(inputs, "seed") }) as JsonObject,
		}
	},
	"deletion-check": (inputs) =>
		checkOutcome(checkDeletionNotice(inputs["notice"], entriesOf(inputs), optionsOf(inputs))),
	"deletion-wire": (inputs) => wireOutcome(validateDeletion(inputs["body"])),
}
