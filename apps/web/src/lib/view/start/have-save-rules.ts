/**
 * What a step Have & owe save checks and looks up before any write: each new row's local problems, and the ledger ids
 * the re-read states by name. Pure.
 */
import type { Snapshot } from "../../contract"
import { accountsView } from "./accounts"
import type { TakenName } from "./form"
import { type HaveAnswers, type HaveRowProblems, rowProblems, takenNamesOf } from "./have"

/** The problems each new row shows from the local rules, by row key. */
export function haveSaveProblems(
	answers: HaveAnswers,
	names: readonly TakenName[],
): Map<string, HaveRowProblems> {
	const problems = new Map<string, HaveRowProblems>()
	for (const row of answers.rows) {
		const found = rowProblems(row, takenNamesOf(names, answers.rows, row.key))
		if (found.name !== undefined || found.value !== undefined) problems.set(row.key, found)
	}
	return problems
}

/** The ledger ids of the Accounts a Snapshot holds, by name. */
export function accountIdsByName(snapshot: Snapshot): ReadonlyMap<string, string> {
	return new Map(accountsView(snapshot).rows.map((row) => [row.name, row.id]))
}
