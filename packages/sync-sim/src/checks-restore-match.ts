import { canonicalize, type FieldValue, type RecordState } from "@trajectonomics/sync-core"
import type { RestoredReport } from "./device-restore-types"
import { keyOf } from "./record-key"
import { addFailure, type ExpectedVersion, type RestoreEntry, type Sim } from "./sim-types"

/**
 * The generic restore check, after each tick: every report a device handed over must hold, for the
 * restore entry it matches, every expected record at its expected value with a clock above that
 * record's floor (and `deleted: false` above the floor where the expected version has no `deleted`).
 * A matched report's records join the oracle, so the re-stamp must reach every copy. Anything else
 * is `restore-wrong`.
 */
export function checkRestores(sim: Sim): void {
	for (const device of sim.devices) {
		for (const report of device.takeRestored()) matchReport(sim, device.index, report)
	}
}

/** Once settled: a restore entry no report ever matched is `restore-missed`. */
export function checkRestoresMissed(sim: Sim): void {
	for (const entry of sim.restores) {
		if (!entry.matched) {
			addFailure(
				sim,
				"restore-missed",
				`space ${entry.space} device ${entry.device} toTick ${entry.toTick} at tick ${entry.atTick}: no report matched`,
			)
		}
	}
}

/**
 * The entries a report may match, in the order it tries them: its own device's unmatched ones, then
 * any other unmatched one, then those already matched (a clone's copy of an owed restore reports again).
 * A device can owe two restores to the same tick one after the other, so a report never takes an
 * entry another report has matched while one is left unmatched.
 */
function candidatesOf(sim: Sim, device: number, report: RestoredReport): RestoreEntry[] {
	const named = sim.restores.filter(
		(entry) => entry.space === report.space && entry.toTick === report.toTick,
	)
	const rank = (entry: RestoreEntry): number =>
		entry.matched ? 2 : entry.device === device ? 0 : 1
	return [...named].sort((a, b) => rank(a) - rank(b))
}

function matchReport(sim: Sim, device: number, report: RestoredReport): void {
	const entries = candidatesOf(sim, device, report)
	let problem = entries.length === 0 ? "no restore entry names this space and tick" : undefined
	for (const entry of entries) {
		problem = problemOf(entry, report.records)
		if (problem === undefined) {
			entry.matched = true
			sim.restoresMatched += 1
			for (const state of report.records) sim.acked.push({ space: report.space, state })
			return
		}
	}
	addFailure(
		sim,
		"restore-wrong",
		`space ${report.space} toTick ${report.toTick}: ${problem ?? "no entry matched"}`,
	)
}

/** Why a report does not hold an entry's expected versions, or `undefined` when it holds them all. */
function problemOf(entry: RestoreEntry, records: readonly RecordState[]): string | undefined {
	const byKey = new Map(records.map((record) => [keyOf(record.type, record.id), record]))
	for (const expected of entry.expected) {
		const got = byKey.get(keyOf(expected.state.type, expected.state.id))
		const problem = recordProblem(entry, expected, got)
		if (problem !== undefined) return problem
	}
	return undefined
}

function recordProblem(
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
