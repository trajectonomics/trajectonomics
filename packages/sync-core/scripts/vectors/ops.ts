import type { JsonObject } from "../../src/index"
import { SyncError } from "../../src/index"
import type { Handler, Inputs, VectorCase } from "./helpers"
import { BUNDLE_OPS } from "./ops-bundle"
import { ENVELOPE_OPS } from "./ops-envelope"
import { KEY_OPS } from "./ops-keys"
import { LEDGER_OPS } from "./ops-ledger"
import { MERGE_OPS } from "./ops-merge"
import { RECORD_OPS } from "./ops-records"
import { WRAP_OPS } from "./ops-wraps"

const OPS: Record<string, Handler> = {
	...KEY_OPS,
	...WRAP_OPS,
	...BUNDLE_OPS,
	...RECORD_OPS,
	...ENVELOPE_OPS,
	...MERGE_OPS,
	...LEDGER_OPS,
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

/** Runs each named entry and returns it as a committed case with its derived outputs. */
export async function casesOf(entries: Array<[string, string, Inputs]>): Promise<VectorCase[]> {
	const out: VectorCase[] = []
	for (const [name, op, inputs] of entries) {
		out.push({ name, op, inputs: inputs as JsonObject, outputs: await runCase(op, inputs) })
	}
	return out
}
