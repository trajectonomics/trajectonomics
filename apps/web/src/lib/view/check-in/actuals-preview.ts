/** The pure view of the CLI's own import result: one row per category, with the postings it wrote. */
import type { ImportResult } from "../../contract"
import type { ActualsSheet } from "./actuals-types"

export interface PreviewRow {
	readonly key: string
	readonly name: string
	readonly amount: string
	readonly from: string
	readonly to: string
	/** Words for a row the CLI did not write; empty for one it added. */
	readonly status: string
}

/** The category id at the end of `dashboard:actuals:<month>:<id>`. */
function categoryOf(externalRef: string): string {
	return externalRef.slice(externalRef.lastIndexOf(":") + 1)
}

/** A posting's own decimal string, without a leading sign: no arithmetic, only text. */
function shownAmount(amount: string): string {
	return amount.startsWith("-") ? amount.slice(1) : amount
}

/**
 * The rows a preview or a save shows, read from the CLI's postings and amounts rather than from the draft:
 * the CSV's ordinal 0 posting is the account posted to, and ordinal 1 the one it came from (cli ADR-0041).
 */
export function previewView(imported: ImportResult, sheet: ActualsSheet): PreviewRow[] {
	const names = new Map<string, string>()
	for (const choice of sheet.against) names.set(choice.id, choice.name)
	for (const row of sheet.groups.flatMap((group) => group.rows)) names.set(row.id, row.name)
	const label = (id: string): string => names.get(id) ?? id
	return imported.rows.map((row) => {
		const postings = [...row.transaction.postings].sort((a, b) => a.ordinal - b.ordinal)
		const category = categoryOf(row.externalRef)
		const mine = postings.find((posting) => posting.accountId === category)
		return {
			key: row.externalRef,
			name: label(category),
			amount: shownAmount(mine?.amount ?? ""),
			from: label(postings[1]?.accountId ?? ""),
			to: label(postings[0]?.accountId ?? ""),
			status: row.status === "duplicate" ? "Already recorded, nothing new" : "",
		}
	})
}
