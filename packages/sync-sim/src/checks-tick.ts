import { checkKeys } from "./checks-keys"
import { checkRestores } from "./checks-restore-match"
import { addFailure, type Sim } from "./sim-types"

/**
 * The invariants checked after every tick (ADR 0008): every device's log replays, no device applied a
 * change from an author who does not write at its head, and nothing the relay stores holds the run's
 * marker. Each device runs its own checks (`model-checks.ts`), and the writer check reads the device's
 * replayed state, not the device's own verdict.
 */
export function tickChecks(sim: Sim): void {
	const leak = sim.relay.leaks[0]
	if (leak !== undefined) addFailure(sim, "marker-at-relay", leak)
	for (const device of sim.devices) device.checkTick(sim)
	checkKeys(sim)
	checkRestores(sim)
}
