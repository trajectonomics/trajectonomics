import type { Setup } from "./help-examples-setup"

/** An income account takes the difference, and a document states two more values for the batch form. */
const VALUE_SETUP: Setup = {
	files: {
		"values.json": JSON.stringify({
			against: "Market gains",
			values: [
				{ account: "Investment", date: "2026-06-30", value: "520000.00" },
				{ account: "Investment", date: "2026-04-30", value: "495000.00" },
			],
		}),
	},
	steps: [["account", "add", "Market gains", "--type", "income", "--currency", "THB"]],
}

/** The `account` leaves' setups: `add` starts from an empty ledger, `value` from the fixture. */
export const ACCOUNT_SETUPS: Record<string, Setup> = {
	"account add": {
		ledger: "empty",
		files: {
			"accounts.json": JSON.stringify({
				date: "2026-11-30",
				against: "Opening balances",
				accounts: [
					{ name: "Opening balances", type: "equity", currency: "THB" },
					{ name: "Bank savings", type: "asset", currency: "THB", value: "2500.00" },
					{ name: "Credit card", type: "liability", currency: "THB", value: "250.00" },
				],
			}),
		},
		steps: [["account", "add", "Bank", "--type", "asset", "--currency", "THB"]],
	},
	"account value": VALUE_SETUP,
}
