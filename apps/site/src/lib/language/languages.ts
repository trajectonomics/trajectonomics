import { isLanguage, LANGUAGE_CHOICE_PARAM } from "@trajectonomics/language"
import { SITE_ORIGIN } from "../site"
import type { Dictionary } from "./dictionary"
import { ENGLISH } from "./en"
import { type Language, type LanguageEntry, languageError, ROOT_LANGUAGE } from "./language"
import { THAI } from "./th"

/** Every Language the Site speaks. A further Language is one Dictionary file and one entry here. */
export const LANGUAGES: readonly LanguageEntry[] = Object.freeze([THAI, ENGLISH])

/** The English home's address, which every Language's home is an alternate of. */
export const CLEAN_URL = "/"

/** That address on the Site's own origin, the absolute form canonical and `x-default` need. */
export const ABSOLUTE_CLEAN_URL = `${SITE_ORIGIN}${CLEAN_URL}`

/** The config entry of one Language. */
export function languageEntry(language: Language): LanguageEntry {
	const entry = LANGUAGES.find((candidate) => candidate.language === language)
	if (entry === undefined) throw languageError("language")
	return entry
}

/** The Dictionary of one Language. */
export function dictionaryFor(language: Language): Dictionary {
	return languageEntry(language).dictionary
}

/** Every Language except `language`, in the order the switcher lists them. */
export function otherLanguages(language: Language): readonly LanguageEntry[] {
	const own = languageEntry(language)
	return Object.freeze(LANGUAGES.filter((entry) => entry.language !== own.language))
}

/** The Language a code names, or `undefined` when the Site does not speak it. */
export function spokenLanguage(code: string | null | undefined): Language | undefined {
	const value = code?.trim().toLowerCase()
	return isLanguage(value) ? value : undefined
}

/** The asset path one Language's home is built at, relative to the assets root. */
export function languageHomePath(language: Language): string {
	const { buildPath } = languageEntry(language)
	return buildPath === "" ? CLEAN_URL : `/${buildPath}/`
}

/** The built file one Language's home is written to, relative to the assets root. */
export function languageHomeFile(language: Language): string {
	const { buildPath } = languageEntry(language)
	return buildPath === "" ? "index.html" : `${buildPath}/index.html`
}

/**
 * One Language's home as an absolute URL, under its build path. The root Language's build path is
 * the assets root, so its URL is the Site's address; a caller that forbids a build path must skip it
 * and use `languageEntry(language).buildPath !== ""` to tell the two apart. Derived rather than
 * written out, so such a rule keeps working after a build path is renamed.
 */
export function languageBuildUrl(language: Language): string {
	return `${SITE_ORIGIN}${languageHomePath(language)}`
}

/**
 * One page's path in one Language, from its English address (ADR 0047). The English address is the
 * page's own; every other Language sits under its build path, so `/openjot/` is `/th/openjot/` in Thai.
 */
export function localizedPath(language: Language, englishPath: string): string {
	const { buildPath } = languageEntry(language)
	return buildPath === "" ? englishPath : `/${buildPath}${englishPath}`
}

/** The same page in one Language as an absolute URL on the Site's origin: its canonical and `og:url`. */
export function localizedUrl(language: Language, englishPath: string): string {
	return `${SITE_ORIGIN}${localizedPath(language, englishPath)}`
}

/** One `hreflang` alternate of a page: the Language it names and the absolute URL it points at. */
export interface PageAlternate {
	readonly hreflang: string
	readonly href: string
}

/**
 * The alternates one page names: one per Language at its own URL, and `x-default` at the English URL,
 * so a crawler that reads any of them finds every other copy of the page (ADR 0047).
 */
export function pageAlternates(englishPath: string): readonly PageAlternate[] {
	return Object.freeze([
		...LANGUAGES.map((entry) => ({
			hreflang: entry.language,
			href: localizedUrl(entry.language, englishPath),
		})),
		{ hreflang: "x-default", href: localizedUrl(ROOT_LANGUAGE, englishPath) },
	])
}

/** The Language choice link: it stores one Language as the visitor's choice, then goes to that Language's page. */
export function languageChoiceLink(language: Language, address: string = CLEAN_URL): string {
	return `${localizedPath(language, address)}?${LANGUAGE_CHOICE_PARAM}=${encodeURIComponent(language)}`
}
