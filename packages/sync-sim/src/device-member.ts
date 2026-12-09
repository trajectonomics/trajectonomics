import type { Envelope } from "@trajectonomics/sync-core"
import { emptySpace } from "./device"
import { logStateOf } from "./device-log"
import { sendRequest } from "./device-request"
import { noteKeyChanges } from "./device-resign"
import { oweForAppend } from "./device-resign-owe"
import type { Device, DeviceSpace, Outstanding } from "./device-types"
import type { EventOf } from "./events"
import { buildMemberEntry } from "./member-entry"
import type { Reply } from "./relay"
import { accountOf, type Sim } from "./sim-types"
import { b64 } from "./wire"

/**
 * A device's membership act (a `member` event): it builds the entry from its head and appends it
 * through the relay (`POST …/log`). Offline, busy, owing a restore, holding no copy, or with a
 * refused plan, it ignores the event.
 */
export function memberOf(sim: Sim, device: Device, event: EventOf<"member">): boolean {
	const copy = device.spaces.get(event.space)
	if (copy === undefined || !device.online || device.outstanding !== undefined) return false
	if (copy.restore !== undefined) return false
	const built = buildMemberEntry(sim, device, copy, event)
	if (built === undefined) return false
	sendRequest(sim, device, copy, sim.tick, {
		op: "append",
		method: "POST",
		path: "log",
		query: {},
		body: { entry: built.entry, envelopes: built.envelopes.map(wireEnvelope) },
		keys: [],
		snapshot: new Map(),
		entry: built.entry,
		envelopes: built.envelopes,
	})
	return true
}

/** An envelope in the wire's form, as `relay-setup.ts` sends them: its sealed bytes in base64url. */
function wireEnvelope(envelope: Envelope): Record<string, unknown> {
	return {
		recipient: envelope.recipient,
		epoch: envelope.epoch,
		sealed: b64(envelope.sealed),
	}
}

/**
 * The answer to an append. A 200 joins the entry to the device's log, holds the epochs of the
 * envelopes addressed to its own account, and owes the re-sign the entry calls for. A 409
 * (`not-head`) drops the event and sets `needsLog`, counted as `membersLost`. Any other status
 * throws. An accepted append moves the run's epoch, so every device pulls again: a removed
 * member's pull is refused, and its log read evicts it.
 */
export function finishAppend(
	sim: Sim,
	device: Device,
	space: DeviceSpace,
	outstanding: Outstanding,
	reply: Reply,
): void {
	if (reply.status === 409) {
		space.needsLog = true
		sim.membersLost += 1
		return
	}
	if (reply.status !== 200) {
		throw new Error(`append refused with ${reply.status}: ${JSON.stringify(reply.body)}`)
	}
	const entry = outstanding.entry
	if (entry === undefined) throw new Error("an append was answered without its entry")
	const before = logStateOf(sim, space)
	space.log.push(entry)
	const mine = accountOf(sim, device).id
	for (const envelope of outstanding.envelopes ?? []) {
		if (envelope.recipient === mine) space.epochs.add(envelope.epoch)
	}
	if (before !== undefined) oweForAppend(space, entry, before)
	noteKeyChanges(sim, device, space, [entry], before)
	sim.epoch += 1
}

/**
 * Joining a space, as `GET /v1/me` would leave it: an empty copy (no log, cursor 0), whose first
 * sync reads the log and whose first pull is a first pull. A copy already held is left as it is.
 */
export function joinOf(sim: Sim, device: Device, space: number): void {
	if (device.spaces.has(space)) return
	const spec = sim.world.spaces[space]
	if (spec === undefined) return
	device.spaces.set(space, emptySpace(space, spec.spaceId))
}
