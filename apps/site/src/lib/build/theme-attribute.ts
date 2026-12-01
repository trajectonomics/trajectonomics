import { isShippedTheme, SITE_THEME } from "../design/shipped-themes"
import type { DesignTokens } from "../design/tokens"
import { type BuiltFile, builtPages } from "./built-files"
import type { BuildFailure } from "./failures"
import { buildFailure } from "./failures"
import { elementsByTag, type ScannedPage, scanHtml } from "./html"

/** The page asks for the one Theme every build ships, and the published CSS defines it. */
function checkPage(path: string, page: ScannedPage, tokens: DesignTokens): readonly BuildFailure[] {
	const [html] = elementsByTag(page, "html")
	const requested = html?.attributes["data-theme"]
	if (requested === undefined) {
		return [
			buildFailure(
				"THEME_ATTRIBUTE_MISSING",
				path,
				"<html> has no data-theme, so the page is unstyled (design-system ADR 0005).",
			),
		]
	}
	const published = tokens.themes.map((theme) => theme.name).join(", ")
	if (!tokens.themes.some((theme) => theme.name === requested)) {
		return [
			buildFailure(
				"THEME_ATTRIBUTE_NOT_PUBLISHED",
				path,
				`data-theme="${requested}" names no Theme the published CSS defines (${published}).`,
			),
		]
	}
	if (isShippedTheme(requested)) return []
	return [
		buildFailure(
			"THEME_ATTRIBUTE_NOT_SHIPPED",
			path,
			`data-theme="${requested}" names a Theme the Site does not ship (${SITE_THEME}).`,
		),
	]
}

/** Every built page asks for the one Theme the Site ships, and the published CSS defines it. */
export function checkThemeAttribute(
	files: readonly BuiltFile[],
	tokens: DesignTokens,
): readonly BuildFailure[] {
	return builtPages(files).flatMap((file) => checkPage(file.path, scanHtml(file.content), tokens))
}
