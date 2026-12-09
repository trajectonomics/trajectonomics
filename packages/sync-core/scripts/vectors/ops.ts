import type { JsonObject } from "../../src/index"
import { SyncError } from "../../src/index"
import { expandInputs } from "../../src/vector-inputs"
import type { Handler, Inputs, VectorCase } from "./helpers"
import { LOG_DEFS } from "./log-defs"
import { AUTHOR_OPS } from "./ops-author"
import { BUNDLE_OPS } from "./ops-bundle"
import { CHANGE_OPS } from "./ops-change"
import { DELETION_OPS } from "./ops-deletion"
import { ENVELOPE_OPS } from "./ops-envelope"
import { HOLD_OPS } from "./ops-hold"
import { INVITE_OPS } from "./ops-invite"
import { JSON_OPS } from "./ops-json"
import { KEY_OPS } from "./ops-keys"
import { KIT_OPS } from "./ops-kit"
import { LEDGER_OPS } from "./ops-ledger"
import { MERGE_OPS } from "./ops-merge"
import { RECORD_OPS } from "./ops-records"
import { ROTATION_OPS } from "./ops-rotation"
import { SHARE_OPS } from "./ops-share"
import { SPACE_OPS } from "./ops-spaces"
import { WRAP_OPS } from "./ops-wraps"

const OPS: Record<string, Handler> = {
	...JSON_OPS,
	...KEY_OPS,
	...KIT_OPS,
	...ROTATION_OPS,
	...WRAP_OPS,
	...BUNDLE_OPS,
	...RECORD_OPS,
	...CHANGE_OPS,
	...ENVELOPE_OPS,
	...MERGE_OPS,
	...HOLD_OPS,
	...LEDGER_OPS,
	...SPACE_OPS,
	...DELETION_OPS,
	...INVITE_OPS,
	...AUTHOR_OPS,
	...SHARE_OPS,
}

/** Runs one operation. A `SyncError` is part of the expected output, so it becomes `{ error }`. */
export async function runCase(op: string, inputs: Inputs): Promise<JsonObject> {
	const handler = OPS[op]
	if (handler === undefined) throw new Error(`unknown operation ${op}`)
	try {
		return await handler(inputs)
	} catch (error) {
		if (error instanceof SyncError) return { error: error.code }
		throw error
	}
}

/**
 * Runs each named entry and returns it as a committed case with its derived outputs. The case keeps
 * its inputs as written, with log and repeat references; the outputs come from the expanded inputs.
 * An entry may carry a `note` that says why its expected output is right.
 */
export async function casesOf(
	entries: Array<[string, string, Inputs, string?]>,
): Promise<VectorCase[]> {
	const out: VectorCase[] = []
	for (const [name, op, inputs, note] of entries) {
		const outputs = await runCase(op, expandInputs(inputs, LOG_DEFS) as Inputs)
		out.push({
			name,
			op,
			inputs: inputs as JsonObject,
			outputs,
			...(note === undefined ? {} : { note }),
		})
	}
	return out
}
