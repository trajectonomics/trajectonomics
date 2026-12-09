import { canonicalize, type FieldValue, type RecordState } from "@trajectonomics/sync-core"
import type { ExpectedVersion, RestoreEntry } from "./sim-types"

/**
 * Why a re-stamped record does not hold its expected version: each field at the expected value with a
 * clock above the floor, and `deleted: false` above the floor where the expected version has no
 * `deleted`. `undefined` when it holds.
 */
export function recordProblem(
	entry: RestoreEntry,
	expected: ExpectedVersion,
	got: RecordState | undefined,
): string | undefined {
	const label = `space ${entry.space} ${expected.state.type} ${expected.state.id}`
	if (got === undefined) return `${label}: record missing from the report`
	for (const [name, field] of Object.entries(expected.state.fields)) {
		const problem = fieldProblem(label, name, field, got.fields[name], expected.floor)
		if (problem !== undefined) return problem
	}
	if (expected.state.fields["deleted"] === undefined) {
		return fieldProblem(
			label,
			"deleted",
			[false, expected.floor],
			got.fields["deleted"],
			expected.floor,
		)
	}
	return undefined
}

function fieldProblem(
	label: string,
	name: string,
	expected: FieldValue,
	got: FieldValue | undefined,
	floor: string,
): string | undefined {
	if (got === undefined) return `${label}: field ${name} missing`
	if (canonicalize(got[0]) !== canonicalize(expected[0])) {
		return `${label}: field ${name} has the wrong value`
	}
	if (!(got[1] > floor)) return `${label}: field ${name} clock ${got[1]} is not above ${floor}`
	return undefined
}
