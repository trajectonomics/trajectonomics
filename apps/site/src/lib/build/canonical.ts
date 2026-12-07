import type { BuiltFile } from "./built-files"
import type { BuildFailure } from "./failures"
import { buildFailure } from "./failures"
import { pointsAt } from "./hreflang-target"
import { elementsByTag, type HtmlElement, relTokens, type ScannedPage, scanHtml } from "./html"
import { builtLanguagePages } from "./language-pages"
import { pageUrl } from "./page-url"

/** The href a canonical carries, for a message that names what the build wrote. */
function hrefOf(link: HtmlElement | undefined): string {
	return link?.attributes["href"] ?? "no href"
}

/** The one canonical a page names: its own absolute URL in its Language. */
function canonicalFailures(
	path: string,
	page: ScannedPage,
	expected: string,
): readonly BuildFailure[] {
	const canonicals = elementsByTag(page, "link").filter((link) =>
		relTokens(link).includes("canonical"),
	)
	if (canonicals.length === 0) {
		return [buildFailure("CANONICAL_MISSING", path, "names no canonical URL.")]
	}
	if (canonicals.length > 1) {
		return [
			buildFailure(
				"CANONICAL_DUPLICATE",
				path,
				`names ${canonicals.length} canonical URLs, not one.`,
			),
		]
	}
	if (pointsAt(canonicals[0]?.attributes["href"], expected)) return []
	return [
		buildFailure(
			"CANONICAL_TARGET",
			path,
			`names ${hrefOf(canonicals[0])} as its canonical, not ${expected}.`,
		),
	]
}

/** Every page names its own absolute URL as its one canonical, in its own Language (ADR 0047). */
export function checkCanonical(files: readonly BuiltFile[]): readonly BuildFailure[] {
	return builtLanguagePages(files).flatMap(({ page, file }) =>
		canonicalFailures(pageUrl(file.path), scanHtml(file.content), page.absoluteUrl),
	)
}
