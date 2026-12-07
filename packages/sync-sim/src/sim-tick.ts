import { TIMEOUT_TICKS } from "./constants"
import { retryQuarantine } from "./device-apply"
import { finishHistory } from "./device-restore"
import { finishLog } from "./device-member"
import { finishPull } from "./device-pull"
import { finishPush } from "./device-push"
import { finishResignPush } from "./device-resign"
import type { Device, DeviceSpace, Outstanding } from "./device-types"
import { count, due, send } from "./network"
import { handleRelay, type Reply, type Request } from "./relay"
import type { Sim } from "./sim-types"
import { decodeWire, encodeWire } from "./wire"

/**
 * Starts a tick: a crashed device comes back, a request that has waited too long is dropped, every
 * message due now is delivered, and a device retries its quarantined clocks. Events run after this.
 */
export function startTick(sim: Sim): void {
	sim.tick += 1
	for (const device of sim.devices) restartOrTimeOut(sim, device)
	deliver(sim)
	for (const device of sim.devices) {
		if (!device.online) continue
		for (const space of device.spaces.values()) retryQuarantine(sim, device, space, sim.tick)
	}
}

/** A crashed device comes back on its tick, and a request older than the timeout is dropped. */
function restartOrTimeOut(sim: Sim, device: Device): void {
	if (device.restartAt === sim.tick) {
		device.online = true
		device.restartAt = undefined
	}
	const sent = device.outstanding?.sent
	if (sent !== undefined && sim.tick - sent >= TIMEOUT_TICKS) device.outstanding = undefined
}

function deliver(sim: Sim): void {
	for (const message of due(sim.net, sim.tick)) {
		if (message.dir === "up") answer(sim, message.device, message.body)
		else receiveAt(sim, message.device, message.body)
	}
}

/** The relay answers a request. The answer travels back with the same fate rules, so a dropped one is an ack lost after the write. */
function answer(sim: Sim, device: number, body: string): void {
	const request = decodeWire(body) as Request
	const reply = handleRelay(sim.relay, request, sim.tick)
	const wire = encodeWire({ id: request.id, status: reply.status, body: reply.body })
	send(sim.net, sim.tick, device, "down", wire)
}

function receiveAt(sim: Sim, index: number, body: string): void {
	const device = sim.devices[index]
	if (device === undefined) return
	if (!device.online) {
		count(sim.net, "lost")
		return
	}
	const reply = decodeWire(body) as {
		readonly id: string
		readonly status: number
		readonly body: unknown
	}
	const outstanding = device.outstanding
	if (outstanding === undefined || outstanding.id !== reply.id) return
	device.outstanding = undefined
	const space = device.spaces.get(outstanding.space)
	if (space === undefined) return
	dispatchReply(sim, device, space, outstanding, reply)
}

/** A reply goes to the handler of its request: a push, a pull (or re-sign scan), a log entry or a history. */
function dispatchReply(
	sim: Sim,
	device: Device,
	space: DeviceSpace,
	outstanding: Outstanding,
	reply: Reply,
): void {
	if (outstanding.op === "push") {
		if (outstanding.purpose === "resign") finishResignPush(sim, device, reply, sim.tick)
		else finishPush(sim, space, outstanding, reply)
	} else if (outstanding.op === "pull") {
		finishPull(sim, device, space, outstanding, reply, sim.tick)
	} else if (outstanding.op === "log") {
		finishLog(sim, space, outstanding, reply)
	} else {
		finishHistory(sim, device, space, outstanding, reply, sim.tick)
	}
}
