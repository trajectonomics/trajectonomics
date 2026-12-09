import type { Inputs, Target } from "./target"
import { holdSized } from "./targets-misc"

/**
 * How one target's mutant reaches the oracle. `sends` is the guard for a target whose vector op refuses
 * some mutants before it runs (the should-hold guard); a mutant it rejects is counted as skipped, not
 * compared. `request` is the line the oracle reads: the mutant's own text, unless the Rust op takes
 * other inputs than the TypeScript target reads.
 */
export type Adapter = {
	readonly sends?: (inputs: Inputs) => boolean
	readonly request: (text: string, inputs: Inputs) => string
}

const SAME_TEXT: Adapter = { request: (text) => text }

const ADAPTERS: Readonly<Record<string, Adapter>> = {
	// The TypeScript target answers `{error}` for a mutant its guard rejects; Rust never sees one.
	"should-hold": { sends: holdSized, request: (text) => text },
	// The target parses `record` as JSON text (`parseRecord(utf8(JSON.stringify(record)))`); the oracle
	// parses the same text, so both sides read one plaintext.
	"record-plaintext": {
		request: (_text, inputs) =>
			JSON.stringify({
				op: "record-plaintext",
				inputs: { text: JSON.stringify(inputs["record"]) },
			}),
	},
}

/** The adapter of a target: the mutant's own text for every target that has no entry. */
export function adapterOf(target: Target): Adapter {
	return ADAPTERS[target.name] ?? SAME_TEXT
}
