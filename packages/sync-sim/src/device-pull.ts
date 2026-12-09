import { type LogEntry, validatePullResponse } from "@trajectonomics/sync-core"
import { PULL_LIMIT } from "./constants"
import { processPage } from "./device-apply"
import { headNOf, logStateOf } from "./device-log"
import { sendRequest } from "./device-request"
import type { Device, DeviceSpace } from "./device-types"
import type { Reply } from "./relay"
import type { Sim } from "./sim-types"

/**
 * Sends a pull (ADR 0002, decision 5) from the device's cursor. A device with no log yet, or one whose
 * last page named a head it lacks, reads the log first (ADR 0004). One request is in flight at a time.
 */
export function startPull(sim: Sim, device: Device, space: DeviceSpace, tick: number): void {
	if (space.log.length === 0 || space.needsLog) {
		startLogRead(sim, device, space, tick)
		return
	}
	sendRequest(sim, device, space, tick, {
		op: "pull",
		method: "POST",
		path: "pull",
		query: {},
		body: { cursor: space.cursor, limit: PULL_LIMIT },
		keys: [],
		snapshot: new Map(),
	})
}

/**
 * Sends a log read (relay ADR 0001, decision 4): the entries after the device's last one, or every
 * entry when it has none. The envelopes it would carry are not read: the devices take keys from the world.
 */
function startLogRead(sim: Sim, device: Device, space: DeviceSpace, tick: number): void {
	const last = space.log.at(-1)
	sendRequest(sim, device, space, tick, {
		op: "log",
		method: "GET",
		path: "log",
		query: last === undefined ? {} : { after: String(last.n) },
		keys: [],
		snapshot: new Map(),
	})
}

/**
 * Takes a pull answer. A page that names a log head this log lacks is dropped without moving the
 * cursor, and the log is read before the same cursor is pulled again. Any other page runs through the
 * checks, the cursor advances with it, and a page with `more` sends the next pull at once.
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
	const page = validatePullResponse(reply.body)
	if (!page.ok) throw new Error(`pull page refused: ${page.code}`)
	if (page.value.changes.some((change) => headNOf(space, change.log_head) === -1)) {
		space.needsLog = true
		startLogRead(sim, device, space, tick)
		return
	}
	const state = logStateOf(sim, space)
	if (state === undefined) return
	processPage(sim, device, space, state, page.value.changes, space.cursor === 0, tick)
	space.cursor = page.value.cursor
	if (page.value.more) startPull(sim, device, space, tick)
	else space.cleanEpoch = epoch
}

/**
 * Takes a log read's answer: appends each entry past the device's last one, then reads on while the
 * relay has more, and sends the pull once the log is whole. The cursor is not moved by a log read.
 */
export function finishLogRead(
	sim: Sim,
	device: Device,
	space: DeviceSpace,
	reply: Reply,
	tick: number,
): void {
	if (reply.status !== 200)
		throw new Error(`log read refused with ${reply.status}: ${JSON.stringify(reply.body)}`)
	const body = reply.body as { readonly entries: readonly LogEntry[]; readonly more: boolean }
	let last = space.log.at(-1)?.n ?? -1
	for (const entry of body.entries) {
		if (entry.n <= last) continue
		space.log.push(entry)
		last = entry.n
	}
	space.needsLog = false
	if (body.more) startLogRead(sim, device, space, tick)
	else startPull(sim, device, space, tick)
}
