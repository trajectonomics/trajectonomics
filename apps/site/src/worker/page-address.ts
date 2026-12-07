import { type LanguageQuery, languageChoiceCookies } from "@trajectonomics/language"
import type { Language } from "../lib/language/language"
import { ROOT_LANGUAGE } from "../lib/language/language"
import { CLEAN_URL, LANGUAGES, languageHomePath, localizedPath } from "../lib/language/languages"
import { openJotAssetPath } from "../lib/language/openjot-dictionary"
import { openRetireAssetPath } from "../lib/language/openretire-dictionary"
import { platformAssetPath } from "../lib/language/platform-dictionary"
import { syncAssetPath } from "../lib/language/sync-dictionary"
import { OPENJOT_PATH } from "../lib/site/openjot"
import { OPENRETIRE_PATH } from "../lib/site/openretire"
import { PLATFORM_PATH } from "../lib/site/platform"
import { SYNC_PATH } from "../lib/site/sync"

/** One address the Worker answers itself, by its English path, and the built file it fetches for each Language. */
export interface PageAddress {
	readonly address: string
	readonly assetPath: (language: Language) => string
}

/** The page one path answers: which address it is, and the Language its URL is in. */
export interface PageMatch {
	readonly page: PageAddress
	readonly language: Language
}

/** The pages the Worker answers; every other path is a static asset (ADR 0020, ADR 0032, #971, ADR 0045, #1193, ADR 0047). */
export const PAGE_ADDRESSES: readonly PageAddress[] = Object.freeze([
	Object.freeze({ address: CLEAN_URL, assetPath: languageHomePath }),
	Object.freeze({ address: OPENRETIRE_PATH, assetPath: openRetireAssetPath }),
	Object.freeze({ address: OPENJOT_PATH, assetPath: openJotAssetPath }),
	Object.freeze({ address: SYNC_PATH, assetPath: syncAssetPath }),
	Object.freeze({ address: PLATFORM_PATH, assetPath: platformAssetPath }),
])

/** The prefix the Site answered at before it had one address: English moved to the root (ADR 0020). */
const OLD_ENGLISH_PREFIX = `/${ROOT_LANGUAGE}`

/** The Thai blog's address on the Site, and the blog's own address for the same front page (blog ADR 0003). */
const THAI_BLOG_ADDRESS = "/th/blog"
const BLOG_THAI_ADDRESS = "/blog/th/"

/** The status an old prefix, or an address without its slash, answers with. */
const MOVED_STATUS = 301

/** The status the Language choice answers with: to the page in the chosen Language, with the choice stored. */
const CHOICE_STATUS = 302

/** The choice answer is a redirect that stores state, so no cache may keep it. */
const CHOICE_CACHE_CONTROL = "no-store"

/** What a root address's Language choice depends on, in the order the response names them. */
export const LANGUAGE_VARY = "Cookie, Accept-Language, CF-IPCountry"

/** The page one path is, with the Language its URL is in, or `undefined` when the assets layer serves it. */
export function pageAt(pathname: string): PageMatch | undefined {
	for (const page of PAGE_ADDRESSES) {
		for (const entry of LANGUAGES) {
			if (localizedPath(entry.language, page.address) === pathname) {
				return Object.freeze({ page, language: entry.language })
			}
		}
	}
	return undefined
}

/** Whether a path is one the Site answered at before it had one address: the English prefix. */
export function isOldAddress(pathname: string): boolean {
	return pathname === OLD_ENGLISH_PREFIX || pathname.startsWith(`${OLD_ENGLISH_PREFIX}/`)
}

/**
 * The 301 the old English prefix answers: `/en/openjot` goes to `/openjot/` and `/en` to `/`. A path
 * that names no English page goes to the home, as it always did.
 */
export function movedToAddress(url: URL): Response {
	const address = url.pathname.slice(OLD_ENGLISH_PREFIX.length).replace(/\/?$/, "/")
	const location =
		pageAt(address)?.language === ROOT_LANGUAGE ? `${address}${url.search}` : CLEAN_URL
	return new Response(null, { status: MOVED_STATUS, headers: { Location: location } })
}

/** Whether a path is the Thai blog's old `/th/blog` address, which the blog serves under `/blog/th/`. */
export function isThaiBlogAddress(pathname: string): boolean {
	return pathname === THAI_BLOG_ADDRESS || pathname.startsWith(`${THAI_BLOG_ADDRESS}/`)
}

/**
 * The temporary 302 the Thai blog's `/th/blog` address answers until `apps/blog` mounts `/th/blog*`,
 * with `no-store` so browsers never cache a redirect that would loop once the blog Worker takes over.
 */
export function movedToBlog(url: URL): Response {
	const rest = url.pathname.slice(THAI_BLOG_ADDRESS.length).replace(/^\//, "")
	return new Response(null, {
		status: CHOICE_STATUS,
		headers: {
			Location: `${BLOG_THAI_ADDRESS}${rest}${url.search}`,
			"Cache-Control": CHOICE_CACHE_CONTROL,
		},
	})
}

/** A page address without its slash reaches the address the Worker answers, in the same Language. */
export function trailingSlashResponse(url: URL, address: string): Response {
	return new Response(null, {
		status: MOVED_STATUS,
		headers: { Location: `${address}${url.search}` },
	})
}

/**
 * The Language choice answer: store a Language the Site speaks, then go to the same page in that
 * Language. A choice the Site does not speak stores nothing and keeps the page's own Language.
 */
export function choiceResponse(url: URL, match: PageMatch, query: LanguageQuery): Response {
	const language = query.choice ?? match.language
	const headers = new Headers({
		Location: `${localizedPath(language, match.page.address)}${query.search}`,
		"Cache-Control": CHOICE_CACHE_CONTROL,
	})
	if (query.choice !== undefined) {
		for (const cookie of languageChoiceCookies(query.choice, url.hostname)) {
			headers.append("Set-Cookie", cookie)
		}
	}
	return new Response(null, { status: CHOICE_STATUS, headers })
}

/**
 * The redirect a root address sends a visitor whose Language is not English to, at the same page in
 * that Language. It keeps the query string, stays uncached because it depends on the visitor, and
 * clears the browser's HTTP cache so a returning visitor with the retired 301 `/th/* -> /` cached
 * never enters a redirect loop.
 */
export function languageRedirect(url: URL, match: PageMatch, language: Language): Response {
	return new Response(null, {
		status: CHOICE_STATUS,
		headers: new Headers({
			Location: `${localizedPath(language, match.page.address)}${url.search}`,
			Vary: LANGUAGE_VARY,
			"Cache-Control": CHOICE_CACHE_CONTROL,
			"Clear-Site-Data": '"cache"',
		}),
	})
}
