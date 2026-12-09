import {
	canonicalize,
	type JsonValue,
	type LogState,
	mergeRecords,
	type RecordState,
} from "@trajectonomics/sync-core"
import { keyOf } from "./record-key"
import { storeOf } from "./relay"
import { roleIn, writes } from "./roles"
import { type Acked, addFailure, type Sim } from "./sim-types"

/** A copy of a space's state, by label: the relay's rows or a device's records. */
export type View = { readonly label: string; readonly records: readonly RecordState[] }

/**
 * The expected winner of every field is the merge of every version the relay acknowledged, and of
 * every local edit whose maker still writes at the relay's final head. Each view must hold that
 * field at its clock or later, and at the same clock with the same value (ADR 0008). A local edit
 * from a device whose account no longer writes at the final head (demoted to reader, say) is not
 * expected once settled: it was never pushed and never can be, while the relay-acknowledged
 * versions, this device's included, still are.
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
	const head = storeOf(sim.relay, space).meta()?.state
	for (const acked of sim.acked) {
		if (acked.space !== space || !expectedAtFinalHead(sim, head, acked)) continue
		const key = keyOf(acked.state.type, acked.state.id)
		const known = expected.get(key)
		expected.set(key, known === undefined ? acked.state : mergeRecords(known, acked.state).state)
	}
	return expected
}

/** Whether an oracle entry is still expected at settle: acknowledged entries always, local edits only while their maker writes at the final head. */
function expectedAtFinalHead(sim: Sim, head: LogState | undefined, acked: Acked): boolean {
	if (acked.local !== true || acked.device === undefined) return true
	if (head === undefined) return true
	const account = sim.devices[acked.device]?.account
	const accountId = account === undefined ? undefined : sim.world.accounts[account]?.id
	if (accountId === undefined) return true
	return writes(roleIn(head, accountId))
}
