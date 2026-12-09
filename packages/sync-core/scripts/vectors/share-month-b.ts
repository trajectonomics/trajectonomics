import { MONTH, manyCategories, OK, type Row, refused } from "./share-fixtures"

export const MONTH_ROWS_B: readonly Row[] = [
	[
		"month: categories out of order",
		"openjot.month-summary",
		"2026-11",
		{
			...MONTH,
			categories: [
				["Rent", "10000.00"],
				["Food", "12000.00"],
			],
		},
		refused(["bad-field", "categories"]),
		"Largest first.",
	],
	[
		"month: a category named twice",
		"openjot.month-summary",
		"2026-11",
		{
			...MONTH,
			categories: [
				["Food", "12000.00"],
				["Food", "1.00"],
			],
		},
		refused(["bad-field", "categories"]),
		"Each name once.",
	],
	[
		"month: fifty categories",
		"openjot.month-summary",
		"2026-11",
		{ ...MONTH, categories: manyCategories(50) },
		OK,
		"The most categories a month holds.",
	],
	[
		"month: fifty-one categories",
		"openjot.month-summary",
		"2026-11",
		{ ...MONTH, categories: manyCategories(51) },
		refused(["bad-field", "categories"]),
		"At most 50 pairs.",
	],
	[
		"month: an extra field",
		"openjot.month-summary",
		"2026-11",
		{ ...MONTH, note: "x" },
		refused(["bad-field", "note"]),
		"Exactly the fields the type names.",
	],
	[
		"month: a missing currency",
		"openjot.month-summary",
		"2026-11",
		{ ...MONTH, currency: undefined },
		refused(["bad-field", "currency"]),
		"A missing currency is a missing field.",
	],
	[
		"month: a currency that is not text",
		"openjot.month-summary",
		"2026-11",
		{ ...MONTH, currency: 840 },
		refused(["bad-field", "currency"]),
		"The currency is text.",
	],
]
