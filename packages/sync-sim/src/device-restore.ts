import {
	decryptRecord,
	type FieldValue,
	receive,
	type RecordState,
	tick as nextClock,
	toHex,
} from "@trajectonomics/sync-core"
import { nowOf, type Device, type DeviceSpace, keyOf, type Outstanding } from "./device"
import { keysFor } from "./device-epoch"
import { send } from "./network"
import type { Reply } from "./relay"
import { accountOf, type Sim, tallyOf } from "./sim-types"
import { encodeWire, unb64 } from "./wire"

/** One stored version of a record, as the history answers it: the row's blind id, seq, epoch, ciphertext and ack tick. */
type Version = {
	readonly hex: string
	readonly blind: Uint8Array
	readonly seq: number
	readonly epoch: number
	readonly ciphertext: Uint8Array
	readonly ackTick: number
}

/** Sends a history request, which an owner or admin makes to restore a space to an earlier tick (ADR 0002, decision 4). */
export function startRestore(sim: Sim, device: Device, space: DeviceSpace, toTick: number, tick: number): void {
	const id = `${device.index}.${device.sequence}`
	device.sequence += 1
	const outstanding: Outstanding = {
		id,
		op: "history",
		space: space.index,
		sent: tick,
		keys: [],
		snapshot: new Map(),
		epoch: sim.epoch,
		toTick,
	}
	device.outstanding = outstanding
	const body = { id, op: "history", space: space.index, author: accountOf(sim, device).id }
	send(sim.net, tick, device.index, "up", encodeWire(body))
}

/**
 * The version of every record at the restore's tick is its row with the highest seq among those acked by
 * then. Each one that differs from the current row is restored: its fields are re-stamped and pushed with
 * `cause: restore` (ADR 0002, decision 4). A record created after the tick, or unchanged, is left alone.
 */
export function finishHistory(
	sim: Sim,
	device: Device,
	space: DeviceSpace,
	outstanding: Outstanding,
	reply: Reply,
	tick: number,
): void {
	if (reply.status !== 200 || outstanding.toTick === undefined) return
	const body = reply.body as { readonly rows: readonly WireVersion[]; readonly history: readonly WireVersion[] }
	const current = body.rows.map(versionOf)
	const stored = [...current, ...body.history.map(versionOf)]
	let restored = 0
	for (const row of current) {
		const best = bestAt(stored, row.hex, outstanding.toTick)
		if (best === undefined || best.seq === row.seq) continue
		if (restoreRecord(sim, device, space, row, best, tick)) restored += 1
	}
	if (restored > 0) tallyOf(sim, "restore")
}

type WireVersion = {
	readonly seq: number
	readonly blind_id: string
	readonly epoch: number
	readonly ciphertext: string
	readonly ack_tick: number
}

function versionOf(wire: WireVersion): Version {
	const blind = unb64(wire.blind_id)
	return {
		hex: toHex(blind),
		blind,
		seq: wire.seq,
		epoch: wire.epoch,
		ciphertext: unb64(wire.ciphertext),
		ackTick: wire.ack_tick,
	}
}

function bestAt(stored: readonly Version[], hex: string, toTick: number): Version | undefined {
	let best: Version | undefined
	for (const version of stored) {
		if (version.hex !== hex || version.ackTick > toTick) continue
		if (best === undefined || version.seq > best.seq) best = version
	}
	return best
}

/**
 * Restores one record: the device takes in every clock of the current row (skipping the record if a clock
 * is refused), merges that row in, then re-stamps each field of the version with a clock past every
 * current one, so the restore wins the merge. The result is dirty as a restore, based on the current seq.
 */
function restoreRecord(
	sim: Sim,
	device: Device,
	space: DeviceSpace,
	row: Version,
	best: Version,
	tick: number,
): boolean {
	const current = plainOf(sim, device, space, row)
	const version = plainOf(sim, device, space, best)
	if (current === undefined || version === undefined) return false
	let local = device.clock
	for (const field of Object.values(current.fields)) {
		const result = receive(local, field[1], nowOf(device, tick))
		if (!result.accepted) return false
		local = result.local
	}
	device.clock = local
	const key = keyOf(current.type, current.id)
	const known = space.records.get(key)
	const merged = known === undefined ? current : device.merge(known, current).state
	const fields: Record<string, FieldValue> = { ...merged.fields }
	for (const [name, [value]] of Object.entries(version.fields)) {
		const clock = nextClock(device.clock, nowOf(device, tick))
		device.clock = clock
		fields[name] = [value, clock]
	}
	const restored: RecordState = { type: merged.type, id: merged.id, fields }
	space.records.set(key, restored)
	space.dirty.set(key, true)
	space.baseSeq.set(key, row.seq)
	return true
}

function plainOf(sim: Sim, device: Device, space: DeviceSpace, version: Version): RecordState | undefined {
	const keys = keysFor(sim, device, space, version.epoch)
	if (keys === undefined) return undefined
	const plain = decryptRecord({
		...keys,
		epoch: version.epoch,
		blindId: version.blind,
		ciphertext: version.ciphertext,
	})
	return {
		type: plain.type,
		id: plain.id,
		fields: plain.fields as unknown as Record<string, FieldValue>,
	}
}
