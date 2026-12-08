import { type Clock, formatClock } from "../../src/clock"
import { entryHash, type JsonObject, type LogEntry, type Random, toHex } from "../../src/index"
import type { RecordState } from "../../src/merge"
import { resolveLog } from "../../src/vector-inputs"
import { FIX } from "./fixtures"
import { fixed, fixedHex } from "./helpers"
import { LOG_DEFS } from "./log-defs"
import type { DefStart, DefStep } from "./scenario-definition"
import type { KeyHex, Step } from "./scenario-types"

export const NOW_MS = 1_796_688_000_000
export const TXN = "transaction"
export const SPACE_ID = FIX.spaceId
export const OTHER_SPACE_ID = fixedHex("scenario other space id", 16)
export const ANA_X25519 = toHex(fixed("log x25519 ana", 32))

const DEVICES: Record<string, string> = {
	ana: "00000000000000a1",
	bo: "00000000000000b0",
}

/** A device id: ana and bo have fixed ones, any other name gets a derived one. */
export const deviceOf = (name: string): string => DEVICES[name] ?? fixedHex(`device ${name}`, 8)

export const clockAt = (ms: number, device: string, counter = 0): Clock =>
	formatClock({ ms, counter, device })

export const C_OLD = clockAt(NOW_MS - 7_200_000, deviceOf("ana"))
export const DEVICE_CLOCK = clockAt(NOW_MS - 60_000, deviceOf("ana"))

/** Deterministic random bytes for one encryption or seal, named by its label. */
export function randomOf(label: string): Random {
	let i = 0
	return (length) => fixed(`${label} ${i++}`, length)
}

/** The space's epoch keys, which match the key commitment of the same epoch (`commitOf`). */
export function keysOf(epoch: number): {
	readonly spaceKey: Uint8Array
	readonly indexKey: Uint8Array
} {
	return { spaceKey: fixed(`space key ${epoch}`, 32), indexKey: fixed(`index key ${epoch}`, 32) }
}

export function epochKeys(epoch: number): KeyHex {
	const keys = keysOf(epoch)
	return { epoch, spaceKey: toHex(keys.spaceKey), indexKey: toHex(keys.indexKey) }
}

export const txn = (id: string, amount: number, memo: string, clock: Clock): RecordState => ({
	type: TXN,
	id,
	fields: { amount: [amount, clock], memo: [memo, clock] },
})

/** Five transactions, so a single change by one writer stays under the mass-change hold (20%). */
export const FIVE: RecordState[] = [1, 2, 3, 4, 5].map((n) => txn(`t${n}`, n * 100, `m${n}`, C_OLD))

/** A transaction's fields, both set at one clock by one device. */
export function txnFields(amount: number, memo: string, ms: number, by: string): JsonObject {
	const clock = clockAt(ms, deviceOf(by))
	return { amount: [amount, clock], memo: [memo, clock] }
}

/** The head of a named log at entry number `n`. */
export const headAt = (name: string, n: number): string =>
	toHex(entryHash(resolveLog(LOG_DEFS, name)[n] as LogEntry))

/** The start every scenario shares unless it says otherwise: ana's device, the ana-bo log, and two transactions. */
export function baseStart(over: Partial<DefStart> = {}): DefStart {
	return {
		me: "acc-ana",
		x25519: ANA_X25519,
		spaceId: SPACE_ID,
		log: { log: "ana-bo" },
		keys: [epochKeys(1)],
		records: [txn("t1", 1500, "rice", C_OLD), txn("t2", 2500, "taxi", C_OLD)],
		highestSeq: 4,
		clock: DEVICE_CLOCK,
		nowMs: NOW_MS,
		firstPull: false,
		bundle: null,
		...over,
	}
}

/** A pull page: the changes, and a cursor that defaults to the last seq. */
export const pullOf = (changes: readonly unknown[], cursor?: number): Step => ({
	relay: "pull",
	response: { changes, cursor: cursor ?? lastSeq(changes), more: false },
})

const lastSeq = (changes: readonly unknown[]): number => {
	const last = changes.at(-1) as { readonly seq: number } | undefined
	return last?.seq ?? 0
}

export const logStep = (name: string): DefStep => ({ relay: "log", entries: { log: name } })
