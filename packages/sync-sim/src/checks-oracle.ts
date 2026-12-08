import {
	canonicalize,
	type JsonValue,
	mergeRecords,
	type RecordState,
} from "@trajectonomics/sync-core"
import { keyOf } from "./device-types"
import { addFailure, type Sim } from "./sim-types"

/** A copy of a space's state, by label: the relay's rows or a device's records. */
export type View = { readonly label: string; readonly records: readonly RecordState[] }

/**
 * The expected winner of every field is the merge of every version the relay acknowledged. Each view
 * must hold that field at its clock or later, and at the same clock with the same value (ADR 0008).
 */
export function checkOracle(sim: Sim, space: number, views: readonly View[]): void {
	const expected = winnersOf(sim, space)
	for (const view of views) {
		const actual = new Map(view.records.map((record) => [keyOf(record.type, record.id), record]))
		for (const [key, wanted] of expected) {
			const problem = lostIn(wanted, actual.get(key))
			if (problem !== undefined) {
				addFailure(
					sim,
					"lost-edit",
					`space ${space} ${view.label} ${wanted.type} ${wanted.id}: ${problem}`,
				)
			}
		}
	}
}

function lostIn(wanted: RecordState, actual: RecordState | undefined): string | undefined {
	if (actual === undefined) return "record missing"
	for (const [name, field] of Object.entries(wanted.fields)) {
		const problem = lostField(name, field, actual.fields[name])
		if (problem !== undefined) return problem
	}
	return undefined
}

function lostField(
	name: string,
	[value, clock]: readonly [JsonValue, string],
	got: readonly [JsonValue, string] | undefined,
): string | undefined {
	if (got === undefined) return `field ${name} missing`
	if (got[1] < clock) return `field ${name} at ${got[1]}, expected ${clock}`
	if (got[1] === clock && canonicalize(got[0]) !== canonicalize(value)) {
		return `field ${name} differs at clock ${clock}`
	}
	return undefined
}

/** The merge of every version the relay acknowledged in a space, record by record. */
function winnersOf(sim: Sim, space: number): Map<string, RecordState> {
	const expected = new Map<string, RecordState>()
	for (const acked of sim.acked) {
		if (acked.space !== space) continue
		const key = keyOf(acked.state.type, acked.state.id)
		const known = expected.get(key)
		expected.set(key, known === undefined ? acked.state : mergeRecords(known, acked.state).state)
	}
	return expected
}
