import {
	chooseLanguage,
	type LanguageQuery,
	languageChoiceCookies,
	languageFromCookie,
	languageQueryOf,
} from "@trajectonomics/language"
import { buildPathOf, PREFIXED_LANGUAGES, ROOT_LANGUAGE, treePath } from "./languages"
import { BLOG_BASE, BLOG_PATH } from "./site"

/** What the front page's answer depends on: the stored choice, the browser and the country. */
export const FRONT_PAGE_VARY = "Cookie, Accept-Language, CF-IPCountry"

/** The status a Language choice, or the front page's move, answers with. */
const CHOICE_STATUS = 302

/** The choice answer is a redirect that stores state, so no cache may keep it. */
const CHOICE_CACHE_CONTROL = "no-store"

/** Whether a path is the blog's front page, with or without its trailing slash. */
export function isBlogFrontPage(pathname: string): boolean {
	return pathname === BLOG_BASE || pathname === `${BLOG_BASE}/`
}

/**
 * The answer to a `?lang=<code>` Language choice: store a Language the blog speaks and 302 to the
 * same page without the parameter, keeping every other parameter byte for byte. A code the blog
 * does not speak stores nothing and still answers 302, so a stale link never leaves the parameter in
 * the address. The shared writer expires the old host-only cookie and writes the Domain one on
 * production, so the Site and the auth pages read the same choice.
 */
function choiceResponse(url: URL, query: LanguageQuery, hostname: string): Response {
	const headers = new Headers({
		Location: `${url.pathname}${query.search}`,
		"Cache-Control": CHOICE_CACHE_CONTROL,
	})
	if (query.choice !== undefined) {
		for (const cookie of languageChoiceCookies(query.choice, hostname)) {
			headers.append("Set-Cookie", cookie)
		}
	}
	return new Response(null, { status: CHOICE_STATUS, headers })
}

/**
 * The redirect to the Language the shared rule chooses, or `undefined` when the front page serves as
 * it is. Only the front page decides: a deep page is a shared link and never moves, and a page
 * already in a Language Tree stays reachable whatever the choice says.
 */
function frontPageResponse(request: Request, url: URL): Response | undefined {
	if (!isBlogFrontPage(url.pathname)) return undefined
	const language = chooseLanguage(
		languageFromCookie(request.headers.get("cookie")),
		request.headers.get("accept-language"),
		request.headers.get("cf-ipcountry"),
	)
	if (language === ROOT_LANGUAGE) return undefined
	return new Response(null, {
		status: CHOICE_STATUS,
		headers: {
			Location: `${treePath(language, BLOG_PATH)}${url.search}`,
			"Cache-Control": CHOICE_CACHE_CONTROL,
			Vary: FRONT_PAGE_VARY,
		},
	})
}

/**
 * The blog Worker's answer to a Language choice and to the front page: a redirect, or `undefined`
 * when the request is served as before. It is a pure function of the request so the rule is
 * unit-tested, and the Worker hands every other request to the assets.
 */
export function languageChoiceResponse(request: Request): Response | undefined {
	if (request.method !== "GET" && request.method !== "HEAD") return undefined
	const url = new URL(request.url)
	if (buildPathOf(url.pathname) === undefined) return undefined
	const query = languageQueryOf(url.search)
	if (query.present) return choiceResponse(url, query, url.hostname)
	return frontPageResponse(request, url)
}

/**
 * The permanent redirect of a prefixed tree's front page written without its trailing slash, such as
 * `/th/blog`, to `/th/blog/`, keeping the query string. `undefined` for any other request.
 */
export function treeFrontSlashResponse(request: Request): Response | undefined {
	if (request.method !== "GET" && request.method !== "HEAD") return undefined
	const url = new URL(request.url)
	for (const language of PREFIXED_LANGUAGES) {
		const front = treePath(language, BLOG_PATH)
		if (url.pathname === front.slice(0, -1)) {
			return new Response(null, {
				status: 301,
				headers: { Location: `${front}${url.search}` },
			})
		}
	}
	return undefined
}
