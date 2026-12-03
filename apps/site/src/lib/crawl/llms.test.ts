import { describe, expect, it } from "bun:test"
import { OWNER_WRITTEN_PLACEHOLDER } from "../language/dictionary"
import { ROOT_LANGUAGE } from "../language/language"
import { ABSOLUTE_CLEAN_URL, languageBuildUrl } from "../language/languages"
import { orgDictionaryFor } from "../language/org-dictionary"
import {
	DOCS_CLI_INSTALL_URL,
	DOCS_CLI_URL,
	DOCS_URL,
	GITHUB_CLI_URL,
	GITHUB_SKILLS_URL,
	INSTALL_PROMPT,
	SKILLS_LICENCE_URL,
} from "../site"
import { ABSOLUTE_OPENJOT_URL } from "../site/openjot"
import { ABSOLUTE_OPENRETIRE_URL } from "../site/openretire"
import { LLMS_FILE, LLMS_TXT } from "./llms"
import { LLMS_FULL_TXT } from "./llms-full"
import { linkCount } from "./llms-markdown"

/** The `## ` section titles the file states, in order. */
function titles(): readonly string[] {
	return LLMS_TXT.split("\n")
		.filter((line) => line.startsWith("## "))
		.map((line) => line.slice(3))
}

describe("the short Answer engine file", () => {
	it("is named for llmstxt.org and opens with the organisation's name as one `#` heading", () => {
		expect(LLMS_FILE).toBe("llms.txt")
		expect(LLMS_TXT.startsWith(`# ${orgDictionaryFor(ROOT_LANGUAGE).heroEyebrow}\n\n> `)).toBe(true)
	})

	it("summarises the Site in the one line the organisation's Dictionary states for the root Language", () => {
		expect(LLMS_TXT).toContain(`> ${orgDictionaryFor(ROOT_LANGUAGE).description}\n`)
	})

	it("names both products' own pages, so a reader reaches either from the root file", () => {
		expect(LLMS_TXT).toContain(`](${ABSOLUTE_OPENRETIRE_URL})`)
		expect(LLMS_TXT).toContain(`](${ABSOLUTE_OPENJOT_URL})`)
	})

	it("names the sections a reader needs: the Site, the docs, the source, the install and the licence", () => {
		expect(titles()).toEqual(["Site", "Docs", "Source", "Install", "License"])
	})

	it("links the Site's one address, once, and no Language build path", () => {
		expect(linkCount(LLMS_TXT, ABSOLUTE_CLEAN_URL)).toBe(1)
		expect(LLMS_TXT).not.toContain(`](${languageBuildUrl("th")})`)
	})

	it("links the Docs Portal, both repositories and the AGPL-3.0-only licence the footer links", () => {
		for (const url of [
			DOCS_URL,
			DOCS_CLI_URL,
			DOCS_CLI_INSTALL_URL,
			GITHUB_CLI_URL,
			GITHUB_SKILLS_URL,
			SKILLS_LICENCE_URL,
		]) {
			expect(LLMS_TXT).toContain(`](${url})`)
		}
	})

	it("prints the one Prompt route sentence the Site shows, word for word", () => {
		expect(LLMS_TXT).toContain(INSTALL_PROMPT)
	})

	it("carries no text the owner has not written, and no placeholder for it", () => {
		expect(LLMS_TXT).not.toContain(OWNER_WRITTEN_PLACEHOLDER)
	})

	it("writes every link as one absolute URL, never two URLs run together", () => {
		for (const file of [LLMS_TXT, LLMS_FULL_TXT]) {
			for (const link of file.matchAll(/\]\(([^)\s]+)\)/g)) {
				const href = link[1] ?? ""
				expect(new URL(href).protocol).toMatch(/^https?:$/)
				expect(href.indexOf("https://", 1)).toBe(-1)
			}
		}
	})
})
