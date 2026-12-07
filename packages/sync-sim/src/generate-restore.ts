import { roleAt } from "./device-role"
import type { Event } from "./events"
import { int, pick } from "./random"
import { administers } from "./roles"
import type { Sim } from "./sim-types"

/**
 * A restore by an owner or admin device, online and idle, to a tick drawn from the ticks before now. The
 * tick is drawn from the first tick the space acknowledged a change on: a restore to before any row existed
 * has nothing to restore, so it would only test that nothing happens. The device's role is read from its
 * own log (ADR 0004, decision 1).
 */
export function chooseRestore(sim: Sim, rng: () => number): Event | undefined {
	if (sim.tick < 2) return undefined
	const space = int(rng, sim.world.spaces.length)
	const first = firstAckOf(sim, space)
	if (first === undefined || first >= sim.tick) return undefined
	const ready = sim.devices.filter((device) => {
		const copy = device.spaces.get(space)
		return (
			device.online &&
			device.outstanding === undefined &&
			copy !== undefined &&
			administers(roleAt(sim, device, copy))
		)
	})
	if (ready.length === 0) return undefined
	const device = pick(rng, ready)
	return {
		tick: sim.tick,
		kind: "restore",
		device: device.index,
		space,
		toTick: first + int(rng, sim.tick - first),
	}
}

/** The earliest tick a row of the space was acknowledged, current or replaced, or `undefined` for an empty space. */
function firstAckOf(sim: Sim, space: number): number | undefined {
	const copy = sim.relay.spaces[space]
	if (copy === undefined) return undefined
	const acks = [...copy.rows.values(), ...copy.history].map((row) => row.ackTick)
	return acks.length === 0 ? undefined : Math.min(...acks)
}
