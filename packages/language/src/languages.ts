/** The code of a Language the rule speaks. */
export type Language = "en" | "th"

/** Every Language the rule speaks, in the order a rejected default falls back through them. */
export const LANGUAGES: readonly Language[] = Object.freeze(["en", "th"])

/** The countries that choose a Language: Thailand is Thai, and no other country chooses one. */
export const COUNTRIES: Readonly<Record<Language, readonly string[]>> = Object.freeze({
	en: Object.freeze([]),
	th: Object.freeze(["TH"]),
})

/** Whether a value is a Language the rule speaks. */
export function isLanguage(value: string | null | undefined): value is Language {
	return value !== null && value !== undefined && LANGUAGES.some((language) => language === value)
}
