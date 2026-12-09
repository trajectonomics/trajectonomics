import { count, due, send } from "./network"
import type { Reply, Request } from "./relay"
import { handleRelay } from "./relay-answer"
import type { SimDevice } from "./seam"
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
		device.retry(sim)
	}
}

/** A crashed device comes back on its tick, and a request older than the timeout is dropped. */
function restartOrTimeOut(sim: Sim, device: SimDevice): void {
	if (device.restartAt === sim.tick) {
		device.online = true
		device.restartAt = undefined
	}
	device.expire(sim)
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
	device.receive(sim, decodeWire(body) as Reply)
}
