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
		"No typing — slips are read on your phone. A year back when offered; 3 months automatically, slips still in album.",
		"279 built-in rules, from 7-Eleven to BTS. Fix a category once; OpenJot remembers.",
		"Transfers to yourself aren't spending — spotted by your name, or an account you teach OpenJot.",
		"Left per day, plus 6 months compared — this month included.",
		"Paid for a friend? Mark it out of budget — it won't count against yours.",
		"Import password-protected PDF e-statements — KBank, SCB, KTC, Krungsri, BBL, ttb, UOB, AEON.",
		"No slip? Type it by hand — 120+35 sums itself.",
		"Tag #trip or #work, then sum by tag. No cap.",
		"Set a record recurring — rent, internet, subscriptions, handled monthly.",
		"Track who owes you, who you owe, and close it when paid back.",
		"Stocks, Thai or US, and funds — in an investment wallet beside your banks.",
		"CSV/JSON export — JSON is your backup — plus a widget, fingerprint lock and themes.",
	] as const),
	capabilityShotAlts: Object.freeze([
		"The Bank Slips & Auto-Scan screen: Re-parse & Attach Existing Slips and Import card statement buttons, Allow Shared Album, the Owner Names field for the self-transfer matcher, and Configure all 20 Thai banks (3/20)",
		"The Budgets screen: Summary, Compare and Budgets tabs with Budgets selected, and the Total spending card with its spent gauge, what's remaining, and both average-per-day figures",
		"The Info screen's Privacy & Reminders rows: App lock first, then Daily reminder, Share anonymous usage stats and Update investment prices, each with its switch",
	] as const),
	capabilityShotNote: "Demo screenshot, with sample data.",
})
