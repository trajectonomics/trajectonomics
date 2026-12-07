import type { LanguagePage } from "../language/language-pages"
import { type PageAlternate, pageAlternates } from "../language/languages"
import type { BuiltFile } from "./built-files"
import type { BuildFailure } from "./failures"
import { buildFailure } from "./failures"
import { pointsAt } from "./hreflang-target"
import { elementsByTag, type HtmlElement, relTokens, type ScannedPage, scanHtml } from "./html"
import { builtLanguagePages } from "./language-pages"
import { pageUrl } from "./page-url"

/** The alternates of one page, in document order. */
function alternatesOf(page: ScannedPage): readonly HtmlElement[] {
	return elementsByTag(page, "link").filter((link) => relTokens(link).includes("alternate"))
}

/** The href an alternate carries, for a message that names what the build wrote. */
function hrefOf(link: HtmlElement | undefined): string {
	return link?.attributes["href"] ?? "no href"
}

/** One expected alternate is present once, and points at the address it names. */
function expectedFailures(
	path: string,
	alternates: readonly HtmlElement[],
	expected: PageAlternate,
): readonly BuildFailure[] {
	const matching = alternates.filter((link) => link.attributes["hreflang"] === expected.hreflang)
	if (matching.length === 0) {
		return [buildFailure("HREFLANG_MISSING", path, `advertises no ${expected.hreflang} alternate.`)]
	}
	if (matching.length > 1) {
		return [
			buildFailure(
				"HREFLANG_DUPLICATE",
				path,
				`advertises ${matching.length} ${expected.hreflang} alternates, not one.`,
			),
		]
	}
	if (pointsAt(matching[0]?.attributes["href"], expected.href)) return []
	return [
		buildFailure(
			"HREFLANG_TARGET",
			path,
			`advertises ${expected.hreflang} at ${hrefOf(matching[0])}, not ${expected.href}.`,
		),
	]
}

/** An alternate the page does not name: one for a Language the Site does not build. */
function unexpectedFailures(
	path: string,
	alternates: readonly HtmlElement[],
	expected: readonly PageAlternate[],
): readonly BuildFailure[] {
	return alternates
		.filter(
			(link) => !expected.some((alternate) => alternate.hreflang === link.attributes["hreflang"]),
		)
		.map((link) =>
			buildFailure(
				"HREFLANG_LANGUAGE_ALTERNATE",
				path,
				`advertises an alternate ${link.attributes["hreflang"] ?? "with no hreflang"} the page does not have.`,
			),
		)
}

/** The page's alternates: every Language's copy, and `x-default` at the English one. */
function pageFailures(
	path: string,
	scanned: ScannedPage,
	page: LanguagePage,
): readonly BuildFailure[] {
	const alternates = alternatesOf(scanned)
	const expected = pageAlternates(page.englishAddress)
	return [
		...expected.flatMap((alternate) => expectedFailures(path, alternates, alternate)),
		...unexpectedFailures(path, alternates, expected),
	]
}

/** Every page names the same alternates as every other copy of it, `x-default` at the English one (ADR 0047). */
export function checkHreflang(files: readonly BuiltFile[]): readonly BuildFailure[] {
	return builtLanguagePages(files).flatMap(({ page, file }) =>
		pageFailures(pageUrl(file.path), scanHtml(file.content), page),
	)
}
