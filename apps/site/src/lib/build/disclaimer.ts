import type { LanguagePage } from "../language/language-pages"
import { dictionaryFor } from "../language/languages"
import { type BuiltFile, fileAt } from "./built-files"
import { type BuildFailure, type BuildFailureCode, buildFailure } from "./failures"
import { type ScannedPage, scanHtml } from "./html"
import { unescapeText } from "./html-tag"
import { builtLanguagePages } from "./language-pages"
import { NOT_FOUND_PAGES } from "./not-found-pages"

/** How many of a page's text runs state the words, with whitespace folded as a reader sees it. */
function statements(page: ScannedPage, words: string): number {
	const runs = page.text.map((run) => unescapeText(run.text).replace(/\s+/g, " "))
	return runs.filter((run) => run.includes(words)).length
}

/**
 * The OpenRetire disclaimer is the product's one line of fine print: its page states it once, after the
 * FAQ, and no other page states it (ADR 0052).
 */
function disclaimerFailures(
	file: BuiltFile,
	page: LanguagePage,
	scanned: ScannedPage,
): readonly BuildFailure[] {
	const disclaimer = dictionaryFor(page.language).disclaimer
	const stated = statements(scanned, disclaimer)
	const failure = (code: BuildFailureCode, message: string) => [
		buildFailure(code, file.path, message),
	]
	if (page.kind !== "openretire") {
		return stated === 0
			? []
			: failure("DISCLAIMER_ON_OTHER_PAGE", `the ${page.kind} page states "${disclaimer}".`)
	}
	if (stated === 1) return []
	return stated === 0
		? failure("DISCLAIMER_NOT_RENDERED", `the OpenRetire page does not state "${disclaimer}" once.`)
		: failure("DISCLAIMER_REPEATED", `the OpenRetire page states "${disclaimer}" ${stated} times.`)
}

/** The Not-found page states no disclaimer: the OpenRetire page is the only one that does (ADR 0052). */
function notFoundDisclaimerFailures(files: readonly BuiltFile[]): readonly BuildFailure[] {
	return NOT_FOUND_PAGES.flatMap(({ path, language }) => {
		const file = fileAt(files, path)
		if (file === undefined) return []
		const disclaimer = dictionaryFor(language).disclaimer
		return statements(scanHtml(file.content), disclaimer) === 0
			? []
			: [
					buildFailure(
						"DISCLAIMER_ON_OTHER_PAGE",
						file.path,
						`the Not-found page states "${disclaimer}".`,
					),
				]
	})
}

/** The OpenRetire pages state the disclaimer once; every other page, the Not-found page included, states none. */
export function checkDisclaimer(files: readonly BuiltFile[]): readonly BuildFailure[] {
	return [
		...builtLanguagePages(files).flatMap(({ page, file }) =>
			disclaimerFailures(file, page, scanHtml(file.content)),
		),
		...notFoundDisclaimerFailures(files),
	]
}
