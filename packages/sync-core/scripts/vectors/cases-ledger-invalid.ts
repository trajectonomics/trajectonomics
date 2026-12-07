import type { VectorFile } from "./helpers"
import { LEDGER_ACCOUNTS } from "./ledger-accounts"
import { casesOf } from "./ops"

const leg = (account: string, amount: string, currency = "THB") => ({ account, amount, currency })
const coffee = [leg("kbank", "-120.00"), leg("food", "120.00")]
const dated = (overrides: Record<string, unknown>) => ({
	date: "2026-12-07",
	legs: coffee,
	...overrides,
})

/** Records that are invalid, one case per problem code (ADR 0006, decision 6). */
export async function ledgerInvalidCases(): Promise<VectorFile["cases"]> {
	return casesOf([
		[
			"bad-date: a date that is not a calendar day",
			"ledger-transaction",
			{ values: dated({ date: "2026-02-30" }) },
		],
		[
			"bad-time: a time that is not HH:MM",
			"ledger-transaction",
			{ values: dated({ time: "24:00" }) },
		],
		["bad-field: a memo that is not text", "ledger-transaction", { values: dated({ memo: 3 }) }],
		[
			"bad-legs: a transaction with one leg",
			"ledger-transaction",
			{ values: dated({ legs: [leg("kbank", "-120.00")] }) },
		],
		[
			"bad-leg: a leg with no currency",
			"ledger-transaction",
			{ values: dated({ legs: [leg("kbank", "-120.00"), { account: "food", amount: "120.00" }] }) },
		],
		[
			"unknown-currency: a currency with no minor-unit count",
			"ledger-transaction",
			{ values: dated({ legs: [leg("kbank", "-120.00"), leg("food", "120.00", "XYZ")] }) },
		],
		[
			"bad-amount: a THB amount with one digit after the point",
			"ledger-transaction",
			{ values: dated({ legs: [leg("kbank", "-120.5"), leg("food", "120.00")] }) },
		],
		[
			"bad-amount: a JPY amount with decimals",
			"ledger-transaction",
			{ values: dated({ legs: [leg("kbank", "-1200.50", "JPY"), leg("food", "1200", "JPY")] }) },
		],
		[
			"zero-leg: a leg of zero amount",
			"ledger-transaction",
			{ values: dated({ legs: [...coffee, leg("savings", "0.00")] }) },
		],
		[
			"unbalanced: the legs differ by one satang",
			"ledger-transaction",
			{ values: dated({ legs: [leg("kbank", "-120.00"), leg("food", "119.99")] }) },
		],
		[
			"an account index entry that is null is an unknown account, not a throw",
			"ledger-transaction",
			{
				values: dated({ legs: [leg("kbank", "-120.00"), leg("food", "120.00")] }),
				accounts: { ...LEDGER_ACCOUNTS, food: null },
			},
		],
		[
			"a leg whose account is not text is on no listed account, so the shape is split",
			"ledger-shape",
			{
				legs: [{ account: 3, amount: "-120.00", currency: "THB" }, leg("food", "120.00")],
				accounts: LEDGER_ACCOUNTS,
			},
		],
		[
			"unknown-account: a leg on an account that was deleted",
			"ledger-transaction",
			{
				values: dated({ legs: [leg("kbank", "-120.00"), leg("deleted-account", "120.00")] }),
				accounts: LEDGER_ACCOUNTS,
			},
		],
		[
			"bad-field: an account with no name",
			"ledger-account",
			{ values: { type: "asset", currency: "THB" } },
		],
		[
			"unknown-currency: an account in a currency with no minor-unit count",
			"ledger-account",
			{ values: { name: "Wallet", type: "asset", currency: "XYZ" } },
		],
	])
}
