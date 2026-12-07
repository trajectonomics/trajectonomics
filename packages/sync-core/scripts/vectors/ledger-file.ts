import { ledgerCases } from "./cases-ledger"
import { ledgerInvalidCases } from "./cases-ledger-invalid"
import { ledgerRecordCases } from "./cases-ledger-records"
import type { VectorFile } from "./helpers"

/** The `ledger.json` file: accepted records and shapes first, then one invalid case per problem code. */
export async function ledgerFile(): Promise<VectorFile> {
	const accepted = await ledgerCases()
	const invalid = await ledgerInvalidCases()
	return {
		note: "The shared ledger's rules (ADR 0006, decisions 2 to 4 and 6): accounts and transactions validated, and the shape each one takes. Amounts are decimal strings in each currency's minor digits (THB and JPY here), and a leg of zero, an unbalanced sum or an unknown account is reported by its stable code, not thrown.",
		cases: [...accepted, ...(await ledgerRecordCases()), ...invalid],
	}
}
