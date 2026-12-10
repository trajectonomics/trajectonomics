import { documentTitle, OG_TYPE, pageShare, SITE_NAME, TWITTER_CARD } from "../head-tags"
import { PORTAL_PURPOSE } from "../portal"
import type { BuiltFile } from "./built-files"
import type { BuildFailure } from "./failures"
import { buildFailure } from "./failures"
import { tagAttribute } from "./html"
import { readerPages } from "./reader-pages"

/** A built page's head, its `<title>` text (as Astro wrote it), and one `<meta>` or `<link>` tag. */
const HEAD = /<head\b[^>]*>([\s\S]*?)<\/head>/i
const TITLE = /<title>([\s\S]*?)<\/title>/i
const HEAD_TAG = /<(meta|link)\b([^>]*)>/gi

/** The `lang` a built page states on its `<html>` element, which its share's locale follows. */
const HTML_LANG = /<html\b[^>]*\blang="([^"]*)"/i

/** The head's values by key (`og:title`, `canonical`, `hreflang=<language>`), compared as Astro wrote them. */
function tagEntry(match: RegExpMatchArray): readonly [string, string] | undefined {
	const attributes = match[2] ?? ""
	if (match[1]?.toLowerCase() === "link") {
		const rel = tagAttribute(attributes, "rel")
		const href = tagAttribute(attributes, "href")
		if (rel === undefined || href === undefined) return undefined
		const hreflang = tagAttribute(attributes, "hreflang")
		return [hreflang === undefined ? rel : `hreflang=${hreflang}`, href]
	}
	const key = tagAttribute(attributes, "property") ?? tagAttribute(attributes, "name")
	const content = tagAttribute(attributes, "content")
	return key === undefined || content === undefined ? undefined : [key, content]
}

function headValues(head: string): ReadonlyMap<string, string> {
	const entries = [...head.matchAll(HEAD_TAG)].flatMap((match) => {
		const entry = tagEntry(match)
		return entry === undefined ? [] : [entry]
	})
	return new Map(entries)
}

/** One value a page's head must state, and the rule that reports it when wrong. */
type Expected = { readonly key: string; readonly value: string }

function expectedValues(path: string, html: string): readonly Expected[] {
	const head = HEAD.exec(html)?.[1] ?? ""
	const title = TITLE.exec(head)?.[1] ?? ""
	const described = headValues(head).get("description")
	const share = pageShare(path, title, described ?? PORTAL_PURPOSE, HTML_LANG.exec(html)?.[1])
	return [
		{ key: "title", value: documentTitle(title) },
		{ key: "canonical", value: share.url },
		...share.alternates.map((alternate) => ({
			key: `hreflang=${alternate.hreflang}`,
			value: alternate.href,
		})),
		{ key: "og:title", value: share.title },
		{ key: "og:description", value: share.description },
		{ key: "og:url", value: share.url },
		{ key: "og:type", value: OG_TYPE },
		{ key: "og:site_name", value: SITE_NAME },
		{ key: "og:locale", value: share.locale },
		...(share.alternateLocale === undefined
			? []
			: [{ key: "og:locale:alternate", value: share.alternateLocale }]),
		{ key: "og:image", value: share.image },
		{ key: "twitter:card", value: TWITTER_CARD },
		{ key: "twitter:image", value: share.image },
	]
}

/** Failures for one page's head against the values its own URL, title, Language and description give it. */
function headFailures(file: BuiltFile, path: string): readonly BuildFailure[] {
	const head = HEAD.exec(file.content)?.[1] ?? ""
	const title = TITLE.exec(head)?.[1] ?? ""
	const values = new Map(headValues(head))
	values.set("title", title)
	const expected = expectedValues(path, file.content)
	const wanted = new Set(expected.map(({ key }) => key))
	const unexpected = [...values.keys()]
		.filter((key) => key.startsWith("hreflang=") && !wanted.has(key))
		.map((key) => buildFailure("HEAD_TAG_MISMATCH", file.path, `unexpected ${key} alternate`))
	const failures = expected.flatMap(({ key, value }) => {
		const actual = values.get(key)
		if (actual === undefined) {
			return [buildFailure("HEAD_TAG_MISSING", file.path, `the head has no ${key}`)]
		}
		if (actual !== value) {
			return [
				buildFailure(
					"HEAD_TAG_MISMATCH",
					file.path,
					`the head's ${key} is ${actual}, not ${value}`,
				),
			]
		}
		return []
	})
	return [...failures, ...unexpected]
}

/** Failures for a reader page whose head is wrong; the 404 page is no reader page. */
export function checkHeadTags(files: readonly BuiltFile[]): readonly BuildFailure[] {
	return readerPages(files).flatMap(({ file, url }) => headFailures(file, url))
}
