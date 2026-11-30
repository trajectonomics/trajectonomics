import { DEFAULT_LANGUAGE } from "./config"
import { LANGUAGES, type Language } from "./languages"

/** A BCP 47 tag's primary subtag: `th-TH` and `th_TH` both name `th`. */
function primarySubtag(preference: string): string {
	return preference.trim().toLowerCase().split(/[-_]/)[0] ?? ""
}

/**
 * The Language a client shows: the stored choice, else the first preferred Language the rule
 * speaks (the list is in priority order), else the default.
 *
 * A client knows its device's Languages, not the country, so this rule has no country step. It
 * needs none: a Thai country and the default give the same answer.
 */
export function chooseFromPreferences(
	stored: Language | undefined,
	preferences: readonly string[],
	defaultLanguage: Language = DEFAULT_LANGUAGE,
): Language {
	if (stored !== undefined) return stored
	for (const preference of preferences) {
		const subtag = primarySubtag(preference)
		const language = LANGUAGES.find((candidate) => candidate === subtag)
		if (language !== undefined) return language
	}
	return defaultLanguage
}
