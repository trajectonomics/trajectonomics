import type { Working } from "./state"
import type { Verdict } from "./types"

/** A generation as the relay writes it (ADR 0002, decision 11): exactly 32 lowercase hex characters. */
export function isGeneration(text: string): boolean {
	return /^[0-9a-f]{32}$/.test(text)
}

/**
 * A new storage generation means the relay was restored (ADR 0002, decision 11). The device starts from
 * seq 0, marks what the relay lacks as it pulls, and the coming pull is not a first pull, so the hold
 * applies. It also drops the open sync and the held, quarantined and waiting changes, because their seqs
 * name other changes under the new generation (as OpenJot's `generation.rs` does). A generation the device
 * has not recorded yet is only recorded. A malformed generation is refused as `bad-generation` before
 * anything changes: it is not recorded and does not restart.
 */
export function generationStep(d: Working, generation: string | null): Verdict[] {
	if (generation !== null && !isGeneration(generation)) {
		return [{ verdict: "refused", problem: "bad-generation" }]
	}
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
	d.sync = []
	d.held = []
	d.quarantined = []
	d.waiting = []
	return []
}
