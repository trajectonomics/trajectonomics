import { b64 } from "./wire"
import { send } from "./network"
import type { Reply } from "./relay"
import type { Device, DeviceSpace, Outstanding } from "./device-types"
import type { Built } from "./member-entry"
import { accountOf, tallyOf, type Sim } from "./sim-types"
import { encodeWire } from "./wire"

/** Sends one membership entry with its envelopes to the relay (ADR 0004: `POST …/log`). */
export function startLog(sim: Sim, device: Device, space: DeviceSpace, built: Built, tick: number): void {
	const id = `${device.index}.${device.sequence}`
	device.sequence += 1
	device.outstanding = {
		id,
		op: "log",
		space: space.index,
		sent: tick,
		keys: [],
		snapshot: new Map(),
		epoch: sim.epoch,
		entry: built.entry,
	}
	const envelopes = built.envelopes.map((envelope) => ({
		recipient: envelope.recipient,
		epoch: envelope.epoch,
		sealed: b64(envelope.sealed),
	}))
	const body = {
		id,
		op: "log",
		space: space.index,
		author: accountOf(sim, device).id,
		log: { entry: built.entry, envelopes },
	}
	send(sim.net, tick, device.index, "up", encodeWire(body))
}

/**
 * The relay's answer to a membership entry. A 200 appends the entry to the device's log, which the
 * writer's own device has at its head. A refusal (a conflict, or an entry the log does not allow) drops
 * it: the person decides again, and nothing is retried (ADR 0004).
 */
export function finishLog(sim: Sim, space: DeviceSpace, outstanding: Outstanding, reply: Reply): void {
	const entry = outstanding.entry
	if (reply.status !== 200 || entry === undefined || entry.n !== space.log.length) return
	space.log.push(entry)
	sim.epoch += 1
	tallyOf(sim, `member:${entry.kind}`)
}
