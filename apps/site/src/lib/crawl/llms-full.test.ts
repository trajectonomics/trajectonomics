import { describe, expect, it } from "bun:test"
import { OWNER_WRITTEN_PLACEHOLDER } from "../language/dictionary"
import { ROOT_LANGUAGE } from "../language/language"
import { ABSOLUTE_CLEAN_URL, dictionaryFor, languageBuildUrl } from "../language/languages"
import { orgDictionaryFor } from "../language/org-dictionary"
import { DOCS_URL, LICENCE_URL } from "../site"
import { ABSOLUTE_OPENRETIRE_URL } from "../site/openretire"
import { LLMS_FULL_FILE, LLMS_FULL_TXT } from "./llms-full"
import { linkCount } from "./llms-markdown"

/** The English Dictionary the file is written from. */
const dictionary = dictionaryFor(ROOT_LANGUAGE)

describe("the full Answer engine file", () => {
	it("is named for llmstxt.org and opens with the organisation's own document title", () => {
		expect(LLMS_FULL_FILE).toBe("llms-full.txt")
		expect(
			LLMS_FULL_TXT.startsWith(`# ${orgDictionaryFor(ROOT_LANGUAGE).documentTitle}\n\n> `),
		).toBe(true)
	})

	it("keeps the product's facts under an OpenRetire heading that points at its own page", () => {
		expect(LLMS_FULL_TXT).toContain(`## OpenRetire\n`)
		expect(LLMS_FULL_TXT).toContain(`](${ABSOLUTE_OPENRETIRE_URL})`)
	})

	it("carries the landing copy: the headline and the subline the page prints", () => {
		expect(LLMS_FULL_TXT).toContain(
			`## ${dictionary.heroHeadingPrefix} ${dictionary.heroHeadingAccent}`,
		)
		expect(LLMS_FULL_TXT).toContain(dictionary.heroSubline)
	})

	it("renders every section the page shows, under the page's own headings", () => {
		for (const heading of [dictionary.featuresHeading, dictionary.faqHeading]) {
			expect(LLMS_FULL_TXT).toContain(`## ${heading}`)
		}
	})

	it("carries every FAQ answer, so an agent reads what a visitor can open", () => {
		for (const answer of dictionary.faqAnswers) {
			expect(LLMS_FULL_TXT).toContain(answer)
		}
	})

	it("lists every feature, in the order the page lists them", () => {
		for (const [index, title] of dictionary.featureTitles.entries()) {
			expect(LLMS_FULL_TXT).toContain(`- **${title}**: ${dictionary.featureCopies[index]}`)
		}
	})

	it("carries no CLI transcript, install prompt or release line, because the page carries none", () => {
		expect(LLMS_FULL_TXT).not.toContain("## Install")
		expect(LLMS_FULL_TXT).not.toContain("traj skill")
		expect(LLMS_FULL_TXT).not.toMatch(/\bv\d+\.\d+\.\d+\b/)
	})

	it("links the Docs Portal and the licence the footer links", () => {
		expect(LLMS_FULL_TXT).toContain(`## Docs\n`)
		expect(LLMS_FULL_TXT).toContain(`](${DOCS_URL})`)
		expect(LLMS_FULL_TXT).toContain(`## License\n`)
		expect(LLMS_FULL_TXT).toContain(`](${LICENCE_URL})`)
	})

	it("carries no run label, because the page has none", () => {
		expect(LLMS_FULL_TXT).not.toContain("Run 1")
	})

	it("carries no Languages section", () => {
		expect(LLMS_FULL_TXT).not.toContain("## Languages")
	})

	it("links the Site's one address, once, and no Language build path", () => {
		expect(linkCount(LLMS_FULL_TXT, ABSOLUTE_CLEAN_URL)).toBe(1)
		expect(LLMS_FULL_TXT).not.toContain(`](${languageBuildUrl("th")})`)
	})

	it("carries no text the owner has not written, and no placeholder for it", () => {
		expect(LLMS_FULL_TXT).not.toContain(OWNER_WRITTEN_PLACEHOLDER)
	})
})
