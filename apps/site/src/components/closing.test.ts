import { describe, expect, it } from "bun:test"
import { elementsByTag, textOf } from "../lib/build/html"
import { LANGUAGES, languageEntry } from "../lib/language/languages"
import Closing from "./Closing.astro"
import { renderComponent } from "./testing/render"
import { headings, scanComponent } from "./testing/scan"

describe("the closing section in every Language", () => {
	for (const { language } of LANGUAGES) {
		const dictionary = languageEntry(language).dictionary

		it(`carries one h2 with the closing heading (${language})`, async () => {
			const page = scanComponent(await renderComponent(Closing, { dictionary }))
			expect(headings(page).map((element) => element.tag)).toEqual(["h2"])
			const h2 = elementsByTag(page, "h2")[0]
			if (h2 === undefined) throw new Error("the section rendered no h2")
			expect(textOf(page, h2)).toBe(dictionary.ctaHeading)
		})

		it(`offers no Copy control and no visible prompt (${language})`, async () => {
			const page = scanComponent(await renderComponent(Closing, { dictionary }))
			expect(elementsByTag(page, "button")).toHaveLength(0)
			expect(elementsByTag(page, "code")).toHaveLength(0)
		})

		it(`offers one visible link back to the live preview (${language})`, async () => {
			const page = scanComponent(await renderComponent(Closing, { dictionary }))
			const links = elementsByTag(page, "a")
			expect(
				links.map((anchor) => ({
					href: anchor.attributes["href"],
					text: textOf(page, anchor).trim(),
				})),
			).toEqual([{ href: "#demo", text: dictionary.ctaDemoLink }])
			for (const anchor of links) {
				expect("hidden" in anchor.attributes).toBe(false)
			}
		})

		it(`marks the filled link as the demo control and names its block #install (${language})`, async () => {
			const page = scanComponent(await renderComponent(Closing, { dictionary }))
			const primary = elementsByTag(page, "a").find(
				(anchor) => anchor.attributes["data-closing-demo"] !== undefined,
			)
			if (primary === undefined) throw new Error("the closing section rendered no demo link")
			expect(primary.attributes["href"]).toBe("#demo")
			expect("hidden" in primary.attributes).toBe(false)
			const install = page.elements.find((element) => element.attributes["id"] === "install")
			if (install === undefined) throw new Error("the closing section rendered no #install block")
			expect(primary.ancestors.includes(install)).toBe(true)
		})
	}
})
