import {
	type FieldValue,
	type JsonValue,
	tick as nextClock,
	type RecordState,
} from "@trajectonomics/sync-core"
import type { Device, DeviceSpace, HeldChange, HeldPull } from "./device"
import { nowOf } from "./device"
import { applyOne } from "./device-apply"
import { logStateOf } from "./device-log"
import { administers, roleIn, writes } from "./roles"
import { accountOf, type Sim } from "./sim-types"

/** The record of one hold, one per author per page (ADR 0008: every hold is reported). */
export type Report = {
	readonly tick: number
	readonly space: number
	readonly author: string
	readonly count: number
}

/**
 * The person's answer to the oldest held pull on a device (ADR 0002, decision 4). An approve takes
 * the held changes in `seq` order against the log the device holds now: a change whose author still
 * writes at that head is applied, and any other is refused (`not-a-writer`, counted) and neither
 * applied nor re-stamped. A deny re-stamps the device's own version of each record with fresh
 * clocks, so it beats the held one, and marks it dirty to push. A restore is marked only for an
 * owner or admin: anyone else's push goes without a cause. A reader cannot push, so a reader's
 * answer is always an approve, and it re-checks authors like any other.
 */
export function decide(sim: Sim, device: Device, approve: boolean, tickNow: number): boolean {
	const found = oldestHeld(device)
	if (found === undefined) return false
	const [space, pull] = found
	space.held.splice(space.held.indexOf(pull), 1)
	const state = logStateOf(sim, space)
	const role = state === undefined ? undefined : roleIn(state, accountOf(sim, device).id)
	if (approve || !writes(role)) {
		approveInOrder(sim, device, space, pull)
		return true
	}
	for (const change of pull.changes) denyOne(device, space, change, tickNow, administers(role))
	return true
}

/** An approve's `seq`-order pass: apply each change whose author writes at the current head, refuse the rest. */
function approveInOrder(sim: Sim, device: Device, space: DeviceSpace, pull: HeldPull): void {
	const state = logStateOf(sim, space)
	const ordered = [...pull.changes].sort((a, b) => a.seq - b.seq)
	for (const change of ordered) {
		const role = state === undefined ? undefined : roleIn(state, change.author)
		if (writes(role)) applyOne(device, space, change)
		else sim.approveRefused += 1
	}
}

function oldestHeld(device: Device): [DeviceSpace, HeldPull] | undefined {
	let best: [DeviceSpace, HeldPull] | undefined
	for (const space of [...device.spaces.values()].sort((a, b) => a.index - b.index)) {
		for (const pull of space.held) {
			if (best === undefined || pull.tick < best[1].tick) best = [space, pull]
		}
	}
	return best
}

function denyOne(
	device: Device,
	space: DeviceSpace,
	change: HeldChange,
	tickNow: number,
	restore: boolean,
): void {
	const local = space.records.get(change.key)
	if (local === undefined) return
	const fields: Record<string, FieldValue> = {}
	for (const name of new Set([
		...Object.keys(local.fields),
		...Object.keys(change.incoming.fields),
	])) {
		const value = restampedValue(name, local, change.incoming)
		const clock = nextClock(device.clock, nowOf(device, tickNow))
		device.clock = clock
		fields[name] = [value, clock]
	}
	const restamped: RecordState = { type: local.type, id: local.id, fields }
	space.records.set(change.key, restamped)
	space.dirty.set(change.key, restore)
	space.baseSeq.set(change.key, Math.max(space.baseSeq.get(change.key) ?? 0, change.seq))
}

/**
 * The value a denied version keeps for a field: the device's own when it holds one. A field only the held
 * change carries keeps that change's value, so no data is lost, except `deleted`, where an absent field is
 * a live record: the denied deletion is then not re-asserted.
 */
function restampedValue(name: string, local: RecordState, incoming: RecordState): JsonValue {
	const own = local.fields[name]
	if (own !== undefined) return own[0]
	if (name === "deleted") return false
	return incoming.fields[name]?.[0] ?? false
}
