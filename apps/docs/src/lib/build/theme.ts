import type { BuiltFile } from "./built-files"
import type { BuildFailure } from "./failures"
import { buildFailure } from "./failures"
import { tagAttribute } from "./html"
import { isRedirectPage } from "./redirect-page"

/** The one Theme the Docs Portal ships (ADR 0020): every built page names it on `<html>`. */
export const LIGHT_THEME = "light"

/** The dark Theme's class, which no `<html>` may carry while the Docs Portal ships the light Theme. */
const DARK_CLASS = "dark"

/** Fumadocs' theme switch marks its control with this attribute. */
const THEME_TOGGLE = /\bdata-theme-toggle\b/

const HTML_TAG = /<html\b([^>]*)>/i

/** The attributes of the document's `<html>` start tag; empty when the page has none. */
function htmlAttributes(content: string): string {
	return HTML_TAG.exec(content)?.[1] ?? ""
}

function classesOf(attributes: string): readonly string[] {
	return (tagAttribute(attributes, "class") ?? "").split(/\s+/).filter((name) => name.length > 0)
}

function pageFailures(page: BuiltFile): readonly BuildFailure[] {
	const attributes = htmlAttributes(page.content)
	const failures: BuildFailure[] = []
	if (tagAttribute(attributes, "data-theme") !== LIGHT_THEME) {
		failures.push(
			buildFailure(
				"THEME_NOT_LIGHT",
				page.path,
				`the <html> element does not declare data-theme="${LIGHT_THEME}"`,
			),
		)
	}
	if (classesOf(attributes).includes(DARK_CLASS)) {
		failures.push(
			buildFailure(
				"THEME_DARK_CLASS",
				page.path,
				`the <html> element carries the ${DARK_CLASS} class`,
			),
		)
	}
	if (THEME_TOGGLE.test(page.content)) {
		failures.push(
			buildFailure("THEME_TOGGLE_PRESENT", page.path, "the page renders a theme toggle"),
		)
	}
	return failures
}

/** Failures for every built page whose `<html>` is not light, carries the dark class, or still offers a theme toggle. */
export function checkTheme(files: readonly BuiltFile[]): readonly BuildFailure[] {
	return files
		.filter((file) => file.path.endsWith(".html") && !isRedirectPage(file.content))
		.flatMap(pageFailures)
}
