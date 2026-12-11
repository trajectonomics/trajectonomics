import type { OpenJotCapabilitiesWords } from "./openjot-dictionary"

/**
 * The English words of the OpenJot page's feature list: twelve capabilities the app ships today,
 * the out-of-budget mark among them (ADR 0053). Nothing here names a feature the app lacks, and
 * every figure is the app's own (279 merchant rules, per `apps/openjot/src-tauri/src/categorizer.rs`).
 */
export const ENGLISH_OPENJOT_CAPABILITIES: OpenJotCapabilitiesWords = Object.freeze({
	capabilitiesEyebrow: "Features",
	capabilitiesHeading: "What OpenJot can do",
	capabilityTitles: Object.freeze([
		"Reads slips from 20 apps",
		"Sorts your spending",
		"Spots your own transfers",
		"Monthly and category budgets",
		"Pay for friends, out of budget",
		"Credit card statements",
		"Manual entry, with sums",
		"Unlimited tags",
		"Recurring records",
		"Who owes whom",
		"Stocks and funds in one place",
		"Export, widget, app lock and themes",
	] as const),
	capabilityCopies: Object.freeze([
		"On-device slip reading, no typing. Choose the 1-year scan when offered; automatic scans reach back up to 3 months, slips still in your album.",
		"279 built-in merchant rules, from 7-Eleven to BTS. Fix a category once; OpenJot remembers.",
		"Your own transfers aren't spending. OpenJot spots ones it recognises — your name on both sides, or a taught account.",
		"What's left per day, and 6 months compared including this month.",
		"Cover a friend's meal? Mark it out of budget once — it doesn't count against your budget.",
		"Import password-protected PDF e-statements from KBank, SCB, KTC, Krungsri, BBL, ttb, UOB and AEON.",
		"No slip? Type by hand: 120+35 in the amount field sums it for you.",
		"Tag anything #trip or #work and summarize by tag. There's no cap on tags.",
		"When you create a record, set it recurring — rent, internet, subscriptions handled monthly.",
		"Note who owes you and who you owe, then close the balance when it's paid back.",
		"Add Thai or US stocks, or funds, to an investment wallet beside your bank accounts.",
		"CSV or JSON export (the JSON file is your backup), a widget, fingerprint lock and themes.",
	] as const),
	capabilityShotAlts: Object.freeze([
		"The Bank Slips & Auto-Scan screen: Re-parse & Attach Existing Slips and Import card statement buttons, Allow Shared Album, the Owner Names field for the self-transfer matcher, and Configure all 20 Thai banks (3/20)",
		"The Budgets screen: Summary, Compare and Budgets tabs with Budgets selected, and the Total spending card with its spent gauge, what's remaining, and both average-per-day figures",
		"The Info screen's Privacy & Reminders rows: App lock first, then Daily reminder, Share anonymous usage stats and Update investment prices, each with its switch",
	] as const),
	capabilityShotNote: "Demo screenshot, with sample data.",
})
