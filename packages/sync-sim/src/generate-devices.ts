import type { Device } from "./device-types"
import type { Event } from "./events"
import { writerIn } from "./generate-events"
import { pick } from "./random"
import type { Sim } from "./sim-types"

export function chooseDevice(
	sim: Sim,
	rng: () => number,
	kind: "offline" | "online" | "clone",
	ok: (device: Device) => boolean,
): Event | undefined {
	const candidates = sim.devices.filter(ok)
	if (candidates.length === 0) return undefined
	return { tick: sim.tick, kind, device: pick(rng, candidates).index }
}

/** The spaces a push, pull or sync-device event may name on a device: a push needs a writer with edits. */
function eligibleSpaces(sim: Sim, device: Device, kind: "push" | "pull" | "sync-device"): number[] {
	return [...device.spaces.keys()].filter((space) => {
		if (kind === "pull") return true
		if (kind === "sync-device") return writerIn(sim, device, space)
		return (device.spaces.get(space)?.dirty.size ?? 0) > 0 && writerIn(sim, device, space)
	})
}

export function chooseDeviceSpace(
	sim: Sim,
	rng: () => number,
	kind: "push" | "pull" | "sync-device",
): Event | undefined {
	const ready = sim.devices.filter(
		(d) =>
			d.online &&
			(kind === "sync-device" || d.outstanding === undefined) &&
			eligibleSpaces(sim, d, kind).length > 0,
	)
	if (ready.length === 0) return undefined
	const device = pick(rng, ready)
	return {
		tick: sim.tick,
		kind,
		device: device.index,
		space: pick(rng, eligibleSpaces(sim, device, kind)),
	}
}

/** A crash prefers a device whose push the relay has written but whose answer has not arrived (ADR 0008). */
export function chooseCrash(sim: Sim, rng: () => number): Event | undefined {
	const stranded = sim.devices.filter(
		(d) => d.online && d.outstanding?.op === "push" && sim.relay.written.has(d.outstanding.id),
	)
	const pool = stranded.length > 0 ? stranded : sim.devices.filter((d) => d.online)
	if (pool.length === 0) return undefined
	return { tick: sim.tick, kind: "crash", device: pick(rng, pool).index }
}
