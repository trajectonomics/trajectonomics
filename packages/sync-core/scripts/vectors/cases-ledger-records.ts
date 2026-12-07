import { salaryLegs } from "./cases-ledger"
import { LEDGER_ACCOUNTS } from "./ledger-accounts"
import { casesOf } from "./ops"

const leg = (account: string, amount: string, currency = "THB") => ({ account, amount, currency })
const coffee = [leg("kbank", "-120.00"), leg("food", "120.00")]

/** Accepted records: a salary, THB and JPY balances, an app field the ledger does not own, and an account. */
export async function ledgerRecordCases() {
	return casesOf([
		[
			"a salary record balances with all its deductions",
			"ledger-transaction",
			{ values: { date: "2026-12-07", legs: salaryLegs }, accounts: LEDGER_ACCOUNTS },
		],
		[
			"a THB record balances to the satang",
			"ledger-transaction",
			{
				values: {
					date: "2026-12-07",
					memo: "coffee",
					legs: [leg("kbank", "-120.50"), leg("food", "120.50")],
				},
				accounts: LEDGER_ACCOUNTS,
			},
		],
		[
			"a JPY record balances with no minor digits",
			"ledger-transaction",
			{
				values: {
					date: "2026-12-07",
					legs: [leg("cash", "-1200", "JPY"), leg("food", "1200", "JPY")],
				},
				accounts: LEDGER_ACCOUNTS,
			},
		],
		[
			"a record with an app field it does not own is valid",
			"ledger-transaction",
			{
				values: { date: "2026-12-07", "openjot.source": "slip", legs: coffee },
				accounts: LEDGER_ACCOUNTS,
			},
		],
		[
			"a complete account is valid",
			"ledger-account",
			{ values: { name: "KBank", type: "asset", currency: "THB", kind: "bank", archived: false } },
		],
	])
}
