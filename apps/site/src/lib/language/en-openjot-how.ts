import type { OpenJotHowWords } from "./openjot-dictionary"

/**
 * The English words of the OpenJot page's walkthrough: a slip becomes a record, then a summary.
 * The pictures are screenshots of the app Demo and carry sample data only, and say so under the steps (ADR 0053).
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
	howStatValues: Object.freeze(["20", "1 year", "247", "0"] as const),
	howStatLabels: Object.freeze([
		"banking and wallet apps it reads",
		"of slips it can read back",
		"built-in merchant rules",
		"servers holding your money data",
	] as const),
	howSampleNote: "Screenshots from the app Demo, with sample data",
	howSlipAlt: "The app's Info screen: Scan E-Slips and Import Slip Photo buttons at the top",
	howRowsAlt: "Records the app logged and sorted by category, with amounts",
	howSummaryAlt:
		"This month's summary as a category treemap, with income, spending and what's left",
})
