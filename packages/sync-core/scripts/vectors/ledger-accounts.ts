import type { JsonObject } from "../../src/index"

/** The accounts the ledger vectors draw on: wallets, categories, the salary kinds and the deductions. */
export const LEDGER_ACCOUNTS: JsonObject = {
	kbank: { type: "asset", kind: "bank", currency: "THB" },
	savings: { type: "asset", kind: "bank", currency: "THB" },
	card: { type: "liability", kind: "card", currency: "THB" },
	cash: { type: "asset", kind: "cash", currency: "THB" },
	yenCash: { type: "asset", kind: "cash", currency: "JPY" },
	food: { type: "expense", kind: "food", currency: "THB" },
	usdFood: { type: "expense", kind: "food", currency: "USD" },
	yenFood: { type: "expense", kind: "food", currency: "JPY" },
	salary: { type: "income", kind: "salary", currency: "THB" },
	bonus: { type: "income", kind: "bonus", currency: "THB" },
	tax: { type: "expense", kind: "tax-withheld", currency: "THB" },
	sso: { type: "expense", kind: "social-security", currency: "THB" },
	pvd: { type: "expense", kind: "provident-fund", currency: "THB" },
	pvdFund: { type: "asset", kind: "provident-fund", currency: "THB" },
}
