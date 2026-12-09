import type { Clock } from "../../src/clock"
import {
	entryHash,
	fromHex,
	type LogEntry,
	type LogState,
	type PulledChange,
	type Remembered,
	replayLog,
	toHex,
} from "../../src/index"
import type { FieldValue, RecordState } from "../../src/merge"
import type { KeyHex, Start } from "./scenario-types"

export type Keys = { readonly spaceKey: Uint8Array; readonly indexKey: Uint8Array }
export type Fields = Readonly<Record<string, FieldValue>>
export type Kind = "create" | "change" | "delete"
export type Candidate = {
	readonly seq: number
	readonly author: string
	readonly kind: Kind
	readonly record: RecordState
	/** The change's cause as the wire named it. Settling passes it on to the hold only when `checkCause` does (rule 2). */
	readonly cause?: number | "restore" | undefined
}

/**
 * A change whose clock is too far ahead. It keeps its seq, author, blind id, cause and decrypted record
 * until a recheck releases it (or a newer change for its blind id supersedes it).
 */
export type Quarantined = {
	readonly seq: number
	readonly author: string
	/** The wire blind id as lowercase hex, so a later change for the same blind id can supersede it. */
	readonly blind: string
	readonly record: RecordState
	readonly cause?: number | "restore" | undefined
}

/** A refusal that may clear (ADR-0095 §8). It keeps the change until a recheck checks it again. */
export type Waiting = { readonly seq: number; readonly change: PulledChange }

/**
 * The check of one change: a refusal, or a candidate to settle. A clock-ahead refusal also carries the
 * quarantine it makes, so the page can keep it.
 */
export type Checked =
	| { readonly seq: number; readonly refused: string; readonly quarantine?: Quarantined }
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
	/** The device's wall clock. A `time` step moves it forward; it starts at the start's `nowMs`. */
	nowMs: number
	highestSeq: number
	firstPull: boolean
	/** True once the owner's deletion notice has been accepted: the space is ended. */
	deleted: boolean
	/** The storage generation the relay last named, or null before the first one. */
	generation: string | null
	bundle:
		| {
				readonly accountId: string
				readonly trustedSigningKey: Uint8Array
				lastSeenVersion: number
		  }
		| undefined
	readonly held: Candidate[]
	readonly quarantined: Quarantined[]
	readonly waiting: Waiting[]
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

export const headOf = (entry: LogEntry): string => toHex(entryHash(entry))

export const keyOf = (type: string, id: string): string => JSON.stringify([type, id])
