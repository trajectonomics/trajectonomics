import { PLATFORM_PATH } from "../site"
import { ENGLISH_PLATFORM } from "./en-platform"
import type { Language } from "./language"
import { THAI_PLATFORM } from "./th-platform"

/** Every string the Platform page shows, the same keys in every Language. */
export interface PlatformDictionary {
	/** The document title: what a tab and a search result show. */
	readonly documentTitle: string
	/** One line of summary, for a search result, a shared link and the share image. */
	readonly description: string
	/** The hero's mono label: the page's name. */
	readonly eyebrow: string
	/** The headline up to its accent: the plain run before the highlighted words. */
	readonly heroHeadingPrefix: string
	/** The words of the headline the accent colour highlights. */
	readonly heroHeadingAccent: string
	/** The sentence under the headline, before the picture of the apps. */
	readonly heroSubline: string
	/** What the picture shows, for a reader who cannot see it: the apps and what each sends. */
	readonly appsLabel: string
	/** The row label of what an app sends to us from the person's records. */
	readonly recordsLabel: string
	/** The row label of the usage counts an app sends. */
	readonly usageLabel: string
	/** The row label of what an app sends for the account. */
	readonly accountLabel: string
	/** OpenRetire's name, as its card heads it. */
	readonly openRetireName: string
	/** What OpenRetire ships as, under its name. */
	readonly openRetireKind: string
	/** OpenJot's name, as its card heads it. */
	readonly openJotName: string
	/** What OpenJot ships as, under its name. */
	readonly openJotKind: string
	/** The website's name, as its card heads it. */
	readonly websiteName: string
	/** The website's address, under its name. */
	readonly websiteKind: string
	/** The word a records row shows when the app sends none. */
	readonly never: string
	/** The word a usage or account row shows when the app sends nothing. */
	readonly none: string
	/** OpenRetire's usage row: on by default, and the command that turns it off. */
	readonly openRetireUsage: string
	/** OpenJot's usage row: off until the person turns it on. */
	readonly openJotUsage: string
	/** OpenJot's account row: only for a person who signs in. */
	readonly openJotAccount: string
	/** The website's usage row: a count with no cookie, and an id only on Allow. */
	readonly websiteUsage: string
	/** The one thing the website keeps that no card row names: the email a sign-up form takes. */
	readonly websiteFormNote: string
	/** The line before the two links that spell the details out. */
	readonly detailsLead: string
	/** The link to OpenJot's own privacy policy. */
	readonly openJotPolicyLink: string
	/** The link to OpenRetire's usage counts and how to turn them off. */
	readonly openRetireTelemetryLink: string
	/** The small label above the Why section. */
	readonly whyEyebrow: string
	/** The Why section's `h2`. */
	readonly whyHeading: string
	/** The two things the page explains, in the order it lists them. */
	readonly whyTitles: readonly string[]
	/** One sentence under each title, in the same order. */
	readonly whyCopies: readonly string[]
	/** The small label above the platform's parts. */
	readonly platformEyebrow: string
	/** The platform section's `h2`. */
	readonly platformHeading: string
	/** One line under the platform heading. */
	readonly platformLede: string
	/** The platform's four parts, in the order the page lists them. */
	readonly platformParts: readonly string[]
	/** The badge beside a part that has not shipped. */
	readonly comingSoon: string
	/** The filled action that opens the account. */
	readonly accountCta: string
	/** The outlined action that opens the platform's privacy policy. */
	readonly privacyPolicyLink: string
	/** The line naming who holds the data, before the contact address. */
	readonly controllerLead: string
	/** The small label above the self-hosting section. */
	readonly selfHostEyebrow: string
	/** The self-hosting section's `h2`. */
	readonly selfHostHeading: string
	/** One line under the self-hosting heading: what the apps need, and what may be run. */
	readonly selfHostLede: string
	/** The `platform` server mode: the person's server with Trajectonomics accounts. */
	readonly modePlatform: string
	/** The `none` server mode: no accounts at all. */
	readonly modeNone: string
	/** The line stating that opt-in usage counts still reach us with a self-hosted server. */
	readonly selfHostOptIn: string
	/** The line stating that a build with no platform at all is planned. */
	readonly selfHostNoPlatform: string
	/** The line stating that the servers are not released yet. */
	readonly selfHostStatus: string
	/** The line stating what the OpenJot MCP server sends, and where its decrypted cache sits. */
	readonly selfHostMcp: string
	/** The link that follows the sync server's work. */
	readonly selfHostLink: string
}

/** The Platform page's build path and words for one Language. */
export interface PlatformLanguageEntry {
	readonly language: Language
	/** The Language's build path under `platform/`, relative to the assets root. */
	readonly buildPath: string
	readonly dictionary: PlatformDictionary
}

/** Every Language the Platform page is built in. A further Language is one file and one entry here. */
export const PLATFORM_LANGUAGES: readonly PlatformLanguageEntry[] = Object.freeze([
	THAI_PLATFORM,
	ENGLISH_PLATFORM,
])

/** The config entry of one Language's Platform page. */
export function platformEntry(language: Language): PlatformLanguageEntry {
	const entry = PLATFORM_LANGUAGES.find((candidate) => candidate.language === language)
	if (entry === undefined) throw new Error(`the Platform page has no ${language} entry`)
	return entry
}

/** The Platform page's words for one Language. */
export function platformDictionaryFor(language: Language): PlatformDictionary {
	return platformEntry(language).dictionary
}

/** The built file the Platform page is written to, relative to the assets root. */
export function platformBuildFile(language: Language): string {
	const { buildPath } = platformEntry(language)
	return buildPath === "" ? "platform/index.html" : `${buildPath}/platform/index.html`
}

/** The asset path the Worker fetches the Platform page from, relative to its origin. */
export function platformAssetPath(language: Language): string {
	const { buildPath } = platformEntry(language)
	return buildPath === "" ? PLATFORM_PATH : `/${buildPath}${PLATFORM_PATH}`
}
