import { z } from "zod"
import type { Snapshot } from "../../contract"

/** The `details` of a `ledger_missing` read: the database `init` would create (web ADR 0050). */
const missingLedger = z.object({ database: z.string() })

/** Where the ledger lives, for the Welcome page's small print; null when no ledger is missing or no path is stated. */
export function ledgerPath(snapshot: Snapshot): string | null {
	const accounts = snapshot.reads.accounts
	if (accounts.ok || accounts.error.code !== "ledger_missing") return null
	const parsed = missingLedger.safeParse(accounts.error.details)
	return parsed.success ? parsed.data.database : null
}
