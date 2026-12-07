import type { VectorFile } from "./helpers"
import { LEDGER_ACCOUNTS } from "./ledger-accounts"
import { casesOf } from "./ops"

const leg = (account: string, amount: string, currency = "THB") => ({ account, amount, currency })
const coffee = [leg("kbank", "-120.00"), leg("food", "120.00")]
export const salaryLegs = [
	leg("salary", "-50000.00"),
	leg("kbank", "44500.00"),
	leg("tax", "2750.00"),
	leg("sso", "750.00"),
	leg("pvd", "2000.00"),
]

/** Accepted records and the shape each one takes: THB, JPY, the salary example, and the split. */
export async function ledgerCases(): Promise<VectorFile["cases"]> {
	return casesOf([
		[
			"a wallet against a category is simple",
			"ledger-shape",
			{ legs: coffee, accounts: LEDGER_ACCOUNTS },
		],
		[
			"a card against a category is simple",
			"ledger-shape",
			{ legs: [leg("card", "-80.50"), leg("food", "80.50")], accounts: LEDGER_ACCOUNTS },
		],
		[
			"two wallets are a transfer",
			"ledger-shape",
			{ legs: [leg("kbank", "-100.00"), leg("savings", "100.00")], accounts: LEDGER_ACCOUNTS },
		],
		[
			"a salary of 50,000.00 gross with its deductions is a salary",
			"ledger-shape",
			{ legs: salaryLegs, accounts: LEDGER_ACCOUNTS },
		],
		[
			"a bonus where the gross pay should be is not a salary, so it is split",
			"ledger-shape",
			{
				legs: [leg("bonus", "-50000.00"), leg("kbank", "44500.00"), leg("tax", "5500.00")],
				accounts: LEDGER_ACCOUNTS,
			},
		],
		[
			"an expense split across two categories is split",
			"ledger-shape",
			{
				legs: [leg("kbank", "-120.00"), leg("food", "100.00"), leg("tax", "20.00")],
				accounts: LEDGER_ACCOUNTS,
			},
		],
		[
			"a leg on an account that is not listed makes the shape split",
			"ledger-shape",
			{
				legs: [leg("kbank", "-120.00"), leg("deleted-account", "120.00")],
				accounts: LEDGER_ACCOUNTS,
			},
		],
		[
			"a provident fund that is an asset account is a deduction, so the shape is salary",
			"ledger-shape",
			{
				legs: [leg("salary", "-50000.00"), leg("kbank", "48000.00"), leg("pvdFund", "2000.00")],
				accounts: LEDGER_ACCOUNTS,
			},
			"Deductions are picked by kind, whatever the type. pvdFund is an asset account of kind provident-fund, so the one remaining asset leg is kbank (net pay) and the salary leg is the gross. The expected shape is salary.",
		],
		[
			"a negative deduction makes the transaction split",
			"ledger-shape",
			{
				legs: [leg("salary", "-50000.00"), leg("kbank", "50500.00"), leg("tax", "-500.00")],
				accounts: LEDGER_ACCOUNTS,
			},
			"The tax leg is -500.00, not a positive deduction (ADR 0006, decision 4), so the shape is split even though the legs balance.",
		],
		[
			"two legs on one wallet are split, never a transfer",
			"ledger-shape",
			{ legs: [leg("kbank", "-100.00"), leg("kbank", "100.00")], accounts: LEDGER_ACCOUNTS },
			"Two wallet legs would be a transfer, but both are on kbank, so the shape is split.",
		],
		[
			"two wallet-type legs on one card are split, never a transfer",
			"ledger-shape",
			{ legs: [leg("card", "-80.50"), leg("card", "80.50")], accounts: LEDGER_ACCOUNTS },
			"Two liability legs would count as a transfer's two wallets, but both are on card, so the shape is split.",
		],
	])
}
