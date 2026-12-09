import type { Event } from "./events"
import { int, pick } from "./random"
import type { Sim } from "./sim-types"

/**
 * An owner restore: a device whose account owns the space, online and holding it, reverts that space
 * to a tick drawn uniformly from the last 240 ticks (at least tick 1). Only once tick 2 is reached.
 */
export function chooseRestore(sim: Sim, rng: () => number): Event | undefined {
	if (sim.tick < 2) return undefined
	const candidates = sim.devices.flatMap((device) =>
		device.online
			? device
					.spaces()
					.filter((space) => sim.world.spaces[space]?.owner === device.account)
					.map((space) => ({ device, space }))
			: [],
	)
	if (candidates.length === 0) return undefined
	const { device, space } = pick(rng, candidates)
	const lo = Math.max(1, sim.tick - 240)
	const toTick = lo + int(rng, sim.tick - lo)
	return { tick: sim.tick, kind: "restore", device: device.index, space, toTick }
}
