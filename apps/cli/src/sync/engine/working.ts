import type { EngineState, Working } from "./state"

/** A mutable copy of `state` for one step. Records are immutable values, so copying the maps is enough. */
export function workingOf(state: EngineState): Working {
	return {
		me: state.me,
		x25519: state.x25519,
		spaceId: state.spaceId,
		deviceId: state.deviceId,
		signer: state.signer,
		logState: state.logState,
		entries: [...state.entries],
		remembered: state.remembered,
		knownHeads: [...state.knownHeads],
		keys: new Map(state.keys),
		records: new Map(state.records),
		origins: new Map(state.origins),
		clock: state.clock,
		highestSeq: state.highestSeq,
		firstPull: state.firstPull,
		deleted: state.deleted,
		bundle: state.bundle,
		held: [...state.held],
		quarantined: [...state.quarantined],
		waiting: [...state.waiting],
		sync: [...state.sync],
		relaySeqs: new Map(state.relaySeqs),
		dirty: new Map(state.dirty),
		batch: state.batch === undefined ? undefined : [...state.batch],
		cleanSincePush: state.cleanSincePush,
		lastAppliedSeq: state.lastAppliedSeq,
		generation: state.generation,
		restore: state.restore === undefined ? undefined : new Set(state.restore),
	}
}
