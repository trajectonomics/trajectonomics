import { DOCS_BASE_PATH, isTabPath, TABS, tabUrl } from "../tabs"
import type { BuiltFile } from "./built-files"
import { fileAt, portalAsset } from "./built-files"
import type { BuildFailure } from "./failures"
import { buildFailure } from "./failures"
import { anchors, elementContent } from "./html"
import { isRedirectPage } from "./redirect-page"
import { indexedPageIds, parseSearchIndex, SEARCH_INDEX_FILE } from "./search-index"

/** Assets-root path of the built Landing Page. */
export const LANDING_PAGE_FILE = portalAsset("index.html")

/**
 * The id of the Landing Page's audiences section, which holds the one entry per Tab. The hero's two start
 * links also lead into the Tabs, so the check reads this section alone.
 */
export const AUDIENCES_ID = "audiences"

/** The page ids the search index must not answer with: the Landing Page, with or without a slash. */
const LANDING_PAGE_IDS: readonly string[] = [DOCS_BASE_PATH, `${DOCS_BASE_PATH}/`]

function pageFailures(page: BuiltFile): readonly BuildFailure[] {
	if (isRedirectPage(page.content)) {
		return [buildFailure("LANDING_PAGE_REDIRECT", page.path, "the Landing Page is a meta refresh")]
	}
	const failures: BuildFailure[] = []
	// The audiences section's links are the only entries into a Tab there; the header's Tabs are the
	// shell's own and are checked by `checkHeaderTabs`.
	const links = anchors(elementContent(page.content, AUDIENCES_ID) ?? "")
		.map((link) => link.href)
		.filter(
			(href): href is string => href !== undefined && TABS.some((tab) => isTabPath(tab, href)),
		)
	const expected = TABS.map(tabUrl)
	if (links.length !== expected.length || !expected.every((url, at) => links[at] === url)) {
		const found = links.length === 0 ? "none" : links.join(", ")
		failures.push(
			buildFailure(
				"LANDING_PAGE_LINKS",
				page.path,
				`the Landing Page's audiences section links to ${found} in the Tabs, expected exactly ${expected.join(", ")}`,
			),
		)
	}
	return failures
}

function indexFailures(files: readonly BuiltFile[]): readonly BuildFailure[] {
	const file = fileAt(files, SEARCH_INDEX_FILE)
	const index = file === undefined ? undefined : parseSearchIndex(file.content)
	if (index === undefined) return []
	const indexed = indexedPageIds(index)
	return LANDING_PAGE_IDS.filter((id) => indexed.has(id)).map((id) =>
		buildFailure(
			"LANDING_PAGE_INDEXED",
			SEARCH_INDEX_FILE,
			`the search index has an entry for the Landing Page (${id})`,
		),
	)
}

/** Failures for a Landing Page that redirects, links wrongly into the Tabs, or is searchable. */
export function checkLandingPage(files: readonly BuiltFile[]): readonly BuildFailure[] {
	const page = fileAt(files, LANDING_PAGE_FILE)
	return [...(page === undefined ? [] : pageFailures(page)), ...indexFailures(files)]
}
