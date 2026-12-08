import type { Dictionary } from "../language/dictionary"
import type { LanguagePage } from "../language/language-pages"
import { dictionaryFor } from "../language/languages"
import { openJotDictionaryFor } from "../language/openjot-dictionary"
import { orgDictionaryFor } from "../language/org-dictionary"
import { platformDictionaryFor } from "../language/platform-dictionary"
import { syncDictionaryFor } from "../language/sync-dictionary"
import type { BuiltFile } from "./built-files"
import { type BuildFailure, type BuildFailureCode, buildFailure } from "./failures"
import { elementsByTag, type HtmlElement, type ScannedPage, scanHtml, textOf } from "./html"
import { unescapeText } from "./html-tag"
import { builtLanguagePages } from "./language-pages"

/** The words a page's hero states, which every page's Dictionary carries under the same names. */
type HeroWords = Pick<Dictionary, "heroHeadingPrefix" | "heroHeadingAccent" | "heroSubline">

function nextAfter(page: ScannedPage, from: HtmlElement, tag: string): HtmlElement | undefined {
	return page.elements.slice(page.elements.indexOf(from) + 1).find((element) => element.tag === tag)
}

/** How many text runs of the page state the words, with whitespace collapsed as a reader sees it. */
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

/** The hero's headline (its plain run and its accent) and its sub-line, as the page's Dictionary writes them. */
function heroFailures(
	file: BuiltFile,
	page: ScannedPage,
	words: HeroWords,
): readonly BuildFailure[] {
	const failures: BuildFailure[] = []
	const hero = elementsByTag(page, "h1").find((heading) =>
		heading.ancestors.some((ancestor) => ancestor.tag === "main"),
	)
	const text = hero === undefined ? "" : textOf(page, hero)
	const missing = [words.heroHeadingPrefix, words.heroHeadingAccent].find(
		(headline) => !text.includes(headline),
	)
	if (missing !== undefined) {
		failures.push(
			buildFailure(
				"HEADLINE_NOT_RENDERED",
				file.path,
				`the hero's <h1> does not show "${missing}".`,
			),
		)
	}
	const subline = hero === undefined ? undefined : nextAfter(page, hero, "p")
	if (subline === undefined || textOf(page, subline) !== words.heroSubline) {
		failures.push(
			buildFailure(
				"SUBLINE_NOT_RENDERED",
				file.path,
				`no paragraph under the headline shows "${words.heroSubline}".`,
			),
		)
	}
	return failures
}

/** The words one page's hero states, from the Dictionary its own kind draws. */
function heroWordsOf(page: LanguagePage): HeroWords {
	if (page.kind === "openjot") {
		const dictionary = openJotDictionaryFor(page.language)
		return { ...dictionary, heroSubline: dictionary.heroLede }
	}
	if (page.kind === "sync") return syncDictionaryFor(page.language)
	if (page.kind === "platform") return platformDictionaryFor(page.language)
	if (page.kind === "home") return orgDictionaryFor(page.language)
	return dictionaryFor(page.language)
}

/** Every page renders its headline and its sub-line, and the OpenRetire page renders its one disclaimer. */
export function checkPageText(files: readonly BuiltFile[]): readonly BuildFailure[] {
	return builtLanguagePages(files).flatMap(({ page, file }) => {
		const scanned = scanHtml(file.content)
		return [
			...heroFailures(file, scanned, heroWordsOf(page)),
			...disclaimerFailures(file, page, scanned),
		]
	})
}
