import { decryptRecord, type FieldValue, type RecordState } from "@trajectonomics/sync-core"
import { finalChecks } from "./checks-final"
import { tickChecks } from "./checks-tick"
import { SALT } from "./constants"
import type { Event } from "./events"
import { executeEvent } from "./execute"
import { stream } from "./random"
import { settle } from "./settle"
import { createSim } from "./sim"
import { startTick } from "./sim-tick"
import type { Sim } from "./sim-types"

/**
 * A hand-written run for the tests: the events run at their ticks on a network without faults, so a timeline
 * is deterministic. Then the run settles and the checks run, as a trace's run does (ADR 0008).
 */
export function play(seed: number, events: readonly Event[], ticks: number): Sim {
	const sim = createSim(seed, undefined)
	sim.net.faults = false
	for (let step = 0; step < ticks; step++) {
		startTick(sim)
		for (const event of events) if (event.tick === sim.tick) executeEvent(sim, event)
		tickChecks(sim)
	}
	settle(sim, stream(seed, SALT.settle))
	finalChecks(sim)
	return sim
}

/** The record with this id as the relay holds it, decrypted by the checker, or `undefined` when it has none. */
export function relayRecord(sim: Sim, space: number, id: string): RecordState | undefined {
	const ring = sim.world.keyring
	for (const row of sim.relay.spaces[space]?.rows.values() ?? []) {
		const plain = decryptRecord({
			spaceKey: ring.spaceKey(space, row.epoch),
			indexKey: ring.indexKey(space),
			spaceId: ring.spaceId(space),
			epoch: row.epoch,
			blindId: row.blind,
			ciphertext: row.ciphertext,
		})
		if (plain.id === id) {
			return { type: plain.type, id, fields: plain.fields as unknown as Record<string, FieldValue> }
		}
	}
	return undefined
}
