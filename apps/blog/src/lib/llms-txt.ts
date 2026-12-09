import { DOCS_URL, SITE_HOME_URL, SOURCE_URL } from "./site"

/** The title llms.txt opens with: the blog's name, as the llmstxt.org shape names it. */
export const LLMS_TITLE = "Trajectonomics Blog"

/** One English page as the file lists it: its title, its canonical URL and its one-line description. */
export interface LlmsPage {
	readonly title: string
	readonly url: string
	readonly description: string
}

/**
 * The inputs of the file: the one-line summary the front page states, the product guides (each a hub
 * page), and the English Posts to list.
 */
export interface LlmsInput {
	readonly summary: string
	readonly guides: readonly LlmsPage[]
	readonly posts: readonly LlmsPage[]
}

/** The places outside the blog the file links, in the order it lists them. */
const ELSEWHERE: readonly { readonly label: string; readonly url: string }[] = Object.freeze([
	{ label: "Site", url: SITE_HOME_URL },
	{ label: "Docs", url: DOCS_URL },
	{ label: "GitHub", url: SOURCE_URL },
])

/** One page as a list item: its title linked to its canonical URL, then its description. */
function pageLine(page: LlmsPage): string {
	return `- [${page.title}](${page.url}): ${page.description}`
}

/** A section of the file: its heading, then its items, or nothing when it has none. */
function section(heading: string, pages: readonly LlmsPage[]): readonly string[] {
	return [`## ${heading}`, "", ...(pages.length === 0 ? [] : [...pages.map(pageLine), ""])]
}

/**
 * The blog's llms.txt in the llmstxt.org shape: a title, a one-line summary, the product guides, the
 * English Posts, then the places the blog links. Data in, text out: the caller reads the pages.
 */
export function llmsTxt(input: LlmsInput): string {
	return [
		`# ${LLMS_TITLE}`,
		"",
		`> ${input.summary}`,
		"",
		...section("Product guides", input.guides),
		...section("Posts", input.posts),
		"## Elsewhere",
		"",
		...ELSEWHERE.map((link) => `- [${link.label}](${link.url})`),
		"",
	].join("\n")
}
