import type { LogEntry } from "../../src/index"
import type { VectorCase } from "./helpers"
import { add, buildLog, genesis } from "./log-builder"
import { casesOf } from "./ops"

/** The mutations that need the entry's JSON edited after signing, so the shape check is the one that fails. */
function edited(entries: LogEntry[], index: number, patch: Record<string, unknown>): LogEntry[] {
	const out = [...entries]
	out[index] = { ...out[index], ...patch } as unknown as LogEntry
	return out
}

/** Entries whose JSON is malformed: each is refused as bad-shape before any rule is read. */
export async function invalidShapeCases(): Promise<VectorCase[]> {
	const genAna = genesis("ana")
	const bo = add("ana", "bo", "writer", "all", 1)
	const base = (steps: Parameters<typeof buildLog>[0]): LogEntry[] => buildLog(steps)
	return casesOf([
		[
			"invalid: a field of the wrong type",
			"log-replay",
			{ entries: edited(base([genAna, bo]), 1, { n: "1" }) },
			"n is a string here, not a non-negative safe integer. The shape check fails before any other check runs, bad-shape at its position 1.",
		],
		[
			"invalid: a fraction in a body",
			"log-replay",
			{
				entries: edited(base([genAna, bo]), 1, {
					body: { ...(bo.body as object), ratio: 1.5 },
				}),
			},
			"A fraction has no JCS form (ADR 0003 decision 4), so the signed bytes cannot be built: bad-shape at 1.",
		],
		[
			"invalid: an extra field",
			"log-replay",
			{ entries: edited(base([genAna, bo]), 1, { note: "extra" }) },
			"An entry carries exactly the fields of ADR 0004 decision 2. An extra field is refused before the signature is read: bad-shape at 1.",
		],
		[
			"invalid: an entry that is not an object",
			"log-replay",
			{ entries: [...base([genAna]), null] },
			"A relay sent null where an entry belongs. It is refused as bad-shape at its position 1, without a throw.",
		],
	])
}
