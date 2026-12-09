import { TIMEOUT_TICKS } from "./constants"
import type { Device } from "./device"
import { retryQuarantine } from "./device-apply"
import { noteGeneration } from "./device-generation"
import { finishAppend } from "./device-member"
import { finishLogRead, finishPull, startPull } from "./device-pull"
import { finishPush, startPush } from "./device-push"
import { finishResign, stepResign } from "./device-resign"
import { finishHistory, stepRestore } from "./device-restore"
import type { DeviceSpace, Outstanding } from "./device-types"
import type { Reply } from "./relay"
import type { Sim } from "./sim-types"

/** The device's push or pull for a space, as the `push` and `pull` events send it. */
export function syncOf(sim: Sim, device: Device, space: number, kind: "push" | "pull"): void {
	const copy = device.spaces.get(space)
	if (copy === undefined) return
	if (copy.resign.length > 0) {
		stepResign(sim, device, copy)
		return
	}
	if (copy.restore !== undefined) {
		stepRestore(sim, device, copy)
		return
	}
	if (kind === "push") startPush(sim, device, copy, sim.tick)
	else startPull(sim, device, copy, sim.tick)
}

/** The id of the push in flight, or `undefined` when the request in flight is not a push. */
export function pushIdOf(device: Device): string | undefined {
	const request = device.outstanding
	return request?.op === "push" ? request.id : undefined
}

/**
 * An append whose answer never arrives leaves its outcome unknown at the device: the relay may
 * have accepted it. The copy marks `needsLog`, so its next sync reads the log and learns the
 * entry — and owes the re-sign for its own remove/demotion entries there — before anything else.
 */
function markAppendUnknown(device: Device): void {
	const request = device.outstanding
	if (request?.op !== "append") return
	const copy = device.spaces.get(request.space)
	if (copy !== undefined) copy.needsLog = true
}

/** A request that has waited past the timeout is dropped. */
export function expireOf(sim: Sim, device: Device): void {
	const sent = device.outstanding?.sent
	if (sent !== undefined && sim.tick - sent >= TIMEOUT_TICKS) {
		markAppendUnknown(device)
		device.outstanding = undefined
	}
}

/** A crash loses the request the device has in flight. */
export function crashOf(device: Device): void {
	markAppendUnknown(device)
	device.outstanding = undefined
}

/** Each of the device's spaces retries its quarantined clocks, then steps any re-sign or restore freed. */
export function retryOf(sim: Sim, device: Device): void {
	for (const copy of device.spaces.values()) {
		retryQuarantine(sim, device, copy, sim.tick)
		stepResign(sim, device, copy)
		stepRestore(sim, device, copy)
	}
}

/** An answer from the network takes effect when it is the answer to the request in flight. */
export function receiveOf(sim: Sim, device: Device, reply: Reply): void {
	const outstanding = device.outstanding
	if (outstanding === undefined || outstanding.id !== reply.id) return
	device.outstanding = undefined
	const space = device.spaces.get(outstanding.space)
	if (space === undefined) return
	noteGeneration(sim, space, reply.generation)
	finishRequest(sim, device, space, outstanding, reply)
	if (!device.spaces.has(space.index)) return
	const owed = space.restore
	if (outstanding.op === "pull" && owed?.phase === "pull" && device.outstanding === undefined) {
		owed.phase = "restamp"
	}
	// Each answer sends the next re-sign or restore request at once, while the device is online and idle.
	stepResign(sim, device, space)
	stepRestore(sim, device, space)
}

/** The answer's own finish, by the request in flight. */
function finishRequest(
	sim: Sim,
	device: Device,
	space: DeviceSpace,
	outstanding: Outstanding,
	reply: Reply,
): void {
	if (outstanding.op === "push") finishPush(sim, device, space, outstanding, reply)
	else if (outstanding.op === "resign") finishResign(sim, device, space, outstanding, reply)
	else if (outstanding.op === "log") finishLogRead(sim, device, space, reply, sim.tick)
	else if (outstanding.op === "history") finishHistory(sim, device, space, reply)
	else if (outstanding.op === "append") finishAppend(sim, device, space, outstanding, reply)
	else finishPull(sim, device, space, reply, sim.tick, outstanding.epoch)
}
