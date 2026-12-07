import { type LogEntry, validatePullResponse } from "@trajectonomics/sync-core"
import { PULL_LIMIT } from "./constants"
import { processPage } from "./device-apply"
import { logStateOf } from "./device-log"
import { finishResignPage, startResignIfPending } from "./device-resign"
import type { Device, DeviceSpace, Outstanding } from "./device-types"
import { send } from "./network"
import type { Reply } from "./relay"
import { accountOf, type Sim } from "./sim-types"
import { encodeWire } from "./wire"

/**
 * Sends a pull (ADR 0002, decision 5): the device's log length, so the relay sends the entries it lacks,
 * and its cursor, so it sends the changes after it. An evicted space asks from 0 (its first pull after a
 * rejoin). A re-sign scan is a pull with `scan` set to the cursor it reads from (ADR 0002, decision 4).
 */
export function startPull(
	sim: Sim,
	device: Device,
	space: DeviceSpace,
	tick: number,
	scan?: number,
): void {
	const from = scan ?? (space.evicted ? 0 : space.cursor)
	const id = `${device.index}.${device.sequence}`
	device.sequence += 1
	const outstanding: Outstanding = {
		id,
		op: "pull",
		...(scan === undefined ? {} : { purpose: "resign" as const }),
		space: space.index,
		sent: tick,
		keys: [],
		snapshot: new Map(),
		epoch: sim.epoch,
		from,
	}
	device.outstanding = outstanding
	const body = {
		id,
		op: "pull",
		space: space.index,
		author: accountOf(sim, device).id,
		logAfter: space.log.length,
		pull: { cursor: from, limit: PULL_LIMIT },
	}
	send(sim.net, tick, device.index, "up", encodeWire(body))
}

/**
 * Takes a pull answer: appends the log and replays it, then runs the page through the checks. The cursor
 * advances with the page, and a page with `more` sends the next pull at once. The first pull after a
 * rejoin, and a pull from 0, holds nothing. A refusal for membership marks the space evicted (ADR 0004).
 */
export function finishPull(
	sim: Sim,
	device: Device,
	space: DeviceSpace,
	outstanding: Outstanding,
	reply: Reply,
	tick: number,
): void {
	if (reply.status === 403) {
		space.evicted = true
		if (device.resign?.space === space.index) device.resign = undefined
		return
	}
	if (reply.status !== 200)
		throw new Error(`pull refused with ${reply.status}: ${JSON.stringify(reply.body)}`)
	const body = reply.body as { readonly log: readonly LogEntry[]; readonly page: unknown }
	const page = validatePullResponse(body.page)
	if (!page.ok) throw new Error(`pull page refused: ${page.code}`)
	space.log.push(...body.log)
	const state = logStateOf(sim, space)
	if (state === undefined) return
	if (outstanding.purpose === "resign") {
		finishResignPage(sim, device, space, page.value, tick)
		return
	}
	if (space.evicted) {
		space.evicted = false
		space.rejoined = true
	}
	processPage(sim, device, space, state, page.value.changes, outstanding.from === 0 || space.rejoined, tick)
	space.cursor = page.value.cursor
	if (page.value.more) {
		startPull(sim, device, space, tick)
	} else {
		space.rejoined = false
		space.cleanEpoch = outstanding.epoch
		startResignIfPending(sim, device, tick)
	}
}
