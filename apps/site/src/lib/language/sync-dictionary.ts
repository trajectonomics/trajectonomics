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
	/** The sentence under the headline, before the price. */
	readonly heroSubline: string
	/** The status run in the hero's pill. */
	readonly comingSoon: string
	/** The promise beside the status in the hero's pill. */
	readonly encryptedLabel: string
	/** What the picture shows, for a reader who cannot see it. */
	readonly pictureAlt: string
	/** The caption in the picture's window bar. */
	readonly pictureCaption: string
	/** The unit beside the monthly price, such as `/ month` or `+ VAT / เดือน`. */
	readonly priceMonthlyUnit: string
	/** The word before the yearly price, such as `or ` or `หรือ `. */
	readonly priceYearlyLead: string
	/** The unit after the yearly price, up to the free months, such as ` / year · `. */
	readonly priceYearlyUnit: string
	/** The free months the yearly price carries, which the page emphasises. */
	readonly priceYearlyFree: string
	/** The label above the pricing section. */
	readonly pricingEyebrow: string
	/** The heading of the pricing section, now that it offers two plans. */
	readonly pricingHeading: string
	/** The name of the Sync plan in the pricing card. */
	readonly pricingPlanName: string
	/** The things the Sync plan includes. */
	readonly pricingIncludes: readonly string[]
	/** The Sync plan's account count, beside its people. */
	readonly syncAccounts: string
	/** The name of the Family plan in its pricing card. */
	readonly familyPlanName: string
	/** The Family plan's account count, beside its people. */
	readonly familyAccounts: string
	/** The four things the Family plan includes, in the order listed. */
	readonly familyIncludes: readonly [string, string, string, string]
	/** The label of the Family waitlist button. */
	readonly familyCta: string
	/** The name of the Founding Member plan, beside Sync. */
	readonly founderPlanName: string
	/** The number of Founding Member seats, as a short pill beside the plan's name. */
	readonly founderSeats: string
	/** The one line under the founder's price. */
	readonly founderLede: string
	/** The four things a Founding Member gets, in the order listed. */
	readonly founderIncludes: readonly [string, string, string, string]
	/** The label of the founder's waitlist button. */
	readonly founderCta: string
	/** The note under the founder's button. */
	readonly founderNote: string
	/** The line before the self-host link under the pricing cards. */
	readonly pricingSelfHost: string
	readonly waitlistCta: string
	readonly waitlistNote: string
	/** The outlined action's text, beside the filled waitlist action. */
	readonly selfHostCta: string
	readonly featuresEyebrow: string
	readonly featuresHeading: string
	/** Four feature titles, in the order the page lists them. */
	readonly featureTitles: readonly string[]
	/** One sentence under each feature title, in the same order. */
	readonly featureCopies: readonly string[]
	readonly faqEyebrow: string
	readonly faqHeading: string
	readonly faqQuestions: readonly string[]
	readonly faqAnswers: readonly string[]
	readonly closingEyebrow: string
	readonly closingHeading: string
	readonly closingLede: string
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
