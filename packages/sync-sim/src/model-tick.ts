import { TIMEOUT_TICKS } from "./constants"
import type { Device } from "./device"
import { retryQuarantine } from "./device-apply"
import { noteGeneration } from "./device-generation"
import { finishAppend } from "./device-member"
import { finishLogRead, finishPull, startPull } from "./device-pull"
import { finishPush, startPush } from "./device-push"
import { finishHistory, stepRestore } from "./device-restore"
import type { Reply } from "./relay"
import type { Sim } from "./sim-types"

/** The device's push or pull for a space, as the `push` and `pull` events send it. */
export function syncOf(sim: Sim, device: Device, space: number, kind: "push" | "pull"): void {
	const copy = device.spaces.get(space)
	if (copy === undefined) return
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

/** A request that has waited past the timeout is dropped. */
export function expireOf(sim: Sim, device: Device): void {
	const sent = device.outstanding?.sent
	if (sent !== undefined && sim.tick - sent >= TIMEOUT_TICKS) device.outstanding = undefined
}

/** A crash loses the request the device has in flight. */
export function crashOf(device: Device): void {
	device.outstanding = undefined
}

/** Each of the device's spaces retries its quarantined clocks, then steps any restore the retry freed. */
export function retryOf(sim: Sim, device: Device): void {
	for (const copy of device.spaces.values()) {
		retryQuarantine(sim, device, copy, sim.tick)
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
	if (outstanding.op === "push") finishPush(sim, device, space, outstanding, reply)
	else if (outstanding.op === "log") finishLogRead(sim, device, space, reply, sim.tick)
	else if (outstanding.op === "history") finishHistory(sim, device, space, reply)
	else if (outstanding.op === "append") finishAppend(sim, device, space, outstanding, reply)
	else finishPull(sim, device, space, reply, sim.tick, outstanding.epoch)
	const owed = space.restore
	if (outstanding.op === "pull" && owed?.phase === "pull" && device.outstanding === undefined) {
		owed.phase = "restamp"
	}
	// Each answer sends the next restore request at once, while the device is online and idle.
	stepRestore(sim, device, space)
}
