import { refuseStaleLog, startLogRead } from "./device-logread"
import { startPull } from "./device-pull"
import { sendRequest } from "./device-request"
import { finishRestore, toMsOf } from "./device-restore-restamp"
import type { HistoryRow, OwedRestore, RestoredReport } from "./device-restore-types"
import type { Device, DeviceSpace } from "./device-types"
import type { Reply } from "./relay"
import type { Sim } from "./sim-types"

/**
 * Takes an owner restore in a space: true when the device holds the space and owes no restore there,
 * and the restore is stepped at once (a request already in flight steps it when its answer lands).
 */
export function restoreOf(sim: Sim, device: Device, space: number, toTick: number): boolean {
	const copy = device.spaces.get(space)
	if (copy === undefined || copy.restore !== undefined) return false
	copy.restore = { toTick, phase: "history", rows: [], cursor: 0 }
	stepRestore(sim, device, copy)
	return true
}

/** The reports of the restores this device has finished, clearing them as it hands them over. */
export function takeRestoredReports(device: Device): readonly RestoredReport[] {
	const reports = device.restoredReports
	device.restoredReports = []
	return reports
}

/**
 * One step of an owed restore, when the device is online and nothing is in flight: read the next
 * history page, pull, or (once no quarantined change waits) re-stamp. Any other state is a no-op,
 * left for the next answer, event or settle act.
 */
export function stepRestore(sim: Sim, device: Device, space: DeviceSpace): void {
	const owed = space.restore
	if (owed === undefined || !device.online || device.outstanding !== undefined) return
	if (space.needsLog) {
		startLogRead(sim, device, space, sim.tick)
		return
	}
	if (owed.phase === "history") startHistory(sim, device, space, owed)
	else if (owed.phase === "pull") startPull(sim, device, space, sim.tick)
	else if (space.quarantine.length === 0) finishRestore(sim, device, space, owed)
}

/** Sends one history read: the rows replaced after `toTick`, from the cursor the last page left. */
function startHistory(sim: Sim, device: Device, space: DeviceSpace, owed: OwedRestore): void {
	sendRequest(sim, device, space, sim.tick, {
		op: "history",
		method: "POST",
		path: "history",
		query: {},
		body: { since: toMsOf(owed.toTick), cursor: owed.cursor },
		keys: [],
		snapshot: new Map(),
	})
}

/**
 * Takes a history answer: keeps its rows and cursor, and moves to the pull when the relay has no
 * more. The next step is sent by the caller, as every answer sends the next restore request at once.
 * A 403 is a stale-log refusal: the owed restore survives and resumes after the log read. Any other
 * status but 200 throws, so a real refusal shows as an exception.
 */
export function finishHistory(sim: Sim, device: Device, space: DeviceSpace, reply: Reply): void {
	if (reply.status === 403) {
		refuseStaleLog(sim, device, space)
		return
	}
	if (reply.status !== 200) {
		throw new Error(`history refused with ${reply.status}: ${JSON.stringify(reply.body)}`)
	}
	const owed = space.restore
	if (owed === undefined) return
	const body = reply.body as {
		readonly changes?: readonly HistoryRow[]
		readonly cursor?: number
		readonly more?: boolean
	}
	owed.rows.push(...(body.changes ?? []))
	owed.cursor = body.cursor ?? owed.cursor
	if (!body.more) owed.phase = "pull"
}
