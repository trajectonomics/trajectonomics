import { type ThemePaint, themePaint } from "../design/theme-paint"
import type { DesignTokens } from "../design/tokens"
import { type BuiltFile, builtPages } from "./built-files"
import type { BuildFailure } from "./failures"
import { buildFailure } from "./failures"
import { elementsByTag, type HtmlElement, type ScannedPage, scanHtml } from "./html"
import { pageUrl } from "./page-url"

/** The meta a page paints the browser's chrome with. */
const BAR_META = "theme-color"

/** Every theme-color meta on a page, in document order. */
function paintsOf(page: ScannedPage): readonly HtmlElement[] {
	return elementsByTag(page, "meta").filter(
		(meta) => meta.attributes["name"]?.toLowerCase() === BAR_META,
	)
}

/** The one paint is present, with no device query and at the colour the Theme publishes. */
function checkPaint(
	path: string,
	metas: readonly HtmlElement[],
	paint: ThemePaint,
): readonly BuildFailure[] {
	if (metas.length === 0) {
		return [
			buildFailure(
				"THEME_COLOUR_MISSING",
				path,
				`carries no theme-color for the ${paint.theme} Theme, so the browser bar takes its own colour.`,
			),
		]
	}
	if (metas.length > 1) {
		return [
			buildFailure(
				"THEME_COLOUR_DUPLICATE",
				path,
				`carries ${metas.length} theme-color paints for the ${paint.theme} Theme, not one.`,
			),
		]
	}
	const [meta] = metas
	const written = meta?.attributes["media"]
	if (written !== undefined) {
		return [
			buildFailure(
				"THEME_COLOUR_MEDIA_NOT_SHIPPED",
				path,
				`carries a theme-color under media "${written}", not no media: every device paints the ${paint.theme} Theme.`,
			),
		]
	}
	const colour = meta?.attributes["content"] ?? ""
	if (colour === paint.colour) return []
	return [
		buildFailure(
			"THEME_COLOUR_NOT_PUBLISHED",
			path,
			`paints the ${paint.theme} Theme's bar "${colour}", not the published "${paint.colour}".`,
		),
	]
}

/** Every built page paints the browser's bar with the shipped Theme's background, once, with no media. */
export function checkThemeColour(
	files: readonly BuiltFile[],
	tokens: DesignTokens,
): readonly BuildFailure[] {
	const paint = themePaint(tokens)
	if (paint === undefined) return []
	return builtPages(files).flatMap((file) => {
		const path = pageUrl(file.path)
		return checkPaint(path, paintsOf(scanHtml(file.content)), paint)
	})
}
