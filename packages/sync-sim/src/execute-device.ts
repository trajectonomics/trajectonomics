import type { EventOf } from "./events"
import type { Sim } from "./sim-types"
import { targetOf } from "./target"

/** A push, a pull, or a sync.device write: each needs the device online, and a push or a pull no request in flight. */
export function executeSpace(sim: Sim, event: EventOf<"push" | "pull" | "sync-device">): void {
	const target = targetOf(sim, event.device, event.space)
	if (target === undefined) return
	if (event.kind === "sync-device") target.noteDevice(sim, event.space)
	else if (target.busy()) return
	else target.sync(sim, event.space, event.kind)
}

/** A crash: the device loses its request in flight and comes back next tick from what it had saved. */
export function executeCrash(sim: Sim, event: EventOf<"crash">): void {
	const device = sim.devices[event.device]
	if (device === undefined || !device.online) return
	device.online = false
	device.crash()
	device.restartAt = sim.tick + 1
}

export function executeDevice(sim: Sim, index: number, online: boolean): void {
	const device = sim.devices[index]
	if (device !== undefined) device.online = online
}

/** A clone: a new device with a copy of another's state and device id, at most two per run (ADR 0008). */
export function executeClone(sim: Sim, event: EventOf<"clone">): void {
	const source = sim.devices[event.device]
	if (source === undefined || sim.clones >= 2) return
	sim.devices.push(source.clone(sim, sim.devices.length))
	sim.clones += 1
}

export function executeDecide(sim: Sim, event: EventOf<"decide">): void {
	const device = sim.devices[event.device]
	if (device === undefined || !device.online) return
	device.decide(sim, event.approve)
}
