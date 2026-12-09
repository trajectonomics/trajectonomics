import type { JsonObject } from "../../src/index"
import { expandInputs } from "../../src/vector-inputs"
import type { Inputs, VectorCase } from "./helpers"
import { LOG_DEFS } from "./log-defs"
import { runCase } from "./ops"

/** What a case must answer, written by hand: a success, an answer from a generator, a refusal with its code and field, a problem, or an error. */
export type Expected =
	| { readonly ok: true }
	| { readonly answers: true }
	| { readonly ok: false; readonly code: string; readonly field: string }
	| { readonly ok: false; readonly problem: string }
	| { readonly error: string }

export type Row = readonly [string, string, Inputs, Expected, string]

/** Runs each row and checks its answer against the hand-written expectation, so a changed core fails the generator. */
export async function checkedCases(rows: readonly Row[]): Promise<VectorCase[]> {
	const out: VectorCase[] = []
	for (const [name, op, inputs, expected, note] of rows) {
		const outputs = await runCase(op, expandInputs(inputs, LOG_DEFS) as Inputs)
		if (!matches(outputs, expected)) {
			throw new Error(
				`${name}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(outputs)}`,
			)
		}
		out.push({ name, op, inputs: inputs as JsonObject, outputs, note })
	}
	return out
}

export function matches(outputs: JsonObject, expected: Expected): boolean {
	if ("answers" in expected) return !("error" in outputs)
	if ("error" in expected) return outputs["error"] === expected.error
	if ("problem" in expected)
		return outputs["ok"] === false && outputs["problem"] === expected.problem
	if ("code" in expected) {
		return (
			outputs["ok"] === false &&
			outputs["code"] === expected.code &&
			outputs["field"] === expected.field
		)
	}
	return outputs["ok"] === true
}
