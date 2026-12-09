import {
	decryptRecord,
	type FieldValue,
	tick as nextClock,
	type RecordState,
} from "@trajectonomics/sync-core"
import { BASE_MS, TICK_MS } from "./constants"
import { nowOf } from "./device"
import { isSync } from "./device-classify"
import { keysFor } from "./device-log"
import { selectKeptRows } from "./device-restore-select"
import type { HistoryRow, OwedRestore } from "./device-restore-types"
import type { Device, DeviceSpace } from "./device-types"
import { keyOf } from "./record-key"
import type { Sim } from "./sim-types"
import { unb64 } from "./wire"

/** The relay's clock at a tick: the shared tick with no drift, which is how received times are stamped. */
export function toMsOf(tick: number): number {
	return BASE_MS + tick * TICK_MS
}

/**
 * The re-stamp of an owed restore, run synchronously once the history is read and the pull is clean:
 * each kept row's version at `toTick` (skipping `sync.*`) is laid over the local record with fresh
 * clocks and marked dirty as a restore, so the ordinary push sends it with `cause: "restore"`. The
 * owed restore ends here; the report of the re-stamped states is left for the checker to take.
 */
export function finishRestore(
	sim: Sim,
	device: Device,
	space: DeviceSpace,
	owed: OwedRestore,
): void {
	const records: RecordState[] = []
	const kept = selectKeptRows(owed.rows, toMsOf(owed.toTick))
	for (const row of kept) {
		const version = decryptRow(sim, space, row)
		if (isSync(version)) continue
		records.push(restampOne(device, space, version, sim.tick))
	}
	// A blind id with no kept row was never replaced after `toTick` (or was created after it, which the
	// re-stamp then simply re-asserts): its pulled current version is the one at `toTick`.
	const keptBlinds = new Set(kept.map((row) => row.blind_id))
	for (const [blind, version] of owed.pulled) {
		if (keptBlinds.has(blind) || isSync(version)) continue
		records.push(restampOne(device, space, version, sim.tick))
	}
	space.restore = undefined
	device.restoredReports.push({ space: space.index, toTick: owed.toTick, records })
}

/** A history row decrypted with the device's keys for the row's epoch. */
function decryptRow(sim: Sim, space: DeviceSpace, row: HistoryRow): RecordState {
	const keys = keysFor(sim, space.index, row.epoch)
	const plain = decryptRecord({
		...keys,
		epoch: row.epoch,
		blindId: unb64(row.blind_id),
		ciphertext: unb64(row.ciphertext),
	})
	return {
		type: plain.type,
		id: plain.id,
		fields: plain.fields as unknown as Record<string, FieldValue>,
	}
}

/**
 * The version at `toTick` over the local record: every field it carries gets its value with a fresh
 * clock, a `deleted` it lacks becomes `false` with a fresh clock too, and every other local field
 * stays as it is.
 */
function restampOne(
	device: Device,
	space: DeviceSpace,
	version: RecordState,
	tickNow: number,
): RecordState {
	const key = keyOf(version.type, version.id)
	const fields: Record<string, FieldValue> = { ...(space.records.get(key)?.fields ?? {}) }
	for (const [name, field] of Object.entries(version.fields)) {
		fields[name] = fresh(device, tickNow, field[0])
	}
	if (version.fields["deleted"] === undefined) fields["deleted"] = fresh(device, tickNow, false)
	const restamped: RecordState = { type: version.type, id: version.id, fields }
	space.records.set(key, restamped)
	space.dirty.set(key, true)
	return restamped
}

function fresh(device: Device, tickNow: number, value: FieldValue[0]): FieldValue {
	const clock = nextClock(device.clock, nowOf(device, tickNow))
	device.clock = clock
	return [value, clock]
}
