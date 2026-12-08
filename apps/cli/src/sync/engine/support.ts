import {
	type Clock,
	concat,
	formatClock,
	type Random,
	sha256,
	u32be,
	utf8,
} from "@trajectonomics/sync-core"
import type { Input } from "./input"
import type { Output } from "./output"
import { snapshotOf } from "./snapshot"
import type { EngineState } from "./state"
import { step } from "./step"
import type { Deps } from "./types"

// Helpers for the engine's unit tests. Nothing here reads a file, a clock or the environment.

export const NOW_MS = 1_796_688_000_000
export const ANA = "acc-ana"
/** A log head no start fixture holds, so a change signed at it reads as from a log this device lacks. */
export const UNSEEN_HEAD: string = "ee".repeat(32)
export const ANA_DEVICE = "00000000000000a1"
export const BASE_CLOCK: Clock = "01a252855700000000000000000000a1"

/** A clock a minute before `NOW_MS`, after every clock the base records carry. */
export const LATER: Clock = formatClock({ ms: NOW_MS - 60_000, counter: 0, device: ANA_DEVICE })

/** A clock two days after `NOW_MS`: a change that carries it is refused now, and taken once the clock catches up. */
export const FUTURE_CLOCK: Clock = formatClock({
	ms: NOW_MS + 86_400_000 * 2,
	counter: 0,
	device: ANA_DEVICE,
})

/** Ana's Ed25519 seed. The vector generator derives each identity seed as `fixed(label, 32)`, so these are the same bytes. */
export function anaSeed(): Uint8Array {
	return sha256(concat(utf8("log identity seed ana"), u32be(0))).slice(0, 32)
}

let draws = 0

/** Deterministic bytes that never repeat across a run, so no two encryptions in one test share a nonce. */
export const counterRandom: Random = (length) => {
	const out = new Uint8Array(length)
	for (let index = 0; index < length; index++) out[index] = (draws++ * 13 + 5) & 0xff
	return out
}

export const depsAt = (nowMs: number): Deps => ({ nowMs, random: counterRandom })

/** One step at a clock, which defaults to `NOW_MS`. The result is the next state and the output. */
export const run = (
	state: EngineState,
	input: Input,
	nowMs: number = NOW_MS,
): Promise<[EngineState, Output]> => step(state, input, depsAt(nowMs))

/** A pull page of the given changes, with a cursor at the last seq unless one is given. */
export function pageOf(
	changes: readonly { readonly seq: number }[],
	more = false,
	cursor?: number,
): unknown {
	const last = changes.at(-1)
	return { changes, cursor: cursor ?? last?.seq ?? 0, more }
}

/** The engine as text: two states are the same when their snapshots' text is. */
export const snapshotText = (state: EngineState): string => JSON.stringify(snapshotOf(state))
