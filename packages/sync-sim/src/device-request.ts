import type { Envelope, LogEntry } from "@trajectonomics/sync-core"
import type { Device, DeviceSpace, Outstanding } from "./device-types"
import { send } from "./network"
import type { Request } from "./relay"
import { accountOf, type Sim } from "./sim-types"
import { encodeWire } from "./wire"

/** One call a device makes: its op, its method and path under the space, its query and body, and the keys it sends. */
export type Call = {
	readonly op: Outstanding["op"]
	readonly method: "GET" | "POST"
	readonly path: "push" | "pull" | "log" | "history"
	readonly query: Readonly<Record<string, string>>
	readonly body?: unknown
	readonly keys: readonly string[]
	readonly snapshot: ReadonlyMap<string, string>
	/** The entry and envelopes an `append` sends, kept for the answer that accepts them. */
	readonly entry?: LogEntry
	readonly envelopes?: readonly Envelope[]
}

/**
 * Sends one request of a device (ADR 0002): numbered by the device, recorded as its one request in
 * flight, and put on the network as the relay's message `{id, author, method, path, query, body}`.
 */
export function sendRequest(
	sim: Sim,
	device: Device,
	space: DeviceSpace,
	tick: number,
	call: Call,
): void {
	const id = `${device.index}.${device.sequence}`
	device.sequence += 1
	device.outstanding = {
		id,
		op: call.op,
		space: space.index,
		sent: tick,
		keys: call.keys,
		snapshot: call.snapshot,
		epoch: sim.epoch,
		...(call.entry === undefined ? {} : { entry: call.entry }),
		...(call.envelopes === undefined ? {} : { envelopes: call.envelopes }),
	}
	const message: Request = {
		id,
		author: accountOf(sim, device).id,
		method: call.method,
		path: `/v1/spaces/${space.spaceId}/${call.path}`,
		query: call.query,
		body: call.body,
	}
	send(sim.net, tick, device.index, "up", encodeWire(message))
}
