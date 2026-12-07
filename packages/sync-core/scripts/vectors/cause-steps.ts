import type { Inputs } from "./helpers"
import { add, buildLog, genesis, keyChange, leave, remove, rotate, setRole } from "./log-builder"

const STEPS = [
	genesis("ana"),
	add("ana", "al", "admin", "all", 1),
	add("ana", "bo", "writer", "all", 1),
	add("ana", "cam", "reader", "all", 1),
	add("ana", "dee", "reader", "all", 1),
	setRole("ana", "dee", "writer", 1),
	setRole("al", "bo", "reader", 2),
	remove("ana", "cam", 3),
	add("al", "zed", "writer", "all", 3),
	leave("zed", 3),
	rotate("al", 4),
	keyChange("al", "bo", "bo2", 4),
	rotate("ana", 5),
]

/** The log the cause vectors replay. */
export const CAUSE_ENTRIES = buildLog(STEPS)

/** One cause case: the claim, against the cause log. */
export function causeCase(
	name: string,
	cause: unknown,
	pusher: string,
	previous: string,
	note: string,
): [string, string, Inputs, string] {
	return [
		name,
		"cause-check",
		{ entries: CAUSE_ENTRIES, cause, pusher, previousAuthor: previous },
		note,
	]
}
