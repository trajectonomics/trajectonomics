import { stateHash, toHex } from "../../src/index"
import { compareUtf8 } from "../../src/order"
import type { Device } from "./scenario-state"
import type { EndState } from "./scenario-types"

const ascending = (seqs: readonly number[]): number[] => [...seqs].sort((a, b) => a - b)

/** The end state a scenario's vector pins. Its seq lists are ascending, and `stateHash` is the hash of the records. */
export function endStateOf(device: Device): EndState {
	const records = [...device.records.values()].sort(
		(a, b) => compareUtf8(a.type, b.type) || compareUtf8(a.id, b.id),
	)
	return {
		records: records.map(({ type, id, fields }) => ({ type, id, fields })),
		held: ascending(device.held.map((candidate) => candidate.seq)),
		quarantined: ascending(device.quarantined.map((item) => item.seq)),
		waiting: ascending(device.waiting.map((item) => item.seq)),
		pending: ascending(device.sync.map((candidate) => candidate.seq)),
		highestSeq: device.highestSeq,
		log: { n: device.logState.n, head: device.logState.head },
		epochs: [...device.keys.keys()].sort((a, b) => a - b),
		bundleVersion: device.bundle?.lastSeenVersion ?? null,
		clock: device.clock,
		stateHash: toHex(stateHash(records)),
	}
}
