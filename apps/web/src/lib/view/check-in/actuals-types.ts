/** The types of the month's actuals sheet: pure data from one Snapshot and the draft typed into it. */
import type { RecordActualsEdit } from "../../edit/record-actuals"

/** An open leaf asset account the month can be posted against. */
export interface ActualsChoice {
	readonly id: string
	readonly name: string
	readonly currency: string
}

/** One category, with the side its account holds in the ledger. */
export interface ActualsRow {
	readonly id: string
	readonly name: string
	readonly side: "income" | "expense"
	readonly currency: string
}

export interface ActualsGroup {
	readonly key: "income" | "spending"
	readonly title: "Income" | "Spending"
	readonly rows: readonly ActualsRow[]
}

export interface ActualsSheet {
	/** The Snapshot's As-of, which is the date every entry will carry. */
	readonly asOf: string
	/** The month's label as the CLI states it, such as "Oct 2026". */
	readonly month: string
	/** The currency the sheet shows, that of the first account to post against. */
	readonly currency: string
	readonly against: readonly ActualsChoice[]
	readonly income: readonly ActualsRow[]
	readonly spending: readonly ActualsRow[]
	readonly groups: readonly ActualsGroup[]
}

/** What the person typed: one account to post against, and one amount string per category id. */
export interface ActualsDraft {
	readonly against: string
	readonly amounts: Readonly<Record<string, string>>
}

export interface ActualsProblems {
	/** A message at a category's row, by its account id. */
	readonly rows: Readonly<Record<string, string>>
	readonly against?: string
	readonly general?: string
}

/** The entries an Edit sent, in the order the CLI numbers its CSV lines. */
export interface SentEntry {
	readonly id: string
	readonly name: string
	readonly side: "income" | "expense"
}

export type ActualsBuilt =
	| { readonly ok: true; readonly edit: RecordActualsEdit; readonly sent: readonly SentEntry[] }
	| { readonly ok: false; readonly problems: ActualsProblems }

export const NO_ACTUALS_PROBLEMS: ActualsProblems = { rows: {} }
