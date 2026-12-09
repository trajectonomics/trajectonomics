import type { RecordState } from "@trajectonomics/sync-core"
import { expectedVersions, greatestClock } from "./checks-restore"
import { recordProblem } from "./checks-restore-fields"
import { keyOf } from "./record-key"
import type { RestoredReport } from "./seam"
import { addFailure, type RestoreEntry, type Sim } from "./sim-types"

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
 * The unmatched entries a report may match, its own device's first. Each entry is matched once: a
 * device can owe two restores to the same tick one after the other, and each report takes its own.
 */
function candidatesOf(sim: Sim, device: number, report: RestoredReport): RestoreEntry[] {
	return sim.restores
		.filter(
			(entry) => !entry.matched && entry.space === report.space && entry.toTick === report.toTick,
		)
		.sort((a, b) => Number(a.device !== device) - Number(b.device !== device))
}

function matchReport(sim: Sim, device: number, report: RestoredReport): void {
	const entries = candidatesOf(sim, device, report)
	let problem = entries.length === 0 ? "no unmatched restore names this space and tick" : undefined
	for (const entry of entries) {
		problem = problemOf(entry, report.records) ?? extraProblem(sim, entry, report.records)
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

/**
 * A record a report holds beyond the entry's expected ones (one replaced after the event, before the
 * device read the history) must still be one the store shows replaced since `toTick`, at its version
 * then, with clocks above that version's own.
 */
function extraProblem(
	sim: Sim,
	entry: RestoreEntry,
	records: readonly RecordState[],
): string | undefined {
	const expected = new Set(entry.expected.map(({ state }) => keyOf(state.type, state.id)))
	const extras = records.filter((record) => !expected.has(keyOf(record.type, record.id)))
	if (extras.length === 0) return undefined
	const now = expectedVersions(sim, entry.space, entry.toTick)
	const byKey = new Map(
		now.map((version) => [keyOf(version.state.type, version.state.id), version]),
	)
	for (const record of extras) {
		const version = byKey.get(keyOf(record.type, record.id))
		if (version === undefined) {
			return `space ${entry.space} ${record.type} ${record.id}: re-stamped, but not replaced since toTick ${entry.toTick}`
		}
		const own = { state: version.state, floor: greatestClock(version.state) }
		const problem = recordProblem(entry, own, record)
		if (problem !== undefined) return problem
	}
	return undefined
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
