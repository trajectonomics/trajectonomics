import { SITEMAP_FILE } from "../crawl/sitemap"
import type { PageAlternate } from "../language/languages"
import type { BuildFailure } from "./failures"
import { buildFailure } from "./failures"
import type { HtmlElement } from "./html"
import type { SitemapEntry } from "./sitemap-entry"

/** The alternates the expected set names, each once, with the href the page names for it. */
function expectedFailures(
	home: string,
	alternates: readonly HtmlElement[],
	expected: PageAlternate,
): readonly BuildFailure[] {
	const matching = alternates.filter((link) => link.attributes["hreflang"] === expected.hreflang)
	if (matching.length === 0) {
		return [
			buildFailure(
				"SITEMAP_ALTERNATE_MISSING",
				SITEMAP_FILE,
				`the entry at ${home} names no ${expected.hreflang} alternate.`,
			),
		]
	}
	if (matching.length > 1) {
		return [
			buildFailure(
				"SITEMAP_ALTERNATE_DUPLICATE",
				SITEMAP_FILE,
				`the entry at ${home} names ${matching.length} ${expected.hreflang} alternates, not one.`,
			),
		]
	}
	const target = matching[0]?.attributes["href"]
	if (target === expected.href) return []
	return [
		buildFailure(
			"SITEMAP_ALTERNATE_TARGET",
			SITEMAP_FILE,
			`the entry at ${home} names ${expected.hreflang} at ${target ?? "no href"}, not ${expected.href}.`,
		),
	]
}

/** An alternate the page does not name: the Sitemap lists only the Languages the page is built in. */
function unexpectedFailures(
	home: string,
	alternates: readonly HtmlElement[],
	expected: readonly PageAlternate[],
): readonly BuildFailure[] {
	return alternates
		.filter(
			(link) => !expected.some((alternate) => alternate.hreflang === link.attributes["hreflang"]),
		)
		.map((link) =>
			buildFailure(
				"SITEMAP_ALTERNATE_LANGUAGE",
				SITEMAP_FILE,
				`the entry at ${home} names an alternate ${link.attributes["hreflang"] ?? "with no hreflang"} the page does not have.`,
			),
		)
}

/**
 * An entry names each alternate its page has once, at the address that alternate points to, and nothing
 * else: `en`, `th` and `x-default` for every page (ADR 0047).
 */
export function entryAlternateFailures(
	entry: SitemapEntry,
	home: string,
	expected: readonly PageAlternate[],
): readonly BuildFailure[] {
	return [
		...expected.flatMap((alternate) => expectedFailures(home, entry.alternates, alternate)),
		...unexpectedFailures(home, entry.alternates, expected),
	]
}
