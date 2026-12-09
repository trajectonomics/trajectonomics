import type { FieldValue, LogEntry, RecordState } from "@trajectonomics/sync-core"
import { keyOf } from "./device-types"
import { modelOf } from "./model-seam"
import { createSim } from "./sim"
import type { Sim } from "./sim-types"

export { signedChange } from "./fixture-change"

/** A fresh run with no bug, for the tests that drive its relay and devices directly. */
export function aSim(seed = 1): Sim {
	return createSim(seed, undefined)
}

/** The decrypted state of a change, as a device holds it after the pull. */
export function recordOf(
	type: string,
	id: string,
	fields: Record<string, FieldValue>,
): RecordState {
	return { type, id, fields }
}

/** The world's genesis log for a space, copied so a device can replay it. */
export function logOf(sim: Sim, space: number): LogEntry[] {
	return [...(sim.world.spaces[space]?.log ?? [])]
}

export { grantEpochs } from "./fixture-epochs"
export { keyOf, modelOf }
