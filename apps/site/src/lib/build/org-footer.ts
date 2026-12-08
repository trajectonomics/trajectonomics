import type { Language } from "../language/language"
import { orgDictionaryFor } from "../language/org-dictionary"
import { type FooterLink, organisationFooterColumns } from "../site/footer"
import type { BuiltFile } from "./built-files"
import { fileAt } from "./built-files"
import type { BuildFailure } from "./failures"
import { buildFailure } from "./failures"
import { elementsByTag, type HtmlElement, type ScannedPage, scanHtml, textOf } from "./html"
import { builtLanguagePages } from "./language-pages"
import { NOT_FOUND_PAGES } from "./not-found-pages"
import { finePrintFailures } from "./org-footer-fine-print"

/** The landmark the footer is: the footer's links sit inside it. */
const FOOTER = "footer"

/** One built page the footer rule judges, with the Language its footer's words are in. */
interface JudgedPage {
	readonly file: BuiltFile
	readonly language: Language
}

/** Every page the build produced: each language page, and the Not-found page, which ends the same way. */
function judgedPages(files: readonly BuiltFile[]): readonly JudgedPage[] {
	return [
		...builtLanguagePages(files).map(({ page, file }) => ({ file, language: page.language })),
		...NOT_FOUND_PAGES.flatMap(({ path, language }) => {
			const file = fileAt(files, path)
			return file === undefined ? [] : [{ file, language }]
		}),
	]
}

/** The footer one page shows, when it shows one at all. */
function footerIn(page: ScannedPage): HtmlElement | undefined {
	return elementsByTag(page, FOOTER)[0]
}

/** The link inside the footer that shows exactly `text` and goes to `href`, when the footer has one. */
function linkIn(
	page: ScannedPage,
	footer: HtmlElement,
	expected: FooterLink,
): HtmlElement | undefined {
	return elementsByTag(page, "a").find(
		(link) =>
			link.ancestors.includes(footer) &&
			link.attributes["href"] === expected.href &&
			textOf(page, link) === expected.text,
	)
}

/** The three columns the footer must show, each label and every link it carries. */
function columnFailures(
	file: BuiltFile,
	page: ScannedPage,
	footer: HtmlElement,
	language: Language,
): readonly BuildFailure[] {
	// The columns are the page's own Language's, and every Language names the same products and pages.
	const columns = organisationFooterColumns(orgDictionaryFor(language), language)
	const shown = textOf(page, footer)
	return columns.flatMap((column) => [
		...(shown.includes(column.label)
			? []
			: [
					buildFailure(
						"ORG_FOOTER_COLUMN_MISSING",
						file.path,
						`the footer shows no "${column.label}" column.`,
					),
				]),
		...column.links.flatMap((link) =>
			linkIn(page, footer, link) === undefined
				? [
						buildFailure(
							"ORG_FOOTER_LINK_MISSING",
							file.path,
							`the footer has no "${link.text}" link to ${link.href}.`,
						),
					]
				: [],
		),
	])
}

/**
 * Every page ends with the organisation footer (ADR 0052): its three columns and their links, and no fine
 * print. The Not-found page ends with it too.
 */
export function checkOrgFooter(files: readonly BuiltFile[]): readonly BuildFailure[] {
	return judgedPages(files).flatMap(({ file, language }) => {
		const page = scanHtml(file.content)
		const footer = footerIn(page)
		if (footer === undefined) return []
		return [
			...columnFailures(file, page, footer, language),
			...finePrintFailures(file, page, footer),
		]
	})
}
