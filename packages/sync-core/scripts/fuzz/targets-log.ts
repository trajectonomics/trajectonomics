import { errorOr, refusedWhen, type Target } from "./target"
import { entryBound, entryLeaves } from "./targets-shared"

const ENTRIES = "entries[*]"

/** The membership-log shape shared by the replay and the two checks built on it (ADR 0002, ADR 0004). */
const logSpec = {
	json: ["entries"],
	leaves: entryLeaves(ENTRIES),
	bound: entryBound(ENTRIES),
}

const replay: Target = {
	name: "log-replay",
	op: "log-replay",
	spec: { ...logSpec, free: ["entries"] },
	candidates: (v) =>
		v.cases("log.json", "log-replay").map((c) => ({ name: c.name, input: c.inputs })),
	refused: refusedWhen("ok", false),
	neverThrows: true,
	costly: true,
}

const cause: Target = {
	name: "cause-check",
	op: "cause-check",
	spec: {
		...logSpec,
		leaves: {
			...logSpec.leaves,
			pusher: "text",
			previousAuthor: "text",
			previousHeadN: "int",
			newHeadN: "int",
			cause: "cause",
		},
		params: ["pusher", "previousAuthor", "previousHeadN", "newHeadN", "cause"],
		free: [""],
	},
	candidates: (v) =>
		v.cases("cause.json", "cause-check").map((c) => ({ name: c.name, input: c.inputs })),
	refused: refusedWhen("valid", false),
	costly: true,
}

const validity: Target = {
	name: "validity-check",
	op: "validity-check",
	spec: {
		...logSpec,
		leaves: {
			...logSpec.leaves,
			author: "text",
			logHead: "hex32",
			verified: "bool",
		},
		params: ["author", "logHead", "verified"],
		free: [""],
	},
	candidates: (v) =>
		v.cases("validity.json", "validity-check").map((c) => ({ name: c.name, input: c.inputs })),
	refused: errorOr("valid", false),
	costly: true,
}

export const LOG_TARGETS: Target[] = [replay, cause, validity]
