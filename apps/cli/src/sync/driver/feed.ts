import {
	type Deps,
	type EngineState,
	type Input,
	type Output,
	type RecordKey,
	step,
	type Verdict,
} from "../engine"
import { keyOf } from "../store/mapping"

/**
 * One run's engine: its state, the verdicts its relay and sync steps gave, and the records they changed.
 * A local edit's record and a `sync.*` record are not in `changed` (ADR-0095 §6): they never reach the ledger.
 */
export type Feed = {
	state: EngineState
	readonly deps: Deps
	readonly verdicts: Verdict[]
	readonly changed: Map<string, RecordKey>
}

export function newFeed(state: EngineState, deps: Deps): Feed {
	return { state, deps, verdicts: [], changed: new Map() }
}

/** Feeds one input to the engine and returns what that step produced. */
export async function feed(f: Feed, input: Input): Promise<Output> {
	const [next, out] = await step(f.state, input, f.deps)
	f.state = next
	const isEdit = "client" in input && input.client === "edit"
	if (isEdit) return out
	f.verdicts.push(...out.verdicts)
	for (const record of out.changed) {
		if (!record.type.startsWith("sync.")) {
			f.changed.set(keyOf(record.type, record.id), { type: record.type, id: record.id })
		}
	}
	return out
}
