import type { Working } from "./state"
import type { Verdict } from "./types"

/**
 * A new storage generation means the relay was restored (ADR 0002, decision 11). The device starts
 * from seq 0, marks what the relay lacks as it pulls, and the coming pull is not a first pull, so the
 * hold applies. A generation the device has not recorded yet is only recorded.
 */
export function generationStep(d: Working, generation: string | null): Verdict[] {
	if (generation === null || generation === d.generation) return []
	if (d.generation === null) {
		d.generation = generation
		return []
	}
	d.generation = generation
	d.highestSeq = 0
	d.lastAppliedSeq = 0
	d.relaySeqs = new Map()
	d.restore = new Set()
	d.batch = undefined
	d.cleanSincePush = false
	return []
}
