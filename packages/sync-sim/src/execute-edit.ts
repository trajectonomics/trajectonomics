import { type JsonValue, parseClock } from "@trajectonomics/sync-core"
import type { Edit, EventOf } from "./events"
import { writerIn } from "./generate-events"
import type { FieldEdits, SimDevice } from "./seam"
import type { Sim } from "./sim-types"
import { targetOf } from "./target"

export function executeEdit(sim: Sim, event: EventOf<"edit">): void {
	const target = targetOf(sim, event.device, event.space)
	if (target === undefined) return
	target.edit(sim, event.space, event.type, event.id, fieldsOf(event.edit))
	expectEdit(sim, target, event.space, event.type, event.id)
}

/**
 * A writer's local edit joins the oracle as soon as it is made, before any push: the merge must never
 * drop an edit (ADR 0008, failure 1), acknowledged or not. A reader's edit is never expected to survive.
 */
function expectEdit(sim: Sim, device: SimDevice, space: number, type: string, id: string): void {
	const record = device.recordOf(space, type, id)
	if (record !== undefined && writerIn(sim, device, space)) {
		sim.acked.push({ space, state: record, device: device.index, local: true })
	}
}

/** Two writers with equal drift edit one field in one tick, so their clocks differ only by device id (ADR 0008). */
export function executeTie(sim: Sim, event: EventOf<"tie">): void {
	const first = targetOf(sim, event.first, event.space)
	const second = targetOf(sim, event.second, event.space)
	if (first === undefined || second === undefined || first.drift !== second.drift) return
	const values = event.values
	const left = first.edit(sim, event.space, event.type, event.id, [[event.field, values[0]]])
	const right = second.edit(sim, event.space, event.type, event.id, [[event.field, values[1]]])
	expectEdit(sim, first, event.space, event.type, event.id)
	expectEdit(sim, second, event.space, event.type, event.id)
	// Both devices hold a copy of the space (`targetOf`), so both edits return a clock.
	if (left === undefined || right === undefined) return
	const [a, b] = [parseClock(left), parseClock(right)]
	if (a.ms === b.ms && a.counter === b.counter && left !== right) sim.realTies += 1
}

/** The fields one edit sets, in the order their clocks are ticked. */
function fieldsOf(edit: Edit): FieldEdits {
	if (edit.op === "set") return [[edit.field, edit.value]]
	if (edit.op === "delete") return [["deleted", true]]
	const legs = edit.legs as unknown as JsonValue
	return [
		["date", edit.date],
		["memo", edit.memo],
		["legs", legs],
		["deleted", false],
	]
}
