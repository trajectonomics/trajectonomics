import type { OpenJotHowWords } from "./openjot-dictionary"

/**
 * The English words of the OpenJot page's walkthrough: a slip becomes a record, then a summary.
 * The pictures are screenshots of the app Demo, cut on the app's own borders, carrying sample data
 * only, and say so under the steps (ADR 0053). Each step's sentence states only what its picture shows.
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
		"Two ways in from your album: scan E-slips, or import a slip photo.",
		"Today's spending, each record sorted into its category.",
		"Totals by category, at a glance.",
	] as const),
	howSampleNote: "Screenshots from the app Demo, with sample data",
	howSlipAlt:
		"The app's Info screen: Scan E-Slips and Import Slip Photo buttons at the top, then How to use, Account, Sync, Appearance & Theme and Calendar Settings rows, and the Bank Slips & Auto-Scan row at the bottom",
	howRowsAlt: "Today's records sorted into categories, with amounts",
	howSummaryAlt:
		"Spending total and a treemap of categories by share, with By Category and By Tag tabs below it and the top categories listed under them",
})
