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

/** Invalid money and currency cases: currency matching, balances per currency, amount edge cases and the ceiling. */
export async function ledgerMoneyCases(): Promise<VectorFile["cases"]> {
	return casesOf([
		[
			"currency-mismatch: a THB leg on a USD account",
			"ledger-transaction",
			{
				values: dated({ legs: [leg("kbank", "-100.00"), leg("usdFood", "100.00")] }),
				accounts: LEDGER_ACCOUNTS,
			},
			"usdFood is a USD account, and its leg is in THB. The THB total is zero, so the only problem is the mismatch (ADR 0006, decision 3).",
		],
		[
			"unbalanced: a THB debit and a USD credit of the same digits do not cancel",
			"ledger-transaction",
			{ values: dated({ legs: [leg("kbank", "-100.00"), leg("usdFood", "100.00", "USD")] }) },
			"The balance is per currency: THB sums to -100.00 and USD to +100.00, so neither is zero. No accounts are passed, so no mismatch is reported.",
		],
		[
			"bad-amount: -0.00 is a negative zero, not an amount",
			"ledger-transaction",
			{ values: dated({ legs: [leg("kbank", "-0.00"), leg("food", "0.00")] }) },
			"-0.00 fails the amount pattern (bad-amount), and 0.00 is a zero leg. Because a leg failed to read, the balance is not checked.",
		],
		[
			"bad-amount: 01.00 has a leading zero",
			"ledger-transaction",
			{ values: dated({ legs: [leg("kbank", "01.00"), leg("food", "-1.00")] }) },
			"Only 01.00 is refused. The amount must start with 0 alone or with 1 to 9 (ADR 0009's decimal string), so the other leg reads and no balance is reported.",
		],
		[
			"bad-amount: a magnitude one satang above 2^53 - 1 is refused",
			"ledger-transaction",
			{
				values: dated({
					legs: [leg("kbank", "-90071992547409.92"), leg("food", "90071992547409.91")],
				}),
			},
			"9007199254740992 satang is above 2^53 - 1 = 9007199254740991, so the first leg is bad-amount. The largest magnitude is accepted in the records vectors.",
		],
		[
			"unknown-currency: XAU (gold) has no minor-unit count, so it is not a currency here",
			"ledger-transaction",
			{ values: dated({ legs: [leg("kbank", "-1.00", "XAU"), leg("food", "1.00", "XAU")] }) },
			"ISO 4217 gives gold no minor-unit count (N.A.), so the table leaves it out (ADR 0006, decision 3).",
		],
		[
			"bad-field: names with a value that is not text",
			"ledger-account",
			{ values: { name: "KBank", type: "asset", currency: "THB", names: { en: 3 } } },
			"names is a map of Language code to text (ADR 0006, decision 2), so the number 3 is a bad-field.",
		],
		[
			"bad-legs: a __proto__ key from JSON is not a date or legs, so the transaction is refused",
			"ledger-transaction",
			{ values: JSON.parse('{"__proto__":{"memo":"x"}}') },
			"Neither date nor legs is an own property, and a __proto__ key is an unknown field, so it cannot stand in for either: bad-date and bad-legs.",
		],
	])
}
