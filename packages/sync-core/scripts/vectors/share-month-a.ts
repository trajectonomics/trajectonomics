import { MONTH, OK, type Row, refused } from "./share-fixtures"

export const MONTH_ROWS_A: readonly Row[] = [
	// openjot.month-summary (ADR 0010, decision 6): totals and the largest categories, in the currency.
	[
		"month: a summary of November",
		"openjot.month-summary",
		"2026-11",
		MONTH,
		OK,
		"Categories largest first, ties in name order.",
	],
	[
		"month: a month that is not a month",
		"openjot.month-summary",
		"2026-13",
		{ ...MONTH, month: "2026-13" },
		refused(["bad-field", "id"]),
		"Months run 01 to 12.",
	],
	[
		"month: a month field that differs from the id",
		"openjot.month-summary",
		"2026-11",
		{ ...MONTH, month: "2026-10" },
		refused(["bad-field", "month"]),
		"The month equals the id.",
	],
	[
		"month: an unknown currency",
		"openjot.month-summary",
		"2026-11",
		{ ...MONTH, currency: "XYZ" },
		refused(["unknown-currency", "currency"]),
		"The currency is an ISO 4217 code.",
	],
	[
		"month: an amount with too many digits",
		"openjot.month-summary",
		"2026-11",
		{ ...MONTH, income: "1.234" },
		refused(["bad-amount", "income"]),
		"THB has two minor digits.",
	],
	[
		"month: an amount that is a number",
		"openjot.month-summary",
		"2026-11",
		{ ...MONTH, spending: 500 },
		refused(["bad-amount", "spending"]),
		"Amounts are strings.",
	],
	[
		"month: a yen amount with a fraction",
		"openjot.month-summary",
		"2026-11",
		{ ...MONTH, currency: "JPY", income: "100.5", spending: "1", categories: [["Food", "12000"]] },
		refused(["bad-amount", "income"]),
		"JPY has no minor digits.",
	],
]
