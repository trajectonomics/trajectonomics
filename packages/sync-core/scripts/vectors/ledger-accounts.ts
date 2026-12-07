import type { JsonObject } from "../../src/index"

/** The accounts the ledger vectors draw on: wallets, categories, the salary kinds and the deductions. */
export const LEDGER_ACCOUNTS: JsonObject = {
	kbank: { type: "asset", kind: "bank" },
	savings: { type: "asset", kind: "bank" },
	card: { type: "liability", kind: "card" },
	cash: { type: "asset", kind: "cash" },
	food: { type: "expense", kind: "food" },
	salary: { type: "income", kind: "salary" },
	bonus: { type: "income", kind: "bonus" },
	tax: { type: "expense", kind: "tax-withheld" },
	sso: { type: "expense", kind: "social-security" },
	pvd: { type: "expense", kind: "provident-fund" },
}
