/** The tools a chat app sees. Amounts are decimal strings in the record's currency; debit is positive. */
export const TOOLS = [
	{
		name: "spaces",
		description:
			"List the OpenJot spaces this server is granted to read, with sync state. Call this first.",
		inputSchema: { type: "object", properties: {}, additionalProperties: false },
	},
	{
		name: "wallet_balances",
		description:
			"Balance of every wallet and card account from the synced records, by currency. Pockets roll into their parent wallet.",
		inputSchema: spaceSchema(),
	},
	{
		name: "spending_by_category",
		description:
			"Spending (and income) totals by category, optionally for one month as YYYY-MM. Amounts are positive totals per currency.",
		inputSchema: {
			type: "object",
			properties: { space_id: spaceIdProp(), month: { type: "string", description: "YYYY-MM" } },
			additionalProperties: false,
		},
	},
	{
		name: "monthly_totals",
		description:
			"Income, expenses and net per month and currency, from the category legs of every transaction.",
		inputSchema: spaceSchema(),
	},
	{
		name: "search_transactions",
		description:
			"Transactions newest first, filtered by a word in the memo, payee or category and wallet names, and optionally one month YYYY-MM.",
		inputSchema: {
			type: "object",
			properties: {
				space_id: spaceIdProp(),
				query: { type: "string" },
				month: { type: "string", description: "YYYY-MM" },
				limit: { type: "integer", minimum: 1, maximum: 100 },
			},
			additionalProperties: false,
		},
	},
	{
		name: "get_transaction",
		description: "One transaction by id, with every leg resolved to account names.",
		inputSchema: {
			type: "object",
			properties: { space_id: spaceIdProp(), id: { type: "string" } },
			required: ["id"],
			additionalProperties: false,
		},
	},
] as const

function spaceIdProp(): unknown {
	return {
		type: "string",
		description:
			"Space id from the spaces tool. Required only when more than one space is granted.",
	}
}

function spaceSchema(): unknown {
	return { type: "object", properties: { space_id: spaceIdProp() }, additionalProperties: false }
}
