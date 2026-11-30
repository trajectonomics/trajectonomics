export type { LanguageTag } from "./accept-language"
export { parseAcceptLanguage } from "./accept-language"
export { chooseLanguage } from "./choose"
export { DEFAULT_LANGUAGE, NO_BROWSER_LANGUAGE_ABROAD } from "./config"
export {
	LANGUAGE_CHOICE_COOKIE,
	LANGUAGE_CHOICE_DOMAIN,
	LANGUAGE_CHOICE_MAX_AGE_SECONDS,
	languageChoiceCookies,
	languageFromCookie,
} from "./cookie"
export { COUNTRIES, isLanguage, LANGUAGES, type Language } from "./languages"
export { chooseFromPreferences } from "./preferences"
export {
	LANGUAGE_CHOICE_PARAM,
	type LanguageQuery,
	languageChoiceLink,
	languageQueryOf,
} from "./query"
