import { salaryLegs } from "./cases-ledger"
import { LEDGER_ACCOUNTS } from "./ledger-accounts"
import { casesOf } from "./ops"

const leg = (account: string, amount: string, currency = "THB") => ({ account, amount, currency })
const coffee = [leg("kbank", "-120.00"), leg("food", "120.00")]

/** Accepted records: a salary, THB and JPY balances, nulls that clear optional fields, app fields, and the ceiling. */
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
					legs: [leg("yenCash", "-1200", "JPY"), leg("yenFood", "1200", "JPY")],
				},
				accounts: LEDGER_ACCOUNTS,
			},
			"Both accounts are JPY and so are both legs, so no currency-mismatch is reported. The yen amounts have no minor digits, and -1200 + 1200 balances to zero.",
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
			"null clears time, memo and payee, so the record is still valid",
			"ledger-transaction",
			{
				values: { date: "2026-12-07", time: null, memo: null, payee: null, legs: coffee },
				accounts: LEDGER_ACCOUNTS,
			},
			"ADR 0006, decision 3: clearing an optional field sets it to null, and null is valid. Only required fields such as date and legs refuse null.",
		],
		[
			"a __proto__ key parsed from JSON is an app field the ledger does not own",
			"ledger-transaction",
			{
				values: JSON.parse(
					'{"date":"2026-12-07","__proto__":{"source":"slip"},"legs":[{"account":"kbank","amount":"-120.00","currency":"THB"},{"account":"food","amount":"120.00","currency":"THB"}]}',
				),
				accounts: LEDGER_ACCOUNTS,
			},
			"A __proto__ key from JSON.parse is an own property, so it is an unknown field: it is not checked, and it does not change the record's balance or date.",
		],
		[
			"an amount at 2^53 - 1 minor units is the largest accepted",
			"ledger-transaction",
			{
				values: {
					date: "2026-12-07",
					legs: [leg("kbank", "-90071992547409.91"), leg("food", "90071992547409.91")],
				},
			},
			"9007199254740991 satang is 2^53 - 1, the ceiling (ADR 0006, decision 3). The next satang is refused in the invalid vectors.",
		],
		[
			"a complete account is valid",
			"ledger-account",
			{
				values: {
					name: "KBank",
					type: "asset",
					currency: "THB",
					kind: "bank",
					archived: false,
					names: { en: "KBank", th: "กสิกร" },
				},
			},
		],
		[
			"a null names clears the account's names, so the account is valid",
			"ledger-account",
			{ values: { name: "KBank", type: "asset", currency: "THB", names: null } },
			"ADR 0006, decision 3 applies to accounts too: names is optional, so null clears it and the account stays valid.",
		],
	])
}
