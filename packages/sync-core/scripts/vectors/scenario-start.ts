import { fromHex, replayLog } from "../../src/index"
import type { RecordState } from "../../src/merge"
import type { Device, Keys } from "./scenario-state"
import { headOf, keyOf } from "./scenario-state"
import type { KeyHex, Start } from "./scenario-types"

export function startDevice(start: Start): Device {
	const replay = replayLog(start.log, { spaceId: start.spaceId })
	if (!replay.ok) throw new Error(`scenario start log does not replay: ${replay.problem}`)
	const bundle = start.bundle
	return {
		start,
		logState: replay.state,
		remembered: { n: replay.state.n, head: replay.state.head },
		knownHeads: start.log.map(headOf),
		entries: [...start.log],
		keys: new Map(start.keys.map(keysEntry)),
		records: new Map(
			start.records.map((record): [string, RecordState] => [keyOf(record.type, record.id), record]),
		),
		origins: new Map(),
		clock: start.clock,
		nowMs: start.nowMs,
		highestSeq: start.highestSeq,
		firstPull: start.firstPull,
		deleted: false,
		generation: null,
		bundle:
			bundle === null
				? undefined
				: {
						accountId: bundle.accountId,
						trustedSigningKey: fromHex(bundle.trustedSigningKey),
						lastSeenVersion: bundle.lastSeenVersion,
					},
		held: [],
		quarantined: [],
		waiting: [],
		sync: [],
	}
}

function keysEntry(key: KeyHex): [number, Keys] {
	return [key.epoch, { spaceKey: fromHex(key.spaceKey), indexKey: fromHex(key.indexKey) }]
}
