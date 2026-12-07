import type { Inputs } from "./helpers"

/** One cause case: the claim, against a named log. `previousHeadN` is the head the record's previous change was signed at, and `newHeadN` the head the pushed change is signed at. */
export function causeCase(
	name: string,
	log: string,
	cause: unknown,
	pusher: string,
	previous: string,
	previousHeadN: number,
	newHeadN: number,
	note: string,
): [string, string, Inputs, string] {
	return [
		name,
		"cause-check",
		{ entries: { log }, cause, pusher, previousAuthor: previous, previousHeadN, newHeadN },
		note,
	]
}
