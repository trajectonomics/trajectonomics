import { type LogEntry, validatePullResponse } from "@trajectonomics/sync-core"
import { PULL_LIMIT } from "./constants"
import type { Device, DeviceSpace, Outstanding } from "./device"
import { processPage } from "./device-apply"
import { logStateOf } from "./device-log"
import { send } from "./network"
import type { Reply } from "./relay"
import { accountOf, type Sim } from "./sim-types"
import { encodeWire } from "./wire"

/**
 * Sends a pull (ADR 0002, decision 5): the device's log length, so the relay sends the entries it lacks,
 * and its cursor, so it sends the changes after it. One request is in flight at a time.
 */
export function startPull(sim: Sim, device: Device, space: DeviceSpace, tick: number): void {
	const id = `${device.index}.${device.sequence}`
	device.sequence += 1
	const outstanding: Outstanding = {
		id,
		op: "pull",
		space: space.index,
		sent: tick,
		keys: [],
		snapshot: new Map(),
		epoch: sim.epoch,
	}
	device.outstanding = outstanding
	const body = {
		id,
		op: "pull",
		space: space.index,
		author: accountOf(sim, device).id,
		logAfter: space.log.length,
		pull: { cursor: space.cursor, limit: PULL_LIMIT },
	}
	send(sim.net, tick, device.index, "up", encodeWire(body))
}

/**
 * Takes a pull answer: appends the log and replays it, then runs the page through the checks. The cursor
 * advances with the page, and a page with `more` sends the next pull at once. A first pull never holds.
 */
export function finishPull(
	sim: Sim,
	device: Device,
	space: DeviceSpace,
	reply: Reply,
	tick: number,
	epoch: number,
): void {
	if (reply.status !== 200)
		throw new Error(`pull refused with ${reply.status}: ${JSON.stringify(reply.body)}`)
	const body = reply.body as { readonly log: readonly LogEntry[]; readonly page: unknown }
	const page = validatePullResponse(body.page)
	if (!page.ok) throw new Error(`pull page refused: ${page.code}`)
	space.log.push(...body.log)
	const state = logStateOf(sim, space)
	if (state === undefined) return
	processPage(sim, device, space, state, page.value.changes, space.cursor === 0, tick)
	space.cursor = page.value.cursor
	if (page.value.more) startPull(sim, device, space, tick)
	else space.cleanEpoch = epoch
}
