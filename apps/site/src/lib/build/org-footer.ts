import type { Language } from "../language/language"
import { languageEntry } from "../language/languages"
import { orgDictionaryFor } from "../language/org-dictionary"
import { type FooterLink, organisationFooterColumns } from "../site/footer"
import type { BuiltFile } from "./built-files"
import type { BuildFailure } from "./failures"
import { buildFailure } from "./failures"
import { elementsByTag, type HtmlElement, type ScannedPage, scanHtml, textOf } from "./html"
import { builtOrganisationPages } from "./language-pages"

/** The landmark the footer is: the organisation footer's links sit inside it, with no fine print. */
const FOOTER = "footer"

/** The attribute that marks a product footer's strip of facts, which the organisation footer drops. */
const FACTS = "data-facts"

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

/** The three columns the organisation footer must show, each label and every link it carries. */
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
						`the organisation footer shows no "${column.label}" column.`,
					),
				]),
		...column.links.flatMap((link) =>
			linkIn(page, footer, link) === undefined
				? [
						buildFailure(
							"ORG_FOOTER_LINK_MISSING",
							file.path,
							`the organisation footer has no "${link.text}" link to ${link.href}.`,
						),
					]
				: [],
		),
	])
}

/** The product footer's strip of facts is nowhere on the page. */
function factsFailures(file: BuiltFile, page: ScannedPage): readonly BuildFailure[] {
	if (!page.elements.some((element) => FACTS in element.attributes)) return []
	return [
		buildFailure(
			"ORG_FOOTER_FACTS_PRESENT",
			file.path,
			"the organisation footer carries a facts strip; that strip belongs to a product footer.",
		),
	]
}

/** The release line and its machine date are a product footer's, and the page shows neither. */
function releaseFailures(
	file: BuiltFile,
	page: ScannedPage,
	footer: HtmlElement,
	language: Language,
): readonly BuildFailure[] {
	const dictionary = languageEntry(language).dictionary
	const line = textOf(page, footer).includes(dictionary.releaseLine)
	const time = elementsByTag(page, "time").some((element) => element.ancestors.includes(footer))
	if (!line && !time) return []
	return [
		buildFailure(
			"ORG_FOOTER_RELEASE_LINE_PRESENT",
			file.path,
			"the organisation footer carries a release line and its date; those belong to a product footer.",
		),
	]
}

/** The organisation home ends with the organisation footer: its three columns, and no product fine print. */
export function checkOrgFooter(files: readonly BuiltFile[]): readonly BuildFailure[] {
	return builtOrganisationPages(files).flatMap(({ page: config, file }) => {
		const page = scanHtml(file.content)
		const footer = footerIn(page)
		if (footer === undefined) return []
		return [
			...columnFailures(file, page, footer, config.language),
			...factsFailures(file, page),
			...releaseFailures(file, page, footer, config.language),
		]
	})
}
