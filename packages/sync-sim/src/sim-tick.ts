import { TIMEOUT_TICKS } from "./constants"
import { retryQuarantine } from "./device-apply"
import { noteGeneration } from "./device-generation"
import { finishLogRead, finishPull } from "./device-pull"
import { finishPush } from "./device-push"
import type { Device } from "./device-types"
import { count, due, send } from "./network"
import type { Reply, Request } from "./relay"
import { handleRelay } from "./relay-answer"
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
	const reply = handleRelay(sim.relay, decodeWire(body) as Request, sim.tick)
	send(sim.net, sim.tick, device, "down", encodeWire(reply))
}

function receiveAt(sim: Sim, index: number, body: string): void {
	const device = sim.devices[index]
	if (device === undefined) return
	if (!device.online) {
		count(sim.net, "lost")
		return
	}
	const reply = decodeWire(body) as Reply
	const outstanding = device.outstanding
	if (outstanding === undefined || outstanding.id !== reply.id) return
	device.outstanding = undefined
	const space = device.spaces.get(outstanding.space)
	if (space === undefined) return
	noteGeneration(sim, space, reply.generation)
	if (outstanding.op === "push") finishPush(sim, space, outstanding, reply)
	else if (outstanding.op === "log") finishLogRead(sim, device, space, reply, sim.tick)
	else finishPull(sim, device, space, reply, sim.tick, outstanding.epoch)
}
