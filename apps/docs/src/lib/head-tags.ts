/**
 * The canonical link and the Open Graph and X card a page's head carries, as data: the layout renders
 * them and the build check reads the built head against the same values, so the two cannot drift.
 */

import { PORTAL_NAME, PORTAL_PURPOSE } from "./portal"
import { pageUrl, SITE_ORIGIN } from "./site"
import { DOCS_BASE_PATH } from "./tabs"

/** The territory-qualified `og:locale` each Language states on a share, as the Site's own pages do. */
const LOCALES = Object.freeze({ en: "en_US", th: "th_TH" })

/** The Language of a page's `lang` value: Thai when it says `th`, English otherwise. */
function pageLanguage(lang: string | undefined): "en" | "th" {
	return lang?.toLowerCase() === "th" ? "th" : "en"
}

/** The `og:locale` a share in `lang` states. */
export function ogLocale(lang: string | undefined): string {
	return pageLanguage(lang) === "th" ? LOCALES.th : LOCALES.en
}

/** The Site's share image in one Language: the Site writes `og/en.png` and `og/th.png` at its build. */
export function shareImageUrl(lang: string | undefined): string {
	return `${SITE_ORIGIN}/og/${pageLanguage(lang)}.png`
}

/** The Site's English social image, shared with the Docs Portal so a share looks the same on both surfaces. */
export const SHARE_IMAGE_URL = shareImageUrl("en")

/** The share image's size and type, as the Site's own share image declares them. */
export const SHARE_IMAGE_WIDTH = 1200
export const SHARE_IMAGE_HEIGHT = 630
export const SHARE_IMAGE_TYPE = "image/png"

/** The `og:type` every page states: the Site's convention for its pages. */
export const OG_TYPE = "website"

/** The `twitter:card` every page states: the large image card the share image is made for. */
export const TWITTER_CARD = "summary_large_image"

/** The Portal's name after a page's own words, as the blog names itself after a Post's title. */
const TITLE_SUFFIX = ` · ${PORTAL_NAME}`

/** A page's document title: its own words with the Portal's name after them, never twice. */
export function documentTitle(title: string): string {
	if (title.trim() === "") return PORTAL_NAME
	return title === PORTAL_NAME || title.endsWith(TITLE_SUFFIX) ? title : `${title}${TITLE_SUFFIX}`
}

/** One page written in two Languages: the pairs the Portal holds today. */
type TranslationPair = { readonly en: string; readonly th: string }

const TRANSLATION_PAIRS: readonly TranslationPair[] = Object.freeze([
	Object.freeze({ en: "/cli/tax-season-2026", th: "/cli/tax-season-2026-th" }),
])

/** The part of a Portal path below the base, with one leading slash: `/docs/cli/` becomes `/cli`. */
function portalPath(path: string): string {
	const slug = path.replace(/^\/+|\/+$/g, "")
	const base = DOCS_BASE_PATH.replace(/^\/+|\/+$/g, "")
	const scoped =
		slug === base ? "" : slug.startsWith(`${base}/`) ? slug.slice(base.length + 1) : slug
	return scoped === "" ? "/" : `/${scoped}`
}

/** The translation pair a path belongs to, when the Portal holds the page in both Languages. */
function translationPair(path: string): TranslationPair | undefined {
	const here = portalPath(path)
	return TRANSLATION_PAIRS.find((pair) => pair.en === here || pair.th === here)
}

/** One `hreflang` alternate: the Language it names and the absolute URL of that copy. */
export type PageAlternate = { readonly hreflang: string; readonly href: string }

/** The alternates a page states: every Language's copy and `x-default` at the English one, or none. */
export function pageAlternates(path: string): readonly PageAlternate[] {
	const pair = translationPair(path)
	if (pair === undefined) return Object.freeze([])
	return Object.freeze([
		Object.freeze({ hreflang: "en", href: pageUrl(pair.en) }),
		Object.freeze({ hreflang: "th", href: pageUrl(pair.th) }),
		Object.freeze({ hreflang: "x-default", href: pageUrl(pair.en) }),
	])
}

/** What a page's share carries: its URL and canonical, its document title and words, and its Language's image, locale and alternates. */
export interface PageShare {
	readonly url: string
	readonly title: string
	readonly description: string
	readonly image: string
	readonly locale: string
	readonly alternateLocale: string | undefined
	readonly alternates: readonly PageAlternate[]
}

/** The share of one page in `lang`, with the Portal's own sentence when the page has no description. */
export function pageShare(
	path: string,
	title: string,
	description: string | undefined,
	lang?: string,
): PageShare {
	const language = pageLanguage(lang)
	const pair = translationPair(path)
	return Object.freeze({
		url: pageUrl(path),
		title: documentTitle(title),
		description: description ?? PORTAL_PURPOSE,
		image: shareImageUrl(lang),
		locale: ogLocale(lang),
		alternateLocale: pair === undefined ? undefined : language === "en" ? LOCALES.th : LOCALES.en,
		alternates: pageAlternates(path),
	})
}

/** The name the Open Graph `og:site_name` states for every page of the Docs Portal. */
export const SITE_NAME = PORTAL_NAME
