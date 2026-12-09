import { stateHash, toHex } from "@trajectonomics/sync-core"
import { ascending, sortRecords } from "./keys"
import type { EngineState } from "./state"
import type { EndState } from "./types"

/**
 * The end state the scenario vectors pin: records in type and id order, seq lists ascending (held,
 * quarantined, waiting, pending), then the log, epochs, bundle, clock and the state hash of the records.
 */
export function endStateOf(state: EngineState): EndState {
	const records = sortRecords(state.records.values()).map(({ type, id, fields }) => ({
		type,
		id,
		fields,
	}))
	return {
		records,
		held: ascending(state.held.map((candidate) => candidate.seq)),
		quarantined: ascending(state.quarantined.map((item) => item.seq)),
		waiting: ascending(state.waiting.map((item) => item.seq)),
		pending: ascending(state.sync.map((candidate) => candidate.seq)),
		highestSeq: state.highestSeq,
		log: { n: state.logState.n, head: state.logState.head },
		epochs: ascending([...state.keys.keys()]),
		bundleVersion: state.bundle?.lastSeenVersion ?? null,
		clock: state.clock,
		stateHash: toHex(stateHash(records)),
	}
}
