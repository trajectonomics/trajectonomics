import { type LanguageTag, parseAcceptLanguage } from "./accept-language"
import { DEFAULT_LANGUAGE, NO_BROWSER_LANGUAGE_ABROAD } from "./config"
import { COUNTRIES, LANGUAGES, type Language } from "./languages"

/** The Language the best positive tag names; a higher quality wins, the first listed tag a tie. */
function languageByQuality(tags: readonly LanguageTag[]): Language | undefined {
	let best: { readonly language: Language; readonly quality: number } | undefined
	for (const tag of tags) {
		if (tag.quality <= 0) continue
		const language = LANGUAGES.find((candidate) => candidate === tag.subtag)
		if (language === undefined) continue
		if (best === undefined || tag.quality > best.quality) {
			best = { language, quality: tag.quality }
		}
	}
	return best?.language
}

/** Whether a tag rejects a Language outright. */
function rejected(tags: readonly LanguageTag[], language: Language): boolean {
	return tags.some((tag) => tag.subtag === language && tag.quality <= 0)
}

/** The Language a country chooses, unless a tag rejects that Language outright. */
function languageByCountry(
	tags: readonly LanguageTag[],
	country: string | null,
): Language | undefined {
	const code = country?.trim().toUpperCase()
	if (code === undefined || code.length === 0) return undefined
	const language = LANGUAGES.find((candidate) => COUNTRIES[candidate].includes(code))
	if (language === undefined) return undefined
	return rejected(tags, language) ? undefined : language
}

/** Whether the header names no Language at all: missing, empty, or nothing but a wildcard. */
function namesNoLanguage(tags: readonly LanguageTag[]): boolean {
	return tags.every((tag) => tag.subtag === "*")
}

/** Whether a country header names a country: not missing, empty, unknown (`XX`) or anonymised (`T1`). */
function isKnownCountry(code: string | undefined): code is string {
	return code !== undefined && code.length > 0 && code !== "XX" && code !== "T1"
}

/** The English a visitor abroad gets when their browser names no Language, so a crawler stays in English. */
function languageAbroad(
	tags: readonly LanguageTag[],
	country: string | null,
): Language | undefined {
	const code = country?.trim().toUpperCase()
	if (!namesNoLanguage(tags) || !isKnownCountry(code)) return undefined
	const claimed = LANGUAGES.some((language) => COUNTRIES[language].includes(code))
	return claimed ? undefined : NO_BROWSER_LANGUAGE_ABROAD
}

/** The default Language, or the first Language a rejection leaves standing. */
function languageByDefault(tags: readonly LanguageTag[], defaultLanguage: Language): Language {
	if (!rejected(tags, defaultLanguage)) return defaultLanguage
	return LANGUAGES.find((language) => !rejected(tags, language)) ?? defaultLanguage
}

/**
 * The Language a request is answered in: the stored choice, else the best browser tag, else the
 * country, else English for a known foreign country with no browser language, else the default.
 */
export function chooseLanguage(
	stored: Language | undefined,
	acceptLanguage: string | null,
	country: string | null,
	defaultLanguage: Language = DEFAULT_LANGUAGE,
): Language {
	if (stored !== undefined) return stored
	const tags = parseAcceptLanguage(acceptLanguage)
	return (
		languageByQuality(tags) ??
		languageByCountry(tags, country) ??
		languageAbroad(tags, country) ??
		languageByDefault(tags, defaultLanguage)
	)
}
