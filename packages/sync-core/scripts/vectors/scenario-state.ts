import type { Clock } from "../../src/clock"
import {
	entryHash,
	fromHex,
	type LogEntry,
	type LogState,
	type Remembered,
	replayLog,
	toHex,
} from "../../src/index"
import type { FieldValue, RecordState } from "../../src/merge"
import { compareUtf8 } from "../../src/order"
import type { EndState, KeyHex, Start } from "./scenario-types"

export type Keys = { readonly spaceKey: Uint8Array; readonly indexKey: Uint8Array }
export type Fields = Readonly<Record<string, FieldValue>>
export type Kind = "create" | "change" | "delete"
export type Candidate = {
	readonly seq: number
	readonly author: string
	readonly kind: Kind
	readonly record: RecordState
}
export type Checked =
	| { readonly seq: number; readonly refused: string }
	| { readonly seq: number; readonly candidate: Candidate }

/** The device's memory: its log, records, keys, clock, the pulls it has taken, and the sync it has not settled. */
export type Device = {
	readonly start: Start
	logState: LogState
	remembered: Remembered
	knownHeads: string[]
	entries: LogEntry[]
	readonly keys: Map<number, Keys>
	readonly records: Map<string, RecordState>
	clock: Clock
	highestSeq: number
	firstPull: boolean
	bundle:
		| {
				readonly accountId: string
				readonly trustedSigningKey: Uint8Array
				lastSeenVersion: number
		  }
		| undefined
	readonly held: number[]
	readonly quarantined: number[]
	readonly sync: Candidate[]
}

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
		clock: start.clock,
		highestSeq: start.highestSeq,
		firstPull: start.firstPull,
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
		sync: [],
	}
}

function keysEntry(key: KeyHex): [number, Keys] {
	return [key.epoch, { spaceKey: fromHex(key.spaceKey), indexKey: fromHex(key.indexKey) }]
}

export const headOf = (entry: LogEntry): string => toHex(entryHash(entry))

export const keyOf = (type: string, id: string): string => JSON.stringify([type, id])

const ascending = (seqs: readonly number[]): number[] => [...seqs].sort((a, b) => a - b)

export function endStateOf(device: Device): EndState {
	const records = [...device.records.values()].sort(
		(a, b) => compareUtf8(a.type, b.type) || compareUtf8(a.id, b.id),
	)
	return {
		records: records.map(({ type, id, fields }) => ({ type, id, fields })),
		held: ascending(device.held),
		quarantined: ascending(device.quarantined),
		pending: ascending(device.sync.map((candidate) => candidate.seq)),
		highestSeq: device.highestSeq,
		log: { n: device.logState.n, head: device.logState.head },
		epochs: [...device.keys.keys()].sort((a, b) => a - b),
		bundleVersion: device.bundle?.lastSeenVersion ?? null,
		clock: device.clock,
	}
}
