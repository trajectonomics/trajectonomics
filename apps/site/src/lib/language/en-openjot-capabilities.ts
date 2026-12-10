import type { OpenJotCapabilitiesWords } from "./openjot-dictionary"

/**
 * The English words of the OpenJot page's feature list: twelve capabilities the app ships today,
 * the out-of-budget mark among them (ADR 0053). Nothing here names a feature the app lacks.
 */
export const ENGLISH_OPENJOT_CAPABILITIES: OpenJotCapabilitiesWords = Object.freeze({
	capabilitiesEyebrow: "Features",
	capabilitiesHeading: "What OpenJot can do",
	capabilityTitles: Object.freeze([
		"Reads slips from 20 apps",
		"Sorts every record",
		"Spots your own transfers",
		"Monthly and category budgets",
		"Pay for friends, off your budget",
		"Credit card statements",
		"Manual entry, with sums",
		"Unlimited tags",
		"Recurring records",
		"Who owes whom",
		"Stocks and funds in one place",
		"Export, widget and app lock",
	] as const),
	capabilityCopies: Object.freeze([
		"It reads the slip QR and Thai text on-device, no typing — and back up to a year while slips stay in the album.",
		"247 built-in merchant rules, from 7-Eleven to BTS. Fix a category once and OpenJot remembers it.",
		"Moving money between your own banks isn't spending. OpenJot can tell, and doesn't count it twice.",
		"See what you can still spend per day, with a chart by category or tag and a 6-month comparison.",
		"Meal you covered for friends? Mark it out of budget once, and it never counts as your spending this month.",
		"Import password-protected PDF e-statements from KBank, SCB, KTC, Krungsri, BBL, ttb, UOB and AEON.",
		"Cash, no slip? Type the record by hand — 120+35 in the amount field works, sums and all.",
		"Tag anything #trip or #work and summarize by tag. There's no cap on tags.",
		"Rent, internet or subscriptions every month: set them once as recurring records.",
		"Note who owes you and who you owe, then close the balance when it's paid back.",
		"Add Thai or US stocks and funds to an investment wallet, beside your bank accounts.",
		"Export CSV, JSON and a backup file any time. Home-screen widget, fingerprint app lock, pink or black-and-orange themes.",
	] as const),
	capabilityShotAlts: Object.freeze([
		"Top of the app's Info screen: the orange Scan E-Slips button beside Import Slip Photo",
		"The app's Budgets screen: spent rings for the total and category budgets, with what's left per day",
	] as const),
	capabilityShotNote: "The app, with sample data.",
})
