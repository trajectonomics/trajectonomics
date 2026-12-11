import { ENGLISH_OPENJOT } from "./en-openjot"
import type { Language } from "./language"
import type { OpenJotTestersWords } from "./openjot-words"
import { THAI_OPENJOT } from "./th-openjot"

/** Every string the OpenJot page shows, the same keys in every Language. */
export interface OpenJotDictionary extends OpenJotTestersWords {
	/** The document title: what a tab and a search result show. */
	readonly documentTitle: string
	/** One line of summary, for a search result and a shared link. */
	readonly description: string
	/** The headline up to its accent: the plain run before the highlighted words. */
	readonly heroHeadingPrefix: string
	/** The words of the headline the accent colour highlights. */
	readonly heroHeadingAccent: string
	/** The small label above the headline: the kind of product the page is about. */
	readonly heroEyebrow: string
	/** The one sentence under the headline: what the app does. */
	readonly heroLede: string
	/** The tester goal's label, the progress bar's accessible name. */
	readonly testerProgressEyebrow: string
	/** The count the bar shows, with `{current}` and `{goal}` filled from the snapshot. */
	readonly testerProgressCount: string
	/** The same count in words for a screen reader, with `{current}` and `{goal}` filled. */
	readonly testerProgressAria: string
	/** The in-app browser note above the hero: how to leave Instagram, LINE or Facebook. */
	readonly inAppTitle: string
	readonly inAppText: string
	/** The Demo phone's start link: the app loads when it is clicked, like the home's live window. */
	readonly demoStart: string
	/** The one-line hint under the Demo phone: it is live, with sample data. */
	readonly demoHint: string
	/** The link under the Demo phone that opens the app full screen. */
	readonly demoOpen: string
	/** The accessible name of the Demo's iframe. */
	readonly demoFrameTitle: string
	/** The Demo phone's poster: the app's home screen, for a reader who cannot see it. */
	readonly phoneAlt: string
	/** Four short items under the hero, in order; each is plain text, not a heading (ADR 0049). */
	readonly featureTitles: readonly [string, string, string, string]
	/** The line before the banking apps' names. */
	readonly supportedAppsLabel: string
	/** The banking apps whose slips the app reads. */
	readonly supportedApps: readonly string[]
	/** The link to the app's privacy policy. */
	readonly privacyPolicyLink: string
	/** The link to the app's terms of service. */
	readonly termsLink: string
	/** The link to the OpenJot guides on the blog: the FAQ the page no longer shows (ADR 0049). */
	readonly guidesLink: string
	readonly howEyebrow: string
	readonly howHeading: string
	/** One short sentence under the heading: pay as usual, the app does the rest. */
	readonly howLede: string
	/** Three walkthrough step titles, in order; each is plain text, not a heading (ADR 0053). */
	readonly howStepTitles: readonly string[]
	/** One sentence per step, in the same order. */
	readonly howStepCopies: readonly string[]
	/** The line under the steps: the screenshots use sample data. */
	readonly howSampleNote: string
	/** The three pictures' text equivalents, for a reader who cannot see them, in step order. */
	readonly howSlipAlt: string
	readonly howRowsAlt: string
	readonly howSummaryAlt: string
	readonly galleryEyebrow: string
	readonly galleryHeading: string
	/** One short sentence under the heading: the rest of the app, in six screens. */
	readonly galleryLede: string
	/** Six screen titles, in the strip's order; each is plain text, not a heading (ADR 0053). */
	readonly galleryTitles: readonly string[]
	/** One sentence per screen, in the same order. */
	readonly galleryCopies: readonly string[]
	/** The six pictures' text equivalents, for a reader who cannot see them, in strip order. */
	readonly galleryShotAlts: readonly string[]
	readonly capabilitiesEyebrow: string
	readonly capabilitiesHeading: string
	/** Twelve capability titles, in order; each is plain text, not a heading (ADR 0012, ADR 0053). */
	readonly capabilityTitles: readonly string[]
	/** One sentence per capability, in the same order. */
	readonly capabilityCopies: readonly string[]
	/** The three wide cards' screenshot alt texts, in card order: slips, budgets, then app lock. */
	readonly capabilityShotAlts: readonly string[]
	/** The line under the wide card's screenshot: the Demo, with sample data. */
	readonly capabilityShotNote: string
	readonly reviewEyebrow: string
	readonly reviewHeading: string
	/** The founder's public post about the out-of-budget feature, quoted on the page (ADR 0053). */
	readonly reviewQuote: string
	readonly reviewAuthor: string
	/** The link under the quote, to the post itself. */
	readonly reviewLinkLabel: string
}

/** The OpenJot page's build path and words for one Language. */
export interface OpenJotLanguageEntry {
	readonly language: Language
	/** The Language's build path under `openjot/`, relative to the assets root. */
	readonly buildPath: string
	readonly dictionary: OpenJotDictionary
}

/** Every Language the OpenJot page is built in. A further Language is one file and one entry here. */
export const OPENJOT_LANGUAGES: readonly OpenJotLanguageEntry[] = Object.freeze([
	THAI_OPENJOT,
	ENGLISH_OPENJOT,
])

/** The config entry of one Language's OpenJot page. */
export function openJotEntry(language: Language): OpenJotLanguageEntry {
	const entry = OPENJOT_LANGUAGES.find((candidate) => candidate.language === language)
	if (entry === undefined) throw new Error(`the OpenJot page has no ${language} entry`)
	return entry
}

/** The OpenJot page's words for one Language. */
export function openJotDictionaryFor(language: Language): OpenJotDictionary {
	return openJotEntry(language).dictionary
}

/** The built file the OpenJot page is written to, relative to the assets root. */
export function openJotBuildFile(language: Language): string {
	const { buildPath } = openJotEntry(language)
	return buildPath === "" ? "openjot/index.html" : `${buildPath}/openjot/index.html`
}

/** The asset path the Worker fetches the OpenJot page from, relative to its origin. */
export function openJotAssetPath(language: Language): string {
	const { buildPath } = openJotEntry(language)
	return buildPath === "" ? "/openjot/" : `/${buildPath}/openjot/`
}

export type {
	OpenJotCapabilitiesWords,
	OpenJotGalleryWords,
	OpenJotHowWords,
	OpenJotReviewWords,
	OpenJotTestersWords,
} from "./openjot-words"
