import { OPENJOT_SUPPORTED_APPS } from "../site/openjot"
import { ENGLISH_OPENJOT_FAQ } from "./en-openjot-faq"
import { ENGLISH_OPENJOT_PRIVACY } from "./en-openjot-privacy"
import { ENGLISH_OPENJOT_TESTER_PROGRESS, ENGLISH_OPENJOT_TESTERS } from "./en-openjot-testers"
import type { OpenJotDictionary, OpenJotLanguageEntry } from "./openjot-dictionary"

/** The English words of the OpenJot page, ported from the app's own landing page (ADR 0032). */
const ENGLISH_OPENJOT_DICTIONARY: OpenJotDictionary = Object.freeze({
	documentTitle: "OpenJot — free Thai expense tracker for Android",
	description:
		"OpenJot is a free, open-source Android app that reads Thai bank slips and turns them into an expense diary on your phone, with no sign-up.",
	heroHeadingPrefix: "You pay.",
	heroHeadingAccent: "OpenJot jots it down.",
	heroLede:
		"An Android app that reads the slips on your phone and logs every expense. Free, no sign-up, no ads.",
	downloadCta: "Download the app",
	inAppTitle: "Opened inside Instagram, LINE or Facebook?",
	inAppText:
		"Tap ⋮ or ⋯ at the top right and choose “Open in browser” before you download. The download works more reliably there.",
	demoStart: "Try the app",
	demoHint: "Live app, sample data. Add a record, scan a slip.",
	demoOpen: "Open full screen",
	demoFrameTitle: "OpenJot with sample data",
	phoneAlt: "Home: a timeline of the day's expenses, each with a category",
	featuresEyebrow: "Features",
	featuresHeading: "What OpenJot can do",
	featureTitles: Object.freeze([
		"Reads slips from 20 apps",
		"Sorts itself",
		"Spots your own transfers",
		"Budgets",
		"Credit card statements",
		"Export CSV/JSON",
	] as const),
	featureCopies: Object.freeze([
		"K PLUS, SCB EASY, Krungthai NEXT, MAKE, TrueMoney, Dime! and more. It reads the slip QR and the Thai text with on-device OCR.",
		"247 built-in merchant rules, from 7-Eleven to BTS. Fix a category once and OpenJot remembers it next time.",
		"Moving money between your own banks isn't spending. OpenJot can tell, and doesn't count it twice.",
		"A donut by category or tag, a 6-month comparison, and budgets that tell you what you can still spend per day.",
		"Import password-protected PDF e-statements from KBank, SCB, KTC, Krungsri, BBL, ttb, UOB and AEON.",
		"Export to CSV or JSON any time. Thai or English, pink or black and orange.",
	] as const),
	supportedAppsLabel: "Works with",
	supportedApps: OPENJOT_SUPPORTED_APPS,
	...ENGLISH_OPENJOT_PRIVACY,
	...ENGLISH_OPENJOT_TESTERS,
	...ENGLISH_OPENJOT_TESTER_PROGRESS,
	...ENGLISH_OPENJOT_FAQ,
	closingHeading: "Let OpenJot start jotting today",
	closingLede: "Free, open source, and every record stays on your phone.",
})

/** English's OpenJot page: the root language's build path under `openjot/`. */
export const ENGLISH_OPENJOT: OpenJotLanguageEntry = Object.freeze({
	language: "en",
	buildPath: "",
	dictionary: ENGLISH_OPENJOT_DICTIONARY,
})
