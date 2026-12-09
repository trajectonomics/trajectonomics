import type { JsonObject, JsonValue } from "../../src/index"
import type { Inputs, VectorCase, VectorFile } from "./helpers"
import { casesOf, runCase } from "./ops"
import { EMERGENCY_ROWS } from "./share-emergency"
import type { Expected, Row } from "./share-fixtures"
import { INVITE_ROWS } from "./share-invite"
import { JOINED_ROWS } from "./share-joined"
import { KIT_ROWS } from "./share-kit"
import { MONTH_ROWS_A } from "./share-month-a"
import { MONTH_ROWS_B } from "./share-month-b"
import { NAME_ROWS } from "./share-names"
import { PLAN_ROWS } from "./share-plan"
import { SPACE_ROWS } from "./share-space"

/** Every sharing record case, in the order the file lists them. */
const ROWS: readonly Row[] = [
	...SPACE_ROWS,
	...NAME_ROWS,
	...INVITE_ROWS,
	...JOINED_ROWS,
	...EMERGENCY_ROWS,
	...KIT_ROWS,
	...MONTH_ROWS_A,
	...MONTH_ROWS_B,
	...PLAN_ROWS,
]

/** A problem's code and field, which an expectation lists as a pair. */
function pairOf(problem: JsonValue): readonly [JsonValue | undefined, JsonValue | undefined] {
	if (typeof problem !== "object" || problem === null || Array.isArray(problem)) {
		return [undefined, undefined]
	}
	return [problem["code"], problem["field"]]
}

async function shareCases(): Promise<VectorCase[]> {
	const out: VectorCase[] = []
	for (const [name, type, id, values, expected, note] of ROWS) {
		const inputs: Inputs = { type, id, values: stripUndefined(values) }
		const outputs = await runCase("share-record", inputs)
		if (!matches(outputs, expected)) {
			throw new Error(
				`${name}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(outputs)}`,
			)
		}
		out.push({ name, op: "share-record", inputs: inputs as JsonObject, outputs, note })
	}
	return out
}

function matches(outputs: JsonObject, expected: Expected): boolean {
	if (expected.ok) return outputs["ok"] === true
	const problems = outputs["problems"]
	if (!Array.isArray(problems)) return false
	const got = problems.map(pairOf)
	return JSON.stringify(got) === JSON.stringify(expected.problems)
}

/** Drops keys set to `undefined`, which JSON cannot hold, so a case says "missing" by leaving the key out. */
function stripUndefined(values: Record<string, unknown>): JsonObject {
	return Object.fromEntries(
		Object.entries(values).filter(([, value]) => value !== undefined),
	) as JsonObject
}

/** The share records file: each sharing record type's valid cases and the refusals of each field (ADR 0010, decision 6). */
export async function shareFile(): Promise<VectorFile> {
	return {
		note: "Sharing records (ADR 0010, decision 6). A record's values have exactly the fields its type names, each of its type, and the rules that tie a field to its id or to another field: dates are real calendar dates, amounts parse in their currency's minor units, and a category list is at most 50 largest-first pairs with names once each. A valid record gives ok; a refused one gives each problem, in the order the checks run.",
		cases: [
			...(await shareCases()),
			...(await casesOf([
				[
					"a type with a lone surrogate is refused, not a problem list",
					"share-record",
					{ type: "sync.\ud800", id: "space", values: {} },
					"The type decodes as text before the check runs: a lone surrogate is invalid-input, so there is no problem list.",
				],
			])),
		],
	}
}
