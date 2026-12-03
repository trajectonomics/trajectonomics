import { DEMO_PATH, DOCS_CLI_INSTALL_PATH, DOCS_PATH, GITHUB_SKILLS_URL } from "../site"
import type { BuiltFile } from "./built-files"
import type { BuildFailure, BuildFailureCode } from "./failures"
import { buildFailure } from "./failures"
import { elementsByTag, scanHtml } from "./html"
import { builtLanguagePages } from "./language-pages"
import { pageUrl } from "./page-url"

/** One link a Language document must carry, by `href` alone: the Dictionary supplies the text. */
const REQUIRED_LINKS = [
	{ href: DEMO_PATH, code: "PAGE_DEMO_LINK_MISSING" },
	{ href: DOCS_PATH, code: "PAGE_DOCS_LINK_MISSING" },
	{ href: DOCS_CLI_INSTALL_PATH, code: "PAGE_CLI_INSTALL_LINK_MISSING" },
	{ href: GITHUB_SKILLS_URL, code: "PAGE_SKILLS_LINK_MISSING" },
] as const satisfies readonly { href: string; code: BuildFailureCode }[]

/**
 * Every Language document that carries the product's way out links the Docs Portal, the CLI
 * installation page and the skills repository: the organisation home and the OpenRetire page.
 */
export function checkPageLinks(files: readonly BuiltFile[]): readonly BuildFailure[] {
	return builtLanguagePages(files)
		.filter(({ page }) => page.kind === "home" || page.kind === "openretire")
		.flatMap(({ file }) => {
			const hrefs = elementsByTag(scanHtml(file.content), "a").map(
				(anchor) => anchor.attributes["href"],
			)
			return REQUIRED_LINKS.filter((link) => !hrefs.includes(link.href)).map((link) =>
				buildFailure(link.code, pageUrl(file.path), `has no <a href="${link.href}">.`),
			)
		})
}
