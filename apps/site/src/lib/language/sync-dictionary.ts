import { SYNC_PATH } from "../site"
import { ENGLISH_SYNC } from "./en-sync"
import type { Language } from "./language"
import { THAI_SYNC } from "./th-sync"

/** Every string the Sync page shows, the same keys in every Language. */
export interface SyncDictionary {
	/** The document title: what a tab and a search result show. */
	readonly documentTitle: string
	/** One line of summary, for a search result, a shared link and the share image. */
	readonly description: string
	/** The headline up to its accent: the plain run before the highlighted words. */
	readonly heroHeadingPrefix: string
	/** The words of the headline the accent colour highlights. */
	readonly heroHeadingAccent: string
	/** The status pill under the headline, and the paragraph that sits there. */
	readonly comingSoon: string
	/** What the picture shows, for a reader who cannot see it. */
	readonly pictureAlt: string
	/** The caption under the picture. */
	readonly pictureCaption: string
	/** The unit beside the monthly price, such as `/ month` or `+ VAT / เดือน`. */
	readonly priceMonthlyUnit: string
	/** The word before the yearly price, such as `or ` or `หรือ `. */
	readonly priceYearlyLead: string
	/** The unit after the yearly price, up to the free months, such as ` / year · `. */
	readonly priceYearlyUnit: string
	/** The free months the yearly price carries, which the page emphasises. */
	readonly priceYearlyFree: string
	readonly waitlistCta: string
	readonly waitlistNote: string
	/** Three claim titles, in the order the page lists them. */
	readonly pointTitles: readonly string[]
	/** The line before the self-hosting link. */
	readonly selfHostLead: string
	/** The self-hosting link's text. */
	readonly selfHostLink: string
	readonly faqSummary: string
	readonly faqAnswer: string
}

/** The Sync page's build path and words for one Language. */
export interface SyncLanguageEntry {
	readonly language: Language
	/** The Language's build path under `sync/`, relative to the assets root. */
	readonly buildPath: string
	readonly dictionary: SyncDictionary
}

/** Every Language the Sync page is built in. A further Language is one file and one entry here. */
export const SYNC_LANGUAGES: readonly SyncLanguageEntry[] = Object.freeze([THAI_SYNC, ENGLISH_SYNC])

/** The config entry of one Language's Sync page. */
export function syncEntry(language: Language): SyncLanguageEntry {
	const entry = SYNC_LANGUAGES.find((candidate) => candidate.language === language)
	if (entry === undefined) throw new Error(`the Sync page has no ${language} entry`)
	return entry
}

/** The Sync page's words for one Language. */
export function syncDictionaryFor(language: Language): SyncDictionary {
	return syncEntry(language).dictionary
}

/** The built file the Sync page is written to, relative to the assets root. */
export function syncBuildFile(language: Language): string {
	const { buildPath } = syncEntry(language)
	return buildPath === "" ? "sync/index.html" : `${buildPath}/sync/index.html`
}

/** The asset path the Worker fetches the Sync page from, relative to its origin. */
export function syncAssetPath(language: Language): string {
	const { buildPath } = syncEntry(language)
	return buildPath === "" ? SYNC_PATH : `/${buildPath}${SYNC_PATH}`
}
