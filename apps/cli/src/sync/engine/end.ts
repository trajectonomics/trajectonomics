import { ascending, sortRecords } from "./keys"
import type { EngineState } from "./state"
import type { EndState } from "./types"

/** The end state the scenario vectors pin: records in type and id order, seq lists ascending, then the log, epochs, bundle and clock. */
export function endStateOf(state: EngineState): EndState {
	return {
		records: sortRecords(state.records.values()).map(({ type, id, fields }) => ({
			type,
			id,
			fields,
		})),
		held: ascending(state.held.map((candidate) => candidate.seq)),
		quarantined: ascending(state.quarantined.map((item) => item.seq)),
		pending: ascending(state.sync.map((candidate) => candidate.seq)),
		highestSeq: state.highestSeq,
		log: { n: state.logState.n, head: state.logState.head },
		epochs: ascending([...state.keys.keys()]),
		bundleVersion: state.bundle?.lastSeenVersion ?? null,
		clock: state.clock,
	}
}
