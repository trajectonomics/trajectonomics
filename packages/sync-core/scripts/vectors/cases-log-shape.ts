import type { VectorCase } from "./helpers"
import { replayCase } from "./log-case"
import { casesOf } from "./ops"

/** Entries whose JSON is malformed: each is refused as bad-shape before any rule is read. */
export async function invalidShapeCases(): Promise<VectorCase[]> {
	return casesOf([
		replayCase(
			"invalid: a field of the wrong type",
			"field-of-wrong-type",
			"n is a string: bad-shape at 1.",
		),
		replayCase(
			"invalid: a fraction in a body",
			"fraction-in-body",
			"A fraction has no JCS form (ADR 0003 decision 4): bad-shape at 1.",
		),
		replayCase(
			"invalid: an extra field",
			"extra-field",
			"A field outside ADR 0004 decision 2: bad-shape at 1.",
		),
		replayCase(
			"invalid: an entry that is not an object",
			"entry-not-object",
			"null where an entry belongs: bad-shape at 1.",
		),
	])
}
