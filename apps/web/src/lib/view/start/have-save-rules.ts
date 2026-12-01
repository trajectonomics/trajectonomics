/**
 * What a step Have & owe save checks and looks up before any write: each new row's local problems, and the ledger ids
 * the re-read states by name. Pure.
 */
import type { Snapshot } from "../../contract"
import { accountsView } from "./accounts"
import type { TakenName } from "./form"
import { type HaveAnswers, type HaveRowProblems, rowProblems, takenNamesOf } from "./have"
import { rowsToSend } from "./have-body"

/**
 * The problems each new row a save sends shows from the local rules, by row key. An untouched Bank account prompt is
 * not sent, so its name and its name clash cannot block Next.
 */
export function haveSaveProblems(
	answers: HaveAnswers,
	names: readonly TakenName[],
): Map<string, HaveRowProblems> {
	const problems = new Map<string, HaveRowProblems>()
	const sent = rowsToSend(answers.rows)
	for (const row of sent) {
		const found = rowProblems(row, takenNamesOf(names, sent, row.key))
		if (found.name !== undefined || found.value !== undefined) problems.set(row.key, found)
	}
	return problems
}

/** The ledger ids of the Accounts a Snapshot holds, by name. */
export function accountIdsByName(snapshot: Snapshot): ReadonlyMap<string, string> {
	return new Map(accountsView(snapshot).rows.map((row) => [row.name, row.id]))
}
