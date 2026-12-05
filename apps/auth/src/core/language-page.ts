import {
	chooseLanguage,
	LANGUAGE_CHOICE_PARAM,
	type Language,
	languageChoiceCookies,
	languageFromCookie,
	languageQueryOf,
} from "@trajectonomics/language"

/**
 * The English pages the Worker answers itself. `/` is the client redirect to the account page, and
 * every other path is one built page. A trailing slash is part of the address, exactly as the build
 * writes it.
 */
export const ENGLISH_PAGE_PATHS: readonly string[] = Object.freeze([
	"/",
	"/sign-in/",
	"/welcome/",
	"/device/",
	"/consent/",
	"/account/",
	"/privacy/",
	"/terms/",
	"/unsubscribe/",
])

/** The English pages whose answer follows the chosen Language: the addresses apps send people to. */
const LANGUAGE_REDIRECTING_PATHS: readonly string[] = Object.freeze([
	"/",
	"/sign-in/",
	"/welcome/",
	"/device/",
	"/consent/",
	"/account/",
])

/** Every page path in either Language Tree: the root tree and `/th/`. */
export const PAGE_PATHS: readonly string[] = Object.freeze(
	ENGLISH_PAGE_PATHS.flatMap((path) => (path === "/" ? ["/", "/th/"] : [path, `/th${path}`])),
)

/** What the answer at a page path depends on: the stored choice, the browser and the country. */
export const LANGUAGE_PAGE_VARY = "Cookie, Accept-Language, CF-IPCountry"

/** Whether a path is one of the pages the Worker answers itself, in either Language Tree. */
export function isKnownPagePath(pathname: string): boolean {
	return PAGE_PATHS.some((path) => path === pathname)
}

/** The same page in the Thai tree: `/` becomes `/th/`, every other page gets the prefix. */
export function thaiPathOf(pathname: string): string {
	return pathname === "/" ? "/th/" : `/th${pathname}`
}

/** One request's page facts, as the pure rule reads them. */
export interface PageLanguageRequest {
	readonly method: string
	readonly pathname: string
	readonly search: string
	readonly hostname: string
	readonly cookie: string | null
	readonly acceptLanguage: string | null
	readonly country: string | null
}

/** A redirect the page rule answers with: where to go, what to store, and what the answer varies on. */
export interface PageLanguageRedirect {
	readonly location: string
	/** The `Set-Cookie` values the answer writes, in the order it must send them. */
	readonly setCookies: readonly string[]
	/** The `Vary` the answer needs, or `undefined` when it depends on nothing but its path. */
	readonly vary: string | undefined
}

/**
 * The Language answer at a known page path, or `undefined` when the page serves as it is.
 *
 * A `lang` parameter is the visitor's explicit choice: it is removed from the raw query byte for
 * byte and the page answers 302 to itself, storing the choice when it names a Language the rule
 * speaks. Without it, an English page the apps send people to follows the shared rule: a chosen
 * Thai answers 302 to the same page in the Thai tree, keeping the raw query byte for byte. The
 * legal pages and every Thai page never move by rule, and no other path is ever redirected.
 */
export function languagePageRedirect(
	request: PageLanguageRequest,
): PageLanguageRedirect | undefined {
	if (request.method !== "GET" && request.method !== "HEAD") return undefined
	if (!isKnownPagePath(request.pathname)) return undefined
	const query = languageQueryOf(request.search)
	if (query.present) {
		return {
			location: `${request.pathname}${query.search}`,
			setCookies:
				query.choice === undefined
					? Object.freeze([])
					: languageChoiceCookies(query.choice, request.hostname),
			vary: undefined,
		}
	}
	if (!LANGUAGE_REDIRECTING_PATHS.some((path) => path === request.pathname)) return undefined
	const language = chooseLanguage(
		languageFromCookie(request.cookie),
		request.acceptLanguage,
		request.country,
	)
	if (language !== "th") return undefined
	return {
		location: `${thaiPathOf(request.pathname)}${request.search}`,
		setCookies: Object.freeze([]),
		vary: LANGUAGE_PAGE_VARY,
	}
}

/**
 * The Language menu link with the current query and hash kept: the page in the other Language Tree,
 * the raw search exactly as the browser sent it, then `&lang=<code>` (or `?lang=<code>` when there
 * is no search), then the hash. A signed OAuth query or a device `user_code` survives the switch.
 */
export function languageMenuHref(
	pathname: string,
	language: Language,
	search: string,
	hash: string,
): string {
	const separator = search === "" ? "?" : "&"
	return `${pathname}${search}${separator}${LANGUAGE_CHOICE_PARAM}=${encodeURIComponent(language)}${hash}`
}
