import { describe, expect, it } from "bun:test"
import { elementsByTag, textOf } from "../lib/build/html"
import { LANGUAGES, languageEntry } from "../lib/language/languages"
import { INSTALL_PROMPT } from "../lib/site"
import AgentsCli from "./AgentsCli.astro"
import { renderComponent } from "./testing/render"
import { headings, scanComponent, withAttribute } from "./testing/scan"

describe("the CLI and agents section in every Language", () => {
	for (const { language } of LANGUAGES) {
		const dictionary = languageEntry(language).dictionary

		it(`carries one h2, the agents heading, and no deeper heading (${language})`, async () => {
			const page = scanComponent(await renderComponent(AgentsCli, { dictionary }))
			expect(headings(page).map((element) => element.tag)).toEqual(["h2"])
			const h2 = elementsByTag(page, "h2")[0]
			if (h2 === undefined) throw new Error("the section rendered no h2")
			expect(textOf(page, h2)).toBe(dictionary.agentsHeading)
		})

		it(`writes its eyebrow and lede above and below the heading (${language})`, async () => {
			const page = scanComponent(await renderComponent(AgentsCli, { dictionary }))
			const eyebrow = elementsByTag(page, "p").find((element) =>
				element.attributes["class"]?.split(/\s+/).includes("eyebrow"),
			)
			const lede = withAttribute(page, "data-agents-cli")[0]
			if (eyebrow === undefined || lede === undefined) throw new Error("the section lost a part")
			expect(textOf(page, eyebrow)).toBe(dictionary.agentsEyebrow)
			const ledeText = elementsByTag(page, "p").find((element) =>
				element.attributes["class"]?.split(/\s+/).includes("agents-cli-lede"),
			)
			if (ledeText === undefined) throw new Error("the section rendered no lede")
			expect(textOf(page, ledeText)).toBe(dictionary.agentsLede)
			const h2 = elementsByTag(page, "h2")[0]
			if (h2 === undefined) throw new Error("the section rendered no h2")
			expect(page.elements.indexOf(eyebrow)).toBeLessThan(page.elements.indexOf(h2))
			expect(page.elements.indexOf(h2)).toBeLessThan(page.elements.indexOf(ledeText))
		})

		it(`renders the copy prompt inside #install, with the install prompt text (${language})`, async () => {
			const page = scanComponent(await renderComponent(AgentsCli, { dictionary }))
			const install = page.elements.find((element) => element.attributes["id"] === "install")
			if (install === undefined) throw new Error("the section rendered no #install anchor")
			const prompt = withAttribute(page, "data-install-prompt")[0]
			const copy = withAttribute(page, "data-copy-prompt")[0]
			if (prompt === undefined || copy === undefined)
				throw new Error("the section rendered no prompt")
			expect(prompt.ancestors.includes(install)).toBe(true)
			expect(copy.ancestors.includes(install)).toBe(true)
			expect(textOf(page, prompt)).toBe(INSTALL_PROMPT)
		})

		it(`sits on the muted band, as a secondary section (${language})`, async () => {
			const page = scanComponent(await renderComponent(AgentsCli, { dictionary }))
			const band = withAttribute(page, "data-agents-cli")[0]
			expect(band?.tag).toBe("section")
			expect(band?.attributes["class"]).toContain("bg-muted")
		})
	}
})
