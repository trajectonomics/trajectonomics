/** Every string one Language shows. Every Language has the same keys (`GLOSSARY.md`). */
import type { LiveDemoWords } from "./live-demo-dictionary"
import type { ShareWords } from "./share-dictionary"

export interface Dictionary extends LiveDemoWords, ShareWords {
	/** The document title of this Language's home: what a tab and a search result show. */
	readonly documentTitle: string
	/** This Language's home one line of summary, for a search result and a shared link. */
	readonly description: string
	/** The Language's own name, the visible label of its switcher link on the other home. */
	readonly languageName: string
	/** The short label of the current Language, the Language menu's summary. */
	readonly languageSwitchLabel: string
	/** The Language and phone menus' accessible names ("Language", "Menu"; "ภาษา", "เมนู"). */
	readonly languageMenuLabel: string
	readonly menuLabel: string
	/** The hero headline up to its accent: the plain run before the highlighted words. */
	readonly heroHeadingPrefix: string
	/** The words of the headline the accent colour highlights, last in the line. The headline does not move. */
	readonly heroHeadingAccent: string
	readonly heroSubline: string
	/** Hero primary link label: the words that take the visitor to the download section. */
	readonly heroDownload: string
	/** The small label above the hero's headline: the kind of product the page is about. */
	readonly heroEyebrow: string
	/** The hero's text link to the hosted Demo, after the primary download link. */
	readonly heroDemoLink: string
	/** The three short trust facts under the hero, in order: what the desktop app is, in a few words. */
	readonly heroTrust: readonly string[]
	readonly docsLink: string
	/** The header's link to the blog. */
	readonly blogLink: string
	/** The header's link to the data site. */
	readonly dataLink: string
	/** The header's link to the OpenRetire page on the Site. */
	readonly openretireLink: string
	/** The header's link to the OpenJot page on the Site. */
	readonly openjotLink: string
	/** The header's link to the Sync page on the Site. */
	readonly syncLink: string
	/** The header's link to the Platform page on the Site. */
	readonly platformLink: string
	/** The header's Apps group: its name on the bar, which is also its disclosure's accessible name. */
	readonly appsMenuLabel: string
	/** The header's Learn group: its name on the bar, which is also its disclosure's accessible name. */
	readonly learnMenuLabel: string
	/** The line under OpenRetire in the Apps group: what the page is. */
	readonly openretireNote: string
	/** The line under OpenJot in the Apps group: what the page is. */
	readonly openjotNote: string
	/** The line under Sync in the Apps group: what the page is. */
	readonly syncNote: string
	/** The header's one repository link, heard with its star count: the GitHub mark, the count and an arrow. */
	readonly repoLinkLabel: string
	/** The small label above the Features heading. */
	readonly featuresEyebrow: string
	/** The Features section's `h2`. */
	readonly featuresHeading: string
	/**
	 * Five feature titles, in order; each is plain text, not a heading (ADR 0012). The first two head the
	 * section's wide cards, each with a screenshot of the desktop app; the other three are the small cards.
	 */
	readonly featureTitles: readonly string[]
	/** Five feature sentences, one per title and in the same order. */
	readonly featureCopies: readonly string[]
	/** The caption under each wide card's screenshot: the app, running on demo data. */
	readonly featureShotNote: string
	/** The alt text of the two screenshots, in the wide cards' order: the FI date view, then the Tax view. */
	readonly featureShotAlts: readonly [string, string]
	/** The small label above the download section's heading. */
	readonly downloadEyebrow: string
	/** The download section's `h2`. */
	readonly downloadHeading: string
	/** One line under the download heading: the builds are free, and unsigned. */
	readonly downloadLede: string
	/** The badge on the platform group the visitor's system matches, shown only by the highlight script. */
	readonly downloadForYourSystem: string
	/** The three platform groups' names, in the order Linux, Windows, macOS. */
	readonly downloadPlatformLinux: string
	readonly downloadPlatformWindows: string
	readonly downloadPlatformMacos: string
	/** One short note under each platform's name, in the same order: what to expect installing it. */
	readonly downloadLinuxNote: string
	readonly downloadWindowsNote: string
	readonly downloadMacNote: string
	/** The six download buttons' labels, in asset order: Linux `.deb`, AppImage; Windows setup, `.msi`; macOS Apple Silicon, Intel. */
	readonly downloadLinuxDeb: string
	readonly downloadLinuxAppImage: string
	readonly downloadWindowsSetup: string
	readonly downloadWindowsMsi: string
	readonly downloadMacAppleSilicon: string
	readonly downloadMacIntel: string
	/** The verify line's words before its command: where the checksums are. */
	readonly downloadVerify: string
	/** The verify line's command, shown as code. */
	readonly downloadVerifyCommand: string
	/** The verify line's link to the release page: every download, with checksums. */
	readonly downloadAllDownloads: string
	/** The small label above the FAQ heading. */
	readonly faqEyebrow: string
	/** The FAQ section's `h2`. */
	readonly faqHeading: string
	/** The FAQ's questions, in order; each is a disclosure's summary, plain text, not a heading. */
	readonly faqQuestions: readonly string[]
	/** One answer per question, in the same order. */
	readonly faqAnswers: readonly string[]
	readonly licence: string
	readonly org: string
	/** The OpenRetire page's one line of fine print, after its FAQ (ADR 0052). */
	readonly disclaimer: string
	/** The footer's one-line description of the project, beside the wordmark. */
	readonly footerTagline: string
	/** The Docs Portal's link words, which the Answer engine files name; worded apart from the header's. */
	readonly footerDocsLink: string
	/** The banner's landmark name, which a screen reader announces before its text. */
	readonly consentLabel: string
	/** The banner's question: the one cookie it asks for, what it holds and how long it lasts. */
	readonly consentText: string
	/** The banner link that stores the visitor's yes, which reloads the page without the banner. */
	readonly consentAllow: string
	/** The banner link that stores the visitor's no, which keeps the page without a cookie. */
	readonly consentDecline: string
	/** The footer link that clears the choice, so the banner is asked again. */
	readonly footerCookieLink: string
	readonly notFoundHeading: string
	readonly notFoundBody: string
	/** The line the home share card prints above its chart. */
	readonly shareCaption: string
}

/** The literal a string only the owner may write carries until the owner writes it. */
export const OWNER_WRITTEN_PLACEHOLDER = "[OWNER TO WRITE]"

/** The current Language link's accessible name: its visible label, plus the full name when they differ. */
export const currentLanguageName = (dictionary: Dictionary): string =>
	dictionary.languageSwitchLabel === dictionary.languageName
		? dictionary.languageName
		: `${dictionary.languageSwitchLabel} — ${dictionary.languageName}`
