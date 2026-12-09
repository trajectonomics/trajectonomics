import type { LogEntry } from "@trajectonomics/sync-core"
import { logStateOf } from "./device-log"
import { sendRequest } from "./device-request"
import type { Device, DeviceSpace } from "./device-types"
import { roleIn } from "./roles"
import { accountOf, addFailure, type Sim } from "./sim-types"

/**
 * Sends a log read (relay ADR 0001, decision 4): the entries after the device's last one, or every
 * entry when it has none, with the envelopes addressed to this device's account among them.
 */
export function startLogRead(sim: Sim, device: Device, space: DeviceSpace, tick: number): void {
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
 * A stale-log refusal's answer: the request wrote nothing, so the records stay dirty, the clean
 * pull is dropped, and the log is read after the device's last entry before anything else. The
 * length the log had when refused is kept (`refusedAt`), so a completed read that added nothing
 * is unexplained.
 */
export function refuseStaleLog(sim: Sim, device: Device, space: DeviceSpace): void {
	space.cleanEpoch = undefined
	space.needsLog = true
	space.refusedAt = space.log.length
	space.refusedHead = undefined
	startLogRead(sim, device, space, sim.tick)
}

/**
 * A completed log read whose head no longer lists the device's account evicts the copy: whatever
 * started the read (a 403 refusal, an unknown head, a first sync), the device is no longer a
 * member at that head, so it drops the space whole. True when it evicted.
 */
export function evictIfRemoved(sim: Sim, device: Device, space: DeviceSpace): boolean {
	if (space.log.length === 0) return false
	const state = logStateOf(sim, space)
	if (state === undefined) return false
	if (roleIn(state, accountOf(sim, device).id) !== undefined) return false
	const wrapper = sim.devices[device.index]
	if (wrapper === undefined) return false
	sim.evicted(wrapper, space.index)
	return true
}

/** Appends each entry past the copy's last one. The cursor is not moved by a log read. */
export function appendLogEntries(space: DeviceSpace, entries: readonly LogEntry[]): void {
	let last = space.log.at(-1)?.n ?? -1
	for (const entry of entries) {
		if (entry.n <= last) continue
		space.log.push(entry)
		last = entry.n
	}
}

/** Holds the epochs of the envelopes a log read carried for this device's own account. */
export function holdEnvelopesOf(
	sim: Sim,
	device: Device,
	space: DeviceSpace,
	envelopes: readonly { readonly recipient: string; readonly epoch: number }[],
): void {
	const mine = accountOf(sim, device).id
	for (const envelope of envelopes) {
		if (envelope.recipient === mine) space.epochs.add(envelope.epoch)
	}
}

/**
 * After the read that follows a refusal or an unknown-head page completes, the log must have
 * grown. A stale-log refusal it leaves unexplained throws; an unknown head it leaves unknown is
 * `unknown-head`, and the head is dropped without reading the log for it again.
 */
export function checkRefusalExplained(sim: Sim, space: DeviceSpace): void {
	if (space.refusedAt === undefined) return
	const refusedAt = space.refusedAt
	const head = space.refusedHead
	space.refusedAt = undefined
	space.refusedHead = undefined
	if (space.log.length > refusedAt) return
	if (head !== undefined) {
		space.deadHead = head
		addFailure(
			sim,
			"unknown-head",
			`space ${space.index}: the change names a head the relay's log lacks`,
		)
		return
	}
	throw new Error(
		`space ${space.index}: a refused request at log ${refusedAt} is unexplained by the log`,
	)
}
