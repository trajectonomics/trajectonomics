import { describe, expect, it } from "bun:test"
import { type HtmlElement, type ScannedPage, scriptElements, textOf } from "../lib/build/html"
import { unescapeText } from "../lib/build/html-tag"
import { LANGUAGES } from "../lib/language/languages"
import { openJotDictionaryFor } from "../lib/language/openjot-dictionary"
import { TESTER_PROGRESS, testerWords } from "../lib/site/testers"
import OpenJotTesterProgress from "./openjot/OpenJotTesterProgress.astro"
import { renderComponent } from "./testing/render"
import { scanComponent, withAttribute, withClass } from "./testing/scan"

function one(elements: readonly HtmlElement[], what: string): HtmlElement {
	const element = elements[0]
	expect(elements, `one ${what}`).toHaveLength(1)
	if (element === undefined) throw new Error(`the ${what} is missing`)
	return element
}

function text(page: ScannedPage, element: HtmlElement): string {
	return unescapeText(textOf(page, element))
}

describe("the OpenJot tester goal counter", () => {
	for (const { language } of LANGUAGES) {
		it(`shows the count, the bar and what is left (${language})`, async () => {
			const dictionary = openJotDictionaryFor(language)
			const html = await renderComponent(OpenJotTesterProgress, { dictionary })
			const page = scanComponent(html)
			// The counter sits inside the testers section, so its count is plain text, not a link to it.
			const count = one(withClass(page, "openjot-tester-progress-count"), "count")
			expect(html).not.toContain("<a ")
			expect(text(page, count)).toBe(testerWords(dictionary.testerProgressCount, TESTER_PROGRESS))
			const bar = one(withAttribute(page, "role", "progressbar"), "progress bar")
			expect(bar.attributes["aria-label"]).toBe(dictionary.testerProgressEyebrow)
			expect(bar.attributes["aria-valuemin"]).toBe("0")
			expect(bar.attributes["aria-valuemax"]).toBe(String(TESTER_PROGRESS.goal))
			expect(bar.attributes["aria-valuenow"]).toBe(String(TESTER_PROGRESS.current))
			expect(bar.attributes["aria-valuetext"]).toBe(
				testerWords(dictionary.testerProgressAria, TESTER_PROGRESS),
			)
			const sentence = one(withClass(page, "openjot-tester-progress-sentence"), "sentence")
			const template = TESTER_PROGRESS.isGoalReached
				? dictionary.testerProgressReached
				: dictionary.testerProgressRemaining
			expect(text(page, sentence)).toBe(testerWords(template, TESTER_PROGRESS))
			expect(scriptElements(html)).toEqual([])
		})
	}
})
