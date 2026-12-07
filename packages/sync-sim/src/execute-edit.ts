import { type JsonValue, parseClock } from "@trajectonomics/sync-core"
import type { Device, DeviceSpace } from "./device"
import { editLocal } from "./device-edit"
import { keyOf } from "./device-types"
import type { Edit, EventOf } from "./events"
import { writerIn } from "./generate-events"
import type { Sim } from "./sim-types"
import { targetOf } from "./target"

export function executeEdit(sim: Sim, event: EventOf<"edit">): void {
	const target = targetOf(sim, event.device, event.space)
	if (target === undefined) return
	applyEdit(target.device, target.space, sim.tick, event.type, event.id, event.edit)
	expectEdit(sim, target.device, target.space, keyOf(event.type, event.id))
}

/**
 * A writer's local edit joins the oracle as soon as it is made, before any push: the merge must never
 * drop an edit (ADR 0008, failure 1), acknowledged or not. A reader's edit is never expected to survive.
 */
function expectEdit(sim: Sim, device: Device, space: DeviceSpace, key: string): void {
	const record = space.records.get(key)
	if (record !== undefined && writerIn(sim, device, space.index)) {
		sim.acked.push({ space: space.index, state: record })
	}
}

/** Two writers with equal drift edit one field in one tick, so their clocks differ only by device id (ADR 0008). */
export function executeTie(sim: Sim, event: EventOf<"tie">): void {
	const first = targetOf(sim, event.first, event.space)
	const second = targetOf(sim, event.second, event.space)
	if (first === undefined || second === undefined || first.device.drift !== second.device.drift)
		return
	const values = event.values
	const left = editLocal(first.device, first.space, sim.tick, event.type, event.id, [
		[event.field, values[0]],
	])
	const right = editLocal(second.device, second.space, sim.tick, event.type, event.id, [
		[event.field, values[1]],
	])
	const key = keyOf(event.type, event.id)
	expectEdit(sim, first.device, first.space, key)
	expectEdit(sim, second.device, second.space, key)
	const [a, b] = [parseClock(left), parseClock(right)]
	if (a.ms === b.ms && a.counter === b.counter && left !== right) sim.realTies += 1
}

function applyEdit(
	device: Device,
	space: DeviceSpace,
	tick: number,
	type: string,
	id: string,
	edit: Edit,
): void {
	if (edit.op === "set") {
		editLocal(device, space, tick, type, id, [[edit.field, edit.value]])
	} else if (edit.op === "delete") {
		editLocal(device, space, tick, type, id, [["deleted", true]])
	} else {
		const legs = edit.legs as unknown as JsonValue
		editLocal(device, space, tick, type, id, [
			["date", edit.date],
			["memo", edit.memo],
			["legs", legs],
			["deleted", false],
		])
	}
}
