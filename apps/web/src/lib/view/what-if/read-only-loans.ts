import type { ScenarioDocument } from "../../contract"
import { lensDocument } from "../../what-if/lens-document"
import { type LoanCard, loanCards } from "../plan-items/loans"
import { unplacedFlows } from "../plan-items/unplaced"
import { type ItemMarks, type MarkMap, shownCards } from "./items"
import type { PlanChanges } from "./plan-items"

/** The read-only loan Flows of the Assets and debts page: the plan's own, the what-if's, and what it changes in each. */
export interface ReadOnlyLoanRows {
	/** The rows as the plan stores them: what full density shows. */
	readonly stored: readonly LoanCard[]
	/** The rows as the what-if holds them, a removed Flow kept as the plan stores it: what compact density shows. */
	readonly shown: readonly LoanCard[]
	/** What the session changes in each row, by Flow id: the baseline struck through, or off. */
	readonly marks: MarkMap
}

/**
 * The marks of one read-only loan Flow: the baseline's amount when the what-if changes one stated amount to
 * another, and its frequency when any other term the row does not state changes, so the compact card says it
 * changed. An amount moving to or from computed has no baseline money to strike through, so it counts as another
 * term. Nothing is parsed.
 */
export function readOnlyLoanMarks(
	stored: LoanCard,
	tried: LoanCard | undefined,
	off: boolean,
): ItemMarks {
	if (tried === undefined) return { off, was: {} }
	const was: { amount?: string; frequency?: string } = {}
	const amountMoved = stored.amount !== tried.amount
	if (amountMoved && stored.amount !== null && tried.amount !== null) was.amount = stored.amount
	const computedMoved = amountMoved && (stored.amount === null || tried.amount === null)
	const rowsChanged = JSON.stringify(stored.rows) !== JSON.stringify(tried.rows)
	if (stored.frequency !== tried.frequency || rowsChanged || computedMoved) {
		was.frequency = stored.frequency ?? ""
	}
	return { off, was }
}

/** The read-only loan Flows as the what-if holds them, and what the session changes in each, by Flow id. */
export function readOnlyLoanRows(
	doc: ScenarioDocument,
	changes: PlanChanges | null,
): ReadOnlyLoanRows {
	const stored = loanCards(unplacedFlows(doc))
	if (changes === null) return { stored, shown: stored, marks: {} }
	const whatIf = loanCards(unplacedFlows(lensDocument(doc, changes)))
	return {
		stored,
		shown: shownCards(stored, whatIf),
		marks: Object.fromEntries(
			stored.map((card) => [
				card.id,
				readOnlyLoanMarks(
					card,
					whatIf.find((entry) => entry.id === card.id),
					changes.removals.includes(`flows.${card.id}`),
				),
			]),
		),
	}
}
