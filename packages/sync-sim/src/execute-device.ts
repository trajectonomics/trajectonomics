import { cloneDevice, type Device } from "./device"
import { editLocal } from "./device-edit"
import { decide } from "./device-hold"
import { startPull } from "./device-pull"
import { startPush } from "./device-push"
import type { EventOf } from "./events"
import type { Sim } from "./sim-types"
import { targetOf } from "./target"

/** A push, a pull, or a sync.device write: each needs the device online with no request in flight (except the write). */
export function executeSpace(sim: Sim, event: EventOf<"push" | "pull" | "sync-device">): void {
	const target = targetOf(sim, event.device, event.space)
	if (target === undefined) return
	const { device, space } = target
	if (event.kind === "sync-device") {
		editLocal(device, space, sim.tick, "sync.device", device.id, [["point", space.cursor]])
	} else if (device.outstanding !== undefined) {
		return
	} else if (event.kind === "push") {
		startPush(sim, device, space, sim.tick)
	} else {
		startPull(sim, device, space, sim.tick)
	}
}

/** A crash: the device loses its request in flight and comes back next tick from what it had saved. */
export function executeCrash(sim: Sim, event: EventOf<"crash">): void {
	const device = sim.devices[event.device]
	if (device === undefined || !device.online) return
	device.online = false
	device.outstanding = undefined
	device.restartAt = sim.tick + 1
}

export function executeDevice(sim: Sim, index: number, online: boolean): void {
	const device = sim.devices[index]
	if (device !== undefined) device.online = online
}

/** A clone: a new device with a copy of another's state and device id, at most two per run (ADR 0008). */
export function executeClone(sim: Sim, event: EventOf<"clone">): void {
	const source: Device | undefined = sim.devices[event.device]
	if (source === undefined || sim.clones >= 2) return
	sim.devices.push(cloneDevice(source, sim.devices.length))
	sim.clones += 1
}

export function executeDecide(sim: Sim, event: EventOf<"decide">): void {
	const device = sim.devices[event.device]
	if (device === undefined || !device.online) return
	decide(sim, device, event.approve, sim.tick)
}
