import { DEFAULT_LANGUAGE, isLanguage, type Language, treePath } from "./languages"
import { BLOG_BASE, BLOG_PATH } from "./site"

/** The one cookie the Site's Language menu writes, readable by every app on the origin (Site ADR 0020). */
export const LANGUAGE_CHOICE_COOKIE = "traj_lang"

/** The cookie's one year, in seconds. */
export const LANGUAGE_CHOICE_MAX_AGE_SECONDS = 31_536_000

/** The query parameter a Language menu entry carries its choice in. */
export const LANGUAGE_CHOICE_PARAM = "lang"

/** The status a Language choice answers with: back to the page, with the choice stored. */
const CHOICE_STATUS = 302

/** The choice answer is a redirect that stores state, so no cache may keep it. */
const CHOICE_CACHE_CONTROL = "no-store"

/** One cookie, split into its name and the value before any parameter. */
interface Cookie {
	readonly name: string
	readonly value: string
}

/**
 * Every cookie the `Cookie` header carries. Mirrors the Site's reader, so both apps read the shared
 * header the same way: a part with no name is skipped, and a value keeps any `=` it contains.
 */
function cookiesOf(header: string): readonly Cookie[] {
	return header.split(";").flatMap((part) => {
		const [rawName = "", ...rest] = part.split("=")
		const name = rawName.trim()
		if (name.length === 0) return []
		return [{ name, value: rest.join("=").trim() }]
	})
}

/** The value of the first cookie a header names, or `undefined` when the header names none. */
function cookieNamed(header: string | null, name: string): string | undefined {
	if (header === null) return undefined
	return cookiesOf(header).find((cookie) => cookie.name === name)?.value
}

/** A Language code a request or a cookie names, or `undefined` when the blog does not speak it. */
function chosenLanguage(code: string | null | undefined): Language | undefined {
	const value = code?.trim().toLowerCase()
	return value !== undefined && isLanguage(value) ? value : undefined
}

/** The Language the visitor's choice cookie names, or `undefined` when it names none the blog speaks. */
export function languageFromCookie(header: string | null): Language | undefined {
	return chosenLanguage(cookieNamed(header, LANGUAGE_CHOICE_COOKIE))
}

/** The `Set-Cookie` value that stores one Language for every app under the origin (Site ADR 0020). */
export function languageChoiceCookie(language: Language): string {
	return `${LANGUAGE_CHOICE_COOKIE}=${language}; Path=/; Secure; SameSite=Lax; Max-Age=${LANGUAGE_CHOICE_MAX_AGE_SECONDS}`
}

/** The Language menu link: the page in one Language Tree, storing the choice on the way. */
export function languageChoiceLink(path: string, language: Language): string {
	const separator = path.includes("?") ? "&" : "?"
	return `${path}${separator}${LANGUAGE_CHOICE_PARAM}=${encodeURIComponent(language)}`
}

/** Whether a path is the blog's front page, with or without its trailing slash. */
function isFrontPage(pathname: string): boolean {
	return pathname === BLOG_BASE || pathname === `${BLOG_BASE}/`
}

/**
 * The answer to a `?lang=<code>` Language choice: store a Language the blog speaks and 302 to the
 * same page without the parameter, keeping every other parameter. A code the blog does not speak
 * stores nothing and still answers 302, so a stale link never leaves the parameter in the address.
 */
function choiceResponse(url: URL): Response {
	const language = chosenLanguage(url.searchParams.get(LANGUAGE_CHOICE_PARAM))
	url.searchParams.delete(LANGUAGE_CHOICE_PARAM)
	const headers = new Headers({
		Location: `${url.pathname}${url.search}`,
		"Cache-Control": CHOICE_CACHE_CONTROL,
	})
	if (language !== undefined) headers.set("Set-Cookie", languageChoiceCookie(language))
	return new Response(null, { status: CHOICE_STATUS, headers })
}

/**
 * The redirect to the chosen Language Tree's front page, or `undefined` when the page serves as it
 * is. Only the English front page follows a stored choice: a deep English page is a shared link and
 * never moves, and the English tree stays reachable at `/blog/` whatever the cookie says.
 */
function frontPageResponse(url: URL, cookie: string | null): Response | undefined {
	if (!isFrontPage(url.pathname)) return undefined
	const language = languageFromCookie(cookie)
	if (language === undefined || language === DEFAULT_LANGUAGE) return undefined
	return new Response(null, {
		status: CHOICE_STATUS,
		headers: {
			Location: `${treePath(language, BLOG_PATH)}${url.search}`,
			"Cache-Control": CHOICE_CACHE_CONTROL,
			Vary: "Cookie",
		},
	})
}

/**
 * The blog Worker's answer to a Language choice and to the English front page a Thai reader opens:
 * a redirect, or `undefined` when the request is served as before. It is a pure function of the
 * request so the rule is unit-tested, and the Worker hands every other request to the assets.
 */
export function languageChoiceResponse(request: Request): Response | undefined {
	if (request.method !== "GET" && request.method !== "HEAD") return undefined
	const url = new URL(request.url)
	if (url.pathname !== BLOG_BASE && !url.pathname.startsWith(`${BLOG_BASE}/`)) return undefined
	if (url.searchParams.has(LANGUAGE_CHOICE_PARAM)) return choiceResponse(url)
	return frontPageResponse(url, request.headers.get("cookie"))
}
