import { OPENJOT_SUPPORTED_APPS } from "../site/openjot"
import { ENGLISH_OPENJOT_FAQ } from "./en-openjot-faq"
import { ENGLISH_OPENJOT_PRIVACY } from "./en-openjot-privacy"
import { ENGLISH_OPENJOT_TESTER_PROGRESS, ENGLISH_OPENJOT_TESTERS } from "./en-openjot-testers"
import type { OpenJotDictionary, OpenJotLanguageEntry } from "./openjot-dictionary"

/** The English words of the OpenJot page, ported from the app's own landing page (ADR 0032). */
const ENGLISH_OPENJOT_DICTIONARY: OpenJotDictionary = Object.freeze({
	documentTitle: "OpenJot — free Thai expense tracker for Android",
	description:
		"OpenJot is a free Android app that reads the bank slips on your phone and logs your spending, sorted by category. No sign-up, no ads.",
	heroHeadingPrefix: "You pay.",
	heroHeadingAccent: "OpenJot jots it down.",
	heroLede:
		"An Android app that reads the slips on your phone and logs every expense. Free, no sign-up, no ads.",
	inAppTitle: "Opened inside Instagram, LINE or Facebook?",
	inAppText:
		"Tap ⋮ or ⋯ at the top right and choose “Open in browser” before you join the test. Google sign-in only works there.",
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
	supportedAppsLabel: "Works with",
	supportedApps: OPENJOT_SUPPORTED_APPS,
	...ENGLISH_OPENJOT_PRIVACY,
	...ENGLISH_OPENJOT_TESTERS,
	...ENGLISH_OPENJOT_TESTER_PROGRESS,
	...ENGLISH_OPENJOT_FAQ,
	closingHeading: "Let OpenJot start jotting today",
})

/** English's OpenJot page: the root language's build path under `openjot/`. */
export const ENGLISH_OPENJOT: OpenJotLanguageEntry = Object.freeze({
	language: "en",
	buildPath: "",
	dictionary: ENGLISH_OPENJOT_DICTIONARY,
})
