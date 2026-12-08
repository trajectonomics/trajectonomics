import { CLEAN_URL, localizedPath } from "../language/languages"
import { SITE_NAME } from "../site"
import type { BuiltFile } from "./built-files"
import type { BuildFailure } from "./failures"
import { buildFailure } from "./failures"
import { elementsByTag, type HtmlElement, scanHtml } from "./html"
import { builtLanguagePages } from "./language-pages"

/** The brand lockup is the accessible name trajectonomics, and it links the Site's home. */
function brandFailures(
	path: string,
	links: readonly HtmlElement[],
	home: string,
): readonly BuildFailure[] {
	const brand = links.find((link) => link.attributes["aria-label"] === SITE_NAME)
	if (brand === undefined) {
		return [
			buildFailure(
				"WORDMARK_MISSING",
				path,
				`no link carries the brand lockup's accessible name ${SITE_NAME}.`,
			),
		]
	}
	if (brand.attributes["href"] === home) return []
	return [
		buildFailure(
			"WORDMARK_HREF_MISMATCH",
			path,
			`the brand lockup goes to ${brand.attributes["href"] ?? "nowhere"}, not ${home}.`,
		),
	]
}

/**
 * The brand lockup of every page goes to the Site's home in that page's Language. The footer's named links
 * are the organisation footer rule's to judge, on every page (ADR 0052).
 */
export function checkSiteLinks(files: readonly BuiltFile[]): readonly BuildFailure[] {
	return builtLanguagePages(files).flatMap(({ page, file }) =>
		brandFailures(
			file.path,
			elementsByTag(scanHtml(file.content), "a"),
			localizedPath(page.language, CLEAN_URL),
		),
	)
}
