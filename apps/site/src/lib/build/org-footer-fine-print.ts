import type { BuiltFile } from "./built-files"
import type { BuildFailure } from "./failures"
import { buildFailure } from "./failures"
import { elementsByTag, type HtmlElement, type ScannedPage } from "./html"

/** The attribute that marks a facts strip, which no page's footer states any more (ADR 0052). */
const FACTS = "data-facts"

/** A facts strip anywhere on the page: no footer states facts any more (ADR 0052). */
function factsFailures(file: BuiltFile, page: ScannedPage): readonly BuildFailure[] {
	if (!page.elements.some((element) => FACTS in element.attributes)) return []
	return [
		buildFailure(
			"ORG_FOOTER_FACTS_PRESENT",
			file.path,
			"the page carries a facts strip; no page states facts in its footer any more (ADR 0052).",
		),
	]
}

/** A release line and its machine date in the footer: no page prints a release any more (ADR 0046). */
function releaseFailures(
	file: BuiltFile,
	page: ScannedPage,
	footer: HtmlElement,
): readonly BuildFailure[] {
	const time = elementsByTag(page, "time").some((element) => element.ancestors.includes(footer))
	if (!time) return []
	return [
		buildFailure(
			"ORG_FOOTER_RELEASE_LINE_PRESENT",
			file.path,
			"the footer carries a release line and its date; no page prints a release any more (ADR 0046).",
		),
	]
}

/** The fine print no page's footer carries any more: a facts strip, and a release line in the footer. */
export function finePrintFailures(
	file: BuiltFile,
	page: ScannedPage,
	footer: HtmlElement,
): readonly BuildFailure[] {
	return [...factsFailures(file, page), ...releaseFailures(file, page, footer)]
}
