import type { Device } from "./scenario-state"
import type { Verdict } from "./scenario-types"

/**
 * The device's session with its own clock and with the relay's storage generation. Neither is an engine
 * input: the clock is the runner's environment, and the generation is what a relay response named.
 */

/** The runner's wall clock: from this step on the device reads `nowMs`. The clock never runs backwards, so a fixture that moves it back is broken. */
export function clockStep(device: Device, nowMs: number): Verdict[] {
	if (nowMs < device.nowMs) {
		throw new Error(`a scenario's clock runs back from ${device.nowMs} to ${nowMs}`)
	}
	device.nowMs = nowMs
	return []
}

/**
 * The storage generation a relay response named (ADR 0002, decision 11): exactly 32 lowercase hex characters,
 * as the relay writes it. A malformed one is refused as `bad-generation` and changes nothing: it is not
 * recorded and does not restart. The first well-formed one is recorded. A different one starts the device's
 * sync again from seq 0, and drops the open sync and what waits or is quarantined, because their seqs name
 * other changes under the new generation. The records, the log, the keys, the clock and the first-pull
 * exemption are unchanged.
 */
export function generationStep(device: Device, generation: string): Verdict[] {
	if (!/^[0-9a-f]{32}$/.test(generation)) {
		return [{ verdict: "refused", problem: "bad-generation" }]
	}
	if (device.generation === generation) return []
	const first = device.generation === null
	device.generation = generation
	if (first) return []
	device.highestSeq = 0
	device.sync.length = 0
	device.held.length = 0
	device.quarantined.length = 0
	device.waiting.length = 0
	return []
}
