import { SITE_THEME } from "../design/shipped-themes"
import { type BuiltFile, builtPages } from "./built-files"
import type { BuildFailure } from "./failures"
import { buildFailure } from "./failures"
import { pageStylesheets } from "./page-stylesheets"
import { pageUrl } from "./page-url"

/** The declaration that makes the browser's own chrome follow the shipped Theme, whatever the device asks for. */
function statesScheme(theme: string): RegExp {
	return new RegExp(`color-scheme\\s*:\\s*(?:only\\s+)?${theme}\\b`, "i")
}

/** Every page's stylesheet states the shipped Theme's `color-scheme`, which no `data-theme` can express. */
export function checkThemeColourScheme(files: readonly BuiltFile[]): readonly BuildFailure[] {
	return builtPages(files).flatMap((file) => {
		const sheets = pageStylesheets(files, file).files
		if (sheets.some((sheet) => statesScheme(SITE_THEME).test(sheet.content))) return []
		return [
			buildFailure(
				"THEME_COLOUR_SCHEME_MISSING",
				pageUrl(file.path),
				`the stylesheet this page loads states no \`color-scheme: ${SITE_THEME}\`, so the browser's own scrollbars do not follow the page.`,
			),
		]
	})
}
