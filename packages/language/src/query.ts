import { isLanguage, type Language } from "./languages"

/** The query parameter a Language menu entry carries its choice in. */
export const LANGUAGE_CHOICE_PARAM = "lang"

/** A raw query string's Language choice, and the same query without the choice parameter. */
export interface LanguageQuery {
	/** Whether the query carries a `lang` parameter at all, even one that names no Language. */
	readonly present: boolean
	/** The Language the last `lang` parameter names, or `undefined` when it names none. */
	readonly choice: Language | undefined
	/**
	 * The query without its `lang` parameters, as a `URL.search` (`""` or a string starting with
	 * `?`). Every other parameter keeps its exact bytes: no `URLSearchParams` re-serialisation.
	 */
	readonly search: string
}

/** A percent-decoded value, or `undefined` when the value is not valid percent-encoding. */
function decoded(value: string): string | undefined {
	try {
		return decodeURIComponent(value)
	} catch {
		return undefined
	}
}

/** The name of one raw `name=value` query part, before its first `=`. */
function nameOf(part: string): string {
	const equals = part.indexOf("=")
	return equals === -1 ? part : part.slice(0, equals)
}

/** One raw part's value, decoded, trimmed and lowered; `undefined` when it is not valid encoding. */
function valueOfPart(part: string): string | undefined {
	const equals = part.indexOf("=")
	if (equals === -1) return ""
	return decoded(part.slice(equals + 1))
		?.trim()
		.toLowerCase()
}

/**
 * The Language choice a raw query string carries, and the query with that parameter removed.
 *
 * The bytes of every other parameter are kept exactly as they arrived, because an OAuth query is
 * signed: reordering or re-encoding a `sig` or a `scope` breaks the signature. A repeated `lang`
 * is removed everywhere, and the last one names the choice.
 */
export function languageQueryOf(search: string): LanguageQuery {
	const raw = search.startsWith("?") ? search.slice(1) : search
	const parts = raw === "" ? [] : raw.split("&")
	const choices = parts.filter((part) => nameOf(part) === LANGUAGE_CHOICE_PARAM)
	const last = choices.at(-1)
	const value = last === undefined ? undefined : valueOfPart(last)
	const choice = value !== undefined && isLanguage(value) ? value : undefined
	const remaining = parts.filter((part) => nameOf(part) !== LANGUAGE_CHOICE_PARAM).join("&")
	return Object.freeze({
		present: choices.length > 0,
		choice,
		search: remaining === "" ? "" : `?${remaining}`,
	})
}

/**
 * The Language menu link: the same page in one Language Tree, storing the choice on the way. A path
 * that already carries a query is joined with `&`, never a second `?`.
 */
export function languageChoiceLink(path: string, language: Language): string {
	const separator = path.includes("?") ? "&" : "?"
	return `${path}${separator}${LANGUAGE_CHOICE_PARAM}=${encodeURIComponent(language)}`
}
