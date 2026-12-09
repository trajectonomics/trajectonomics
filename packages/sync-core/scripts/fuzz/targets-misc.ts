import { runCase } from "../vectors/ops"
import { type Answer, errorOr, type Inputs, refusedByError, type Target } from "./target"

const merge = (name: string, cases: string, extra: Partial<Target>): Target => ({
	name,
	op: name,
	spec: { leaves: {}, free: [""] },
	candidates: (v) => v.cases("merge.json", cases).map((c) => ({ name: c.name, input: c.inputs })),
	refused: refusedByError,
	...extra,
})

const clockParse = merge("clock-parse", "clock-parse", {
	spec: { params: ["clock"], leaves: { clock: "text" }, free: [""] },
})

const clockReceive = merge("clock-receive", "clock-receive", {
	spec: { params: ["remote"], leaves: { remote: "text" }, free: [""] },
	refused: errorOr("accepted", false),
})

const mergeRecords = merge("merge-records", "merge-records", {
	spec: { json: ["a", "b"], leaves: {}, free: [""] },
})

/** The state hash reads a device's records: a bad field or a duplicate record must be refused, never hashed. */
const stateHash = merge("state-hash", "state-hash", {
	spec: { json: ["records"], leaves: {}, free: [""] },
})

const setField = merge("set-field", "set-field", {
	spec: {
		json: ["state", "value"],
		params: ["name", "clock"],
		leaves: { name: "text", clock: "text" },
		free: [""],
	},
})

const ledger = (name: string, json: string[]): Target => ({
	name,
	op: name,
	spec: { json, leaves: {}, free: [""] },
	candidates: (v) => v.cases("ledger.json", name).map((c) => ({ name: c.name, input: c.inputs })),
	refused: errorOr("ok", false),
})

/** The mass-change hold's size limit: the vector expansion allocates one change per count, so a larger run is refused. */
const HOLD_LIMIT = 1_000_000

type Run = { readonly count?: unknown }

const isRun = (value: unknown): value is Run => typeof value === "object" && value !== null

/** The guard of `should-hold`: runs with well-sized counts and a total within the hold limit. The differential sends only these. */
export function holdSized(input: Inputs): boolean {
	const runs: unknown = input["runs"]
	if (!Array.isArray(runs) || !runs.every(isRun)) return false
	const counts = runs.map((run) => run.count)
	const each = counts.every(
		(count) =>
			count === undefined || (typeof count === "number" && count >= 0 && count <= HOLD_LIMIT),
	)
	const total = counts.reduce<number>(
		(sum, count) => sum + (typeof count === "number" ? count : 0),
		0,
	)
	return each && total <= HOLD_LIMIT
}

const shouldHold: Target = {
	name: "should-hold",
	op: "should-hold",
	spec: {
		json: ["runs"],
		params: ["heldRecordCount", "firstPull"],
		leaves: {
			heldRecordCount: "int",
			firstPull: "bool",
			"runs[*].author": "text",
			"runs[*].kind": "text",
			"runs[*].count": "int",
			"runs[*].cause": "cause",
		},
		free: [""],
	},
	candidates: (v) =>
		v.cases("hold.json", "should-hold").map((c) => ({ name: c.name, input: c.inputs })),
	refused: refusedByError,
	run: async (input): Promise<Answer> =>
		holdSized(input) ? runCase("should-hold", input) : { error: "invalid-input" },
}

/** The one JSON reading rule (ADR 0011, decision 1): every relay body and record plaintext is read through it. */
const jsonRead: Target = {
	name: "json-read",
	op: "json-read",
	spec: { params: ["text"], leaves: { text: "text" }, free: [""] },
	candidates: (v) =>
		v.cases("json.json", "json-read").map((c) => ({ name: c.name, input: c.inputs })),
	refused: refusedByError,
}

export const MISC_TARGETS: Target[] = [
	jsonRead,
	clockParse,
	clockReceive,
	mergeRecords,
	stateHash,
	setField,
	ledger("ledger-transaction", ["values", "accounts"]),
	ledger("ledger-account", ["values"]),
	ledger("ledger-shape", ["legs", "accounts"]),
	shouldHold,
]
