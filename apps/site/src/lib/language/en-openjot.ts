import { OPENJOT_SUPPORTED_APPS } from "../site/openjot"
import { ENGLISH_OPENJOT_CAPABILITIES } from "./en-openjot-capabilities"
import { ENGLISH_OPENJOT_GALLERY } from "./en-openjot-gallery"
import { ENGLISH_OPENJOT_HOW } from "./en-openjot-how"
import { ENGLISH_OPENJOT_REVIEW } from "./en-openjot-review"
import { ENGLISH_OPENJOT_TESTER_PROGRESS, ENGLISH_OPENJOT_TESTERS } from "./en-openjot-testers"
import type { OpenJotDictionary, OpenJotLanguageEntry } from "./openjot-dictionary"

/** The English words of the OpenJot page, ported from the app's own landing page (ADR 0032). */
const ENGLISH_OPENJOT_DICTIONARY: OpenJotDictionary = Object.freeze({
	documentTitle: "OpenJot — free Thai expense tracker for Android",
	description:
		"OpenJot is a free Android app that reads the bank slips on your phone and logs your spending, sorted by category. No sign-up, no ads.",
	heroHeadingPrefix: "You pay.",
	heroHeadingAccent: "OpenJot jots it down.",
	heroEyebrow: "Android app",
	heroLede: "Reads your bank slips and logs the spending on them.",
	inAppTitle: "Opened inside Instagram, LINE or Facebook?",
	inAppText:
		"Tap ⋮ or ⋯ at the top right and choose “Open in browser” before you join the test. Google sign-in only works there.",
	demoStart: "Try the app",
	demoHint: "Live app, sample data.",
	demoOpen: "Open full screen",
	demoFrameTitle: "OpenJot with sample data",
	phoneAlt: "Home: a timeline of the day's expenses, each with a category",
	featureTitles: Object.freeze([
		"Slips become records",
		"Sorts itself",
		"On your phone by default",
		"Free, no ads",
	] as const),
	supportedAppsLabel: "Works with",
	supportedApps: OPENJOT_SUPPORTED_APPS,
	privacyPolicyLink: "Privacy policy",
	termsLink: "Terms of service",
	guidesLink: "OpenJot guides",
	...ENGLISH_OPENJOT_TESTERS,
	...ENGLISH_OPENJOT_TESTER_PROGRESS,
	...ENGLISH_OPENJOT_HOW,
	...ENGLISH_OPENJOT_GALLERY,
	...ENGLISH_OPENJOT_CAPABILITIES,
	...ENGLISH_OPENJOT_REVIEW,
})

/** English's OpenJot page: the root language's build path under `openjot/`. */
export const ENGLISH_OPENJOT: OpenJotLanguageEntry = Object.freeze({
	language: "en",
	buildPath: "",
	dictionary: ENGLISH_OPENJOT_DICTIONARY,
})
