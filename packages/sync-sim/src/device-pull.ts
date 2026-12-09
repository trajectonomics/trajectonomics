import { type LogEntry, validatePullResponse } from "@trajectonomics/sync-core"
import { PULL_LIMIT } from "./constants"
import { processPage } from "./device-apply"
import { headNOf, logStateOf } from "./device-log"
import {
	appendLogEntries,
	checkRefusalExplained,
	evictIfRemoved,
	holdEnvelopesOf,
	refuseStaleLog,
	startLogRead,
} from "./device-logread"
import { sendRequest } from "./device-request"
import { noteKeyChanges } from "./device-resign"
import type { Device, DeviceSpace } from "./device-types"
import { unknownHead } from "./device-unknown-head"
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
 * Takes a pull answer. A page that names a log head this log lacks is dropped without moving the
 * cursor, and the log is read before the same cursor is pulled again. A 403 is a stale-log refusal:
 * the page is dropped and the log is read. Any other page runs through the checks, the cursor
 * advances with it, and a page with `more` sends the next pull at once.
 */
export function finishPull(
	sim: Sim,
	device: Device,
	space: DeviceSpace,
	reply: Reply,
	tick: number,
	epoch: number,
): void {
	if (reply.status === 403) {
		refuseStaleLog(sim, device, space)
		return
	}
	if (reply.status !== 200)
		throw new Error(`pull refused with ${reply.status}: ${JSON.stringify(reply.body)}`)
	const page = validatePullResponse(reply.body)
	if (!page.ok) throw new Error(`pull page refused: ${page.code}`)
	const unknown = page.value.changes.find((change) => headNOf(space, change.log_head) === -1)
	if (unknown !== undefined) {
		unknownHead(sim, device, space, unknown, tick)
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
 * Takes a log read's answer: appends each entry past the device's last one and holds the epochs of
 * the envelopes addressed to this device's account, then reads on while the relay has more, and sends
 * the pull once the log is whole. A key-change of this account in the entries read owes a re-sign.
 * A whole read whose head no longer lists this account evicts the copy instead of pulling. The
 * cursor is not moved by a log read. A completed read after a stale-log refusal that left the log
 * where it was throws: the refusal has no cause in the log.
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
	const body = reply.body as {
		readonly entries: readonly LogEntry[]
		readonly envelopes?: readonly { readonly recipient: string; readonly epoch: number }[]
		readonly more: boolean
	}
	const before = logStateOf(sim, space)
	const last = space.log.at(-1)?.n ?? -1
	appendLogEntries(space, body.entries)
	holdEnvelopesOf(sim, device, space, body.envelopes ?? [])
	noteKeyChanges(
		sim,
		device,
		space,
		body.entries.filter((entry) => entry.n > last),
		before,
	)
	space.needsLog = false
	if (body.more) {
		startLogRead(sim, device, space, tick)
		return
	}
	checkRefusalExplained(sim, space)
	if (evictIfRemoved(sim, device, space)) return
	startPull(sim, device, space, tick)
}
