import type { DeviceSpace } from "./device-types"
import { addFailure, type Sim } from "./sim-types"

/**
 * Records a space's generation from the first answer that carries one, and reports a later answer for
 * the same space whose generation differs (relay ADR 0001, decision 5). The relay makes a new
 * generation only when a space is restored, and this simulator does not restore yet, so a run that
 * reports it is a relay that changed a space without a restore.
 */
export function noteGeneration(sim: Sim, space: DeviceSpace, generation: string | null): void {
	if (generation === null) return
	if (space.generation === undefined) {
		space.generation = generation
		return
	}
	if (space.generation !== generation) {
		const before = space.generation.slice(0, 12)
		addFailure(
			sim,
			"generation-changed",
			`space ${space.index}: ${before} then ${generation.slice(0, 12)}`,
		)
	}
}
