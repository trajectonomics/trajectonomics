import { describe, expect, it } from "bun:test"
import { OWNER_WRITTEN_PLACEHOLDER } from "../language/dictionary"
import { ROOT_LANGUAGE } from "../language/language"
import { ABSOLUTE_CLEAN_URL, dictionaryFor, languageBuildUrl } from "../language/languages"
import { orgDictionaryFor } from "../language/org-dictionary"
import { FI_DEMO_COMMAND, FI_DEMO_OUTPUT, FI_DEMO_SETUP_COMMANDS, INSTALL_PROMPT } from "../site"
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

	it("carries the landing copy: the headline, the subline and the release the page prints", () => {
		expect(LLMS_FULL_TXT).toContain(
			`## ${dictionary.heroHeadingPrefix} ${dictionary.heroHeadingAccent}`,
		)
		expect(LLMS_FULL_TXT).toContain(dictionary.heroSubline)
		expect(LLMS_FULL_TXT).toContain(`${dictionary.heroLicence} · ${dictionary.heroVersion}`)
	})

	it("renders every section the page shows, under the page's own headings", () => {
		for (const heading of [
			dictionary.actionHeading,
			dictionary.featuresHeading,
			dictionary.faqHeading,
		]) {
			expect(LLMS_FULL_TXT).toContain(`## ${heading}`)
		}
	})

	it("carries every FAQ answer, so an agent reads what a visitor can open", () => {
		for (const answer of dictionary.faqAnswers) {
			expect(LLMS_FULL_TXT).toContain(answer)
		}
	})

	it("carries no How it works section, because the page no longer has one", () => {
		expect(LLMS_FULL_TXT).not.toContain("How it works")
		expect(LLMS_FULL_TXT).not.toContain("Presentation layer")
		expect(LLMS_FULL_TXT).not.toContain("Logic layer")
	})

	it("lists every feature, in the order the page lists them", () => {
		for (const [index, title] of dictionary.featureTitles.entries()) {
			expect(LLMS_FULL_TXT).toContain(`- **${title}**: ${dictionary.featureCopies[index]}`)
		}
	})

	it("walks the demo from the first-time setup to the command and the answer it prints", () => {
		expect(LLMS_FULL_TXT).toContain(
			[
				"```bash",
				"# First-time setup:",
				FI_DEMO_SETUP_COMMANDS[0],
				"# Record your balance in the ledger first: an opening on or before the as-of date.",
				FI_DEMO_SETUP_COMMANDS[1],
				"# Fill base.json with your numbers, then apply it.",
				FI_DEMO_SETUP_COMMANDS[2],
				"",
				"# Ask when you reach financial independence:",
				FI_DEMO_COMMAND,
				"```",
			].join("\n"),
		)
		// The whole answer is here, line for line: the page no longer plays the demo, so this file is
		// the only place an agent reads the JSON the command prints.
		expect(LLMS_FULL_TXT).toContain(["```json", ...FI_DEMO_OUTPUT, "```"].join("\n"))
	})

	it("opens on the question and closes on the answer, in the page's own words", () => {
		expect(LLMS_FULL_TXT).toContain(`- ${dictionary.actionYou}: ${dictionary.actionQuestion}`)
		expect(LLMS_FULL_TXT).toContain(
			`- ${dictionary.actionAgent}: ${dictionary.actionAnswer} (${dictionary.actionProvenance})`,
		)
	})

	it("describes the desktop app's two views, because the page's wide cards show them", () => {
		for (const alt of dictionary.featureShotAlts) expect(LLMS_FULL_TXT).toContain(alt)
	})

	it("carries both transcripts, so the argument survives with no script", () => {
		for (const said of [
			dictionary.actionReask,
			dictionary.actionExplain,
			dictionary.actionGuessReason,
			dictionary.actionSure,
			dictionary.actionConfession,
			dictionary.actionGuideQuestion,
			dictionary.actionAttachName,
			dictionary.actionNeedMore,
			dictionary.actionData,
			dictionary.actionProvenance,
		]) {
			expect(LLMS_FULL_TXT).toContain(said)
		}
		expect(LLMS_FULL_TXT).toContain(dictionary.actionWithoutLabel)
		expect(LLMS_FULL_TXT).toContain(dictionary.actionWithLabel)
	})

	it("carries no run label, because the page has none", () => {
		expect(LLMS_FULL_TXT).not.toContain("Run 1")
	})

	it("prints the Prompt route sentence, and carries no Languages section", () => {
		expect(LLMS_FULL_TXT).toContain(INSTALL_PROMPT)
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
