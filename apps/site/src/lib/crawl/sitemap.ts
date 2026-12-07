import {
	CLEAN_URL,
	LANGUAGES,
	localizedPath,
	localizedUrl,
	type PageAlternate,
	pageAlternates,
} from "../language/languages"
import { SITE_ORIGIN } from "../site"
import { OPENJOT_PATH } from "../site/openjot"
import { OPENRETIRE_PATH } from "../site/openretire"
import { PLATFORM_PATH } from "../site/platform"
import { SYNC_PATH } from "../site/sync"

/** The Sitemap's built path, relative to the Worker's assets root. */
export const SITEMAP_FILE = "sitemap.xml"

/** The Sitemap's URL on the Site's own origin, the absolute line the Robots file names. */
export const SITEMAP_URL = `${SITE_ORIGIN}/${SITEMAP_FILE}`

/** One address the Sitemap lists: the path a visitor reaches, its absolute form and the alternates it names. */
export interface SitemapPage {
	readonly path: string
	readonly url: string
	readonly alternates: readonly PageAlternate[]
}

/** The English addresses of the Site's pages, each built in every Language (ADR 0045, ADR 0047). */
const ENGLISH_PAGES: readonly string[] = Object.freeze([
	CLEAN_URL,
	OPENRETIRE_PATH,
	OPENJOT_PATH,
	SYNC_PATH,
	PLATFORM_PATH,
])

/** The Site's addresses: every page in every Language, each with its own `hreflang` alternates (ADR 0047). */
export const SITEMAP_PAGES: readonly SitemapPage[] = Object.freeze(
	ENGLISH_PAGES.flatMap((english) =>
		LANGUAGES.map((entry) =>
			Object.freeze({
				path: localizedPath(entry.language, english),
				url: localizedUrl(entry.language, english),
				alternates: pageAlternates(english),
			}),
		),
	),
)

/** One `<url>`: the address, then each alternate, `x-default` at the English address among them. */
function entryOf(page: SitemapPage): string {
	const links = page.alternates.map(
		(alternate) =>
			`    <xhtml:link rel="alternate" hreflang="${alternate.hreflang}" href="${alternate.href}" />`,
	)
	return `  <url>
    <loc>${page.url}</loc>
${links.join("\n")}
  </url>`
}

/**
 * The Sitemap: one `<url>` per address, every Language's copy of a page listed with the same three
 * alternates (`en`, `th` and `x-default`). It carries no `lastmod`: the repository holds no truthful
 * last-change date, and a wrong one is worse than none.
 */
export const SITEMAP = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${SITEMAP_PAGES.map(entryOf).join("\n")}
</urlset>
`

/** Every absolute URL the Sitemap lists, which is also what the IndexNow payload submits. */
export const SITEMAP_URLS: readonly string[] = Object.freeze(SITEMAP_PAGES.map((page) => page.url))
