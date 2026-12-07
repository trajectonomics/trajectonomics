import {
	canonicalize,
	decryptRecord,
	type FieldValue,
	type JsonValue,
	type PullResponse,
	type PulledChange,
	type RecordState,
} from "@trajectonomics/sync-core"
import { encodeChange } from "./device-seal"
import { keysFor } from "./device-epoch"
import { headNOf, logStateOf } from "./device-log"
import { startPull } from "./device-pull"
import type { Device, DeviceSpace } from "./device-types"
import { keyOf } from "./device-types"
import { signerOf } from "./device-signer"
import { send } from "./network"
import type { Reply } from "./relay"
import { pendingResign } from "./resign-pending"
import { accountOf, addFailure, type Sim } from "./sim-types"
import { encodeWire } from "./wire"

type Candidate = { readonly key: string; readonly seq: number; readonly record: RecordState }

/** How many scans a 409 sends a re-sign back to before it gives up (ADR 0002, decision 4). */
const MAX_RESCANS = 3

/** Starts the next re-sign this device owes, one at a time, after a successful pull (ADR 0002, decision 4). */
export function startResignIfPending(sim: Sim, device: Device, tick: number): void {
	if (device.resign !== undefined || device.outstanding !== undefined) return
	const pending = pendingResign(sim, device)
	if (pending === undefined) return
	device.resign = {
		space: pending.space,
		entry: pending.entry,
		target: pending.target,
		cursor: 0,
		more: false,
		pushed: false,
		attempts: 0,
	}
	driveResign(sim, device, tick)
}

/** Sends the next request of the scan: the pull from the cursor, when nothing is in flight. */
export function driveResign(sim: Sim, device: Device, tick: number): void {
	const resign = device.resign
	if (resign === undefined || device.outstanding !== undefined) return
	const space = device.spaces.get(resign.space)
	if (space === undefined) {
		endResign(sim, device, tick)
		return
	}
	startPull(sim, device, space, tick, resign.cursor)
}

/**
 * One page of the re-sign scan. The page's rows by the target, signed before the entry, are re-signed
 * as they are: no merge, no clock change (ADR 0002, decision 4). A page with nothing to re-sign moves on.
 */
export function finishResignPage(
	sim: Sim,
	device: Device,
	space: DeviceSpace,
	page: PullResponse,
	tick: number,
): void {
	const resign = device.resign
	if (resign === undefined || resign.space !== space.index) return
	resign.cursor = page.cursor
	resign.more = page.more
	const candidates = candidatesOf(sim, device, space, resign.target, resign.entry, page.changes)
	if (candidates.length === 0) {
		continueScan(sim, device, tick)
		return
	}
	resign.pushed = true
	if (!sendResign(sim, device, space, resign.entry, candidates, tick)) endResign(sim, device, tick)
}

/** The rows a scan re-signs: by the target, with a log head older than the entry, decrypted with the keys the device holds. */
function candidatesOf(
	sim: Sim,
	device: Device,
	space: DeviceSpace,
	target: string,
	entry: number,
	changes: readonly PulledChange[],
): Candidate[] {
	const found: Candidate[] = []
	for (const change of changes) {
		if (change.author !== target) continue
		const headN = headNOf(space, change.log_head)
		if (headN < 0 || headN >= entry) continue
		const keys = keysFor(sim, device, space, change.epoch)
		if (keys === undefined) continue
		const plain = decryptRecord({
			...keys,
			epoch: change.epoch,
			blindId: change.blind_id,
			ciphertext: change.ciphertext,
		})
		const record: RecordState = {
			type: plain.type,
			id: plain.id,
			fields: plain.fields as unknown as Record<string, FieldValue>,
		}
		found.push({ key: keyOf(plain.type, plain.id), seq: change.seq, record })
	}
	return found
}

/** Sends one batch of re-signed changes: each at the current epoch, with this device's key and the entry as its cause. */
function sendResign(
	sim: Sim,
	device: Device,
	space: DeviceSpace,
	entry: number,
	candidates: readonly Candidate[],
	tick: number,
): boolean {
	const state = logStateOf(sim, space)
	const signer = state === undefined ? undefined : signerOf(sim, device, state)
	if (state === undefined || signer === undefined) return false
	const changes: Record<string, unknown>[] = []
	for (const candidate of candidates) {
		const content = canonicalize(candidate.record.fields as unknown as JsonValue)
		const wire = encodeChange(sim, {
			device,
			space,
			state,
			signer,
			key: candidate.key,
			record: candidate.record,
			content,
			cause: entry,
			baseSeq: candidate.seq,
			cached: false,
		})
		if (wire === undefined) return false
		changes.push(wire)
	}
	const id = `${device.index}.${device.sequence}`
	device.sequence += 1
	device.outstanding = {
		id,
		op: "push",
		purpose: "resign",
		space: space.index,
		sent: tick,
		keys: [],
		snapshot: new Map(),
		epoch: sim.epoch,
	}
	const body = {
		id,
		op: "push",
		space: space.index,
		author: accountOf(sim, device).id,
		push: { changes },
	}
	send(sim.net, tick, device.index, "up", encodeWire(body))
	return true
}

/** The answer to a re-sign batch: a 200 moves on, and a 409 scans again (at most three times per entry). */
export function finishResignPush(sim: Sim, device: Device, reply: Reply, tick: number): void {
	const resign = device.resign
	if (resign === undefined) return
	if (reply.status === 200) {
		sim.epoch += 1
		continueScan(sim, device, tick)
		return
	}
	if (reply.status === 409 && resign.attempts < MAX_RESCANS) {
		resign.attempts += 1
		restartScan(resign)
		driveResign(sim, device, tick)
		return
	}
	if (reply.status === 409) {
		addFailure(sim, "resign-stalled", `device ${device.index}: entry ${resign.entry} after ${MAX_RESCANS} scans`)
	} else if (reply.status !== 403) {
		addFailure(sim, "resign-refused", `device ${device.index}: ${reply.status} ${JSON.stringify(reply.body)}`)
	}
	endResign(sim, device, tick)
}

/** Moves the scan on: the next page, or a fresh scan when the last one re-signed something, or the end. */
function continueScan(sim: Sim, device: Device, tick: number): void {
	const resign = device.resign
	if (resign === undefined) return
	if (resign.more) {
		driveResign(sim, device, tick)
	} else if (resign.pushed) {
		restartScan(resign)
		driveResign(sim, device, tick)
	} else {
		endResign(sim, device, tick)
	}
}

function restartScan(resign: { cursor: number; more: boolean; pushed: boolean }): void {
	resign.cursor = 0
	resign.more = false
	resign.pushed = false
}

/** A scan that finds nothing to re-sign is done: the entry is recorded, and the next one starts. */
function endResign(sim: Sim, device: Device, tick: number): void {
	const resign = device.resign
	if (resign === undefined) return
	device.spaces.get(resign.space)?.resignDone.add(resign.entry)
	device.resign = undefined
	startResignIfPending(sim, device, tick)
}
