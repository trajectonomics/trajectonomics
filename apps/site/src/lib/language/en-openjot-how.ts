import type { OpenJotHowWords } from "./openjot-dictionary"

/**
 * The English words of the OpenJot page's walkthrough: a slip becomes a record, then a summary.
 * The pictures carry sample data only, and say so under the steps (ADR 0053).
 */
export const ENGLISH_OPENJOT_HOW: OpenJotHowWords = Object.freeze({
	howEyebrow: "How it works",
	howHeading: "Your slips become your ledger",
	howLede: "Pay as usual. OpenJot does the rest.",
	howStepTitles: Object.freeze([
		"Slips in your album",
		"Logged and sorted",
		"The summary, at once",
	] as const),
	howStepCopies: Object.freeze([
		"OpenJot reads the QR and Thai text on-device, up to a year back.",
		"247 merchant rules sort it for you. Fix a category once and it remembers.",
		"Totals by category, and what's left in the budget per day.",
	] as const),
	howSlipTitle: "Paid",
	howSlipAmount: "฿30.00",
	howSlipTo: "Chicken rice shop",
	howSlipMeta: "12 Oct · 12:14 · Ref 0153•••X7Q",
	howRowNames: Object.freeze(["Cafe Amazon coffee", "Chicken rice", "BTS"] as const),
	howRowCategories: Object.freeze(["Drinks", "Food", "Travel"] as const),
	howRowAmounts: Object.freeze(["−฿65", "−฿30", "−฿44"] as const),
	howSummaryTitle: "Spent this month",
	howSummaryTotal: "฿8,450",
	howBarLabels: Object.freeze(["Food", "Travel", "Drinks"] as const),
	howBarValues: Object.freeze(["38%", "24%", "12%"] as const),
	howStatValues: Object.freeze(["20", "1 year", "247", "0"] as const),
	howStatLabels: Object.freeze([
		"banking and wallet apps it reads",
		"of slips it can read back",
		"built-in merchant rules",
		"servers holding your money data",
	] as const),
	howSampleNote: "Illustrated with sample data",
	howSlipAlt: "Sample transfer slip: paid 30 baht to a chicken rice shop",
	howRowsAlt: "Three sample records the app logged and sorted",
	howSummaryAlt: "This month's spending, split by category as bars",
})
