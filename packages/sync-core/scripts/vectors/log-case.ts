import type { Inputs } from "./helpers"

/** A `log-replay` case: a named log, replayed for the space its genesis names unless `extra` gives one. */
export const replayCase = (
	name: string,
	log: string,
	note: string,
	extra: Inputs = {},
): [string, string, Inputs, string] => [name, "log-replay", { entries: { log }, ...extra }, note]
