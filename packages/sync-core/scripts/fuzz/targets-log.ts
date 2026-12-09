import { isWellFormed } from "../../src/bytes"
import { type Answer, errorOr, type Inputs, refusedWhen, type Target } from "./target"
import { entryLeaves, entryOptional } from "./targets-shared"

const ENTRIES = "entries[*]"

/**
 * The membership-log shape shared by the replay and the two checks built on it (ADR 0002, ADR 0004).
 * Every change to a signed entry is bound, so an appended, a duplicated or a retyped entry is
 * refused; only dropping the end of the log is free (a shorter log is still a valid log).
 */
const logSpec = {
	json: ["entries"],
	leaves: entryLeaves(ENTRIES),
	bound: ["entries"],
	optional: entryOptional(ENTRIES),
	truncatable: ["entries"],
}

const replay: Target = {
	name: "log-replay",
	op: "log-replay",
	spec: logSpec,
	candidates: (v) =>
		v.cases("log.json", "log-replay").map((c) => ({ name: c.name, input: c.inputs })),
	refused: refusedWhen("ok", false),
	neverThrows: true,
	costly: true,
}

/**
 * The decode rule settled on #1419: cause-check answers invalid-input exactly when its pusher or previous author is
 * not well-formed text, as Rust's decode refuses it. Any other invalid-input, or a check that runs on ill-formed text,
 * is a finding.
 */
function causeInvariant(input: Inputs, answer: Answer): string | undefined {
	const illFormed = ["pusher", "previousAuthor"].some((name) => {
		const value = input[name]
		return typeof value === "string" && !isWellFormed(value)
	})
	const refusedAsInput = answer["error"] === "invalid-input"
	if (illFormed && !refusedAsInput)
		return "a pusher or previous author with a lone surrogate is invalid-input"
	if (!illFormed && refusedAsInput)
		return "invalid-input only for a pusher or previous author with a lone surrogate"
	return undefined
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
	// A pusher or previous author that is not well-formed text is refused as invalid-input (#1419); the invariant
	// holds that refusal to exactly those inputs.
	refused: (answer) => answer["valid"] === false || answer["error"] === "invalid-input",
	invariant: causeInvariant,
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
