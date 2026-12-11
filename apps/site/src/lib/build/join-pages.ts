import { JOIN_LANGUAGES, joinBuildFile } from "../language/join-dictionary"
import type { BuiltFile } from "./built-files"
import { fileAt } from "./built-files"
import type { BuildFailure } from "./failures"
import { buildFailure } from "./failures"
import { elementsByTag, scanHtml } from "./html"
import { checkDeclaredLanguage } from "./page-language"
import { pageUrl } from "./page-url"

/**
 * The Join page's head rules: indexed nowhere, and not one script. Its address carries an invite
 * secret after `#`, so a script here could read or send what no other page's script may touch (#1518).
 */
function headFailures(file: BuiltFile): readonly BuildFailure[] {
	const page = scanHtml(file.content)
	const path = pageUrl(file.path)
	const failures: BuildFailure[] = []
	const robots = elementsByTag(page, "meta").find(
		(meta) => meta.attributes["name"]?.toLowerCase() === "robots",
	)
	if (!/\bnoindex\b/i.test(robots?.attributes["content"] ?? "")) {
		failures.push(
			buildFailure(
				"NOINDEX_MISSING",
				path,
				"is not marked noindex, so a crawler indexes the page an invite link lands on.",
			),
		)
	}
	if (elementsByTag(page, "script").length > 0) {
		failures.push(
			buildFailure(
				"JOIN_PAGE_HAS_SCRIPT",
				path,
				"carries a script, but the Join page runs none: its address holds an invite secret after #.",
			),
		)
	}
	return failures
}

/** The Join page is built in every Language, declares it, stays out of every index, and runs no script. */
export function checkJoinPages(files: readonly BuiltFile[]): readonly BuildFailure[] {
	return JOIN_LANGUAGES.flatMap((entry) => {
		const file = fileAt(files, joinBuildFile(entry.language))
		if (file === undefined) {
			return [
				buildFailure(
					"JOIN_PAGE_MISSING",
					pageUrl(joinBuildFile(entry.language)),
					`the build produced no ${entry.language} Join page at ${pageUrl(joinBuildFile(entry.language))}, so an invite link landing there has no page.`,
				),
			]
		}
		return [...checkDeclaredLanguage(file, entry.language), ...headFailures(file)]
	})
}
