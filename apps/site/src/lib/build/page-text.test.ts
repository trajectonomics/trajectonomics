import { describe, expect, it } from "bun:test"
import { dictionaryFor } from "../language/languages"
import { orgDictionaryFor } from "../language/org-dictionary"
import { checkPageText } from "./page-text"
import { heroCodes, heroHome } from "./testing/hero"
import { home } from "./testing/homes"

/** The organisation home's headline and sub-line, the words its page renders above any other text. */
function orgBody(): string {
	const dictionary = orgDictionaryFor("en")
	return `<h1><span>${dictionary.heroHeadingPrefix}</span> <span>${dictionary.heroHeadingAccent}</span></h1><p>${dictionary.heroSubline}</p>`
}

describe("the text every page renders", () => {
	it("passes every page, whose headline and sub-line are its Dictionary's and whose disclaimer is OpenRetire's once", () => {
		expect(heroCodes(checkPageText)).toEqual([])
	})

	it("fails a home whose hero shows a different headline", () => {
		expect(heroCodes(checkPageText, heroHome("en", { headline: "Another claim." }))).toEqual([
			"HEADLINE_NOT_RENDERED",
		])
	})

	it("fails a home whose hero lost the accent the headline highlights", () => {
		const plain = dictionaryFor("en").heroHeadingPrefix
		expect(heroCodes(checkPageText, heroHome("en", { headline: `<span>${plain}</span>` }))).toEqual(
			["HEADLINE_NOT_RENDERED"],
		)
	})

	it("fails a home whose sub-line is not the one the Dictionary names", () => {
		expect(heroCodes(checkPageText, heroHome("en", { subline: "Something shorter." }))).toEqual([
			"SUBLINE_NOT_RENDERED",
		])
	})

	it("fails the OpenRetire page that does not state its disclaimer", () => {
		expect(heroCodes(checkPageText, heroHome("en", { disclaimer: "" }))).toEqual([
			"DISCLAIMER_NOT_RENDERED",
		])
	})

	it("fails the OpenRetire page that states its disclaimer twice", () => {
		const page = heroHome("en")
		const content = page.content.replace(
			"</main>",
			`<p>${dictionaryFor("en").disclaimer}</p></main>`,
		)
		expect(heroCodes(checkPageText, { path: page.path, content })).toEqual(["DISCLAIMER_REPEATED"])
	})

	it("fails the organisation home that states the OpenRetire disclaimer", () => {
		const disclaimer = dictionaryFor("en").disclaimer
		const failures = checkPageText([home("en", `${orgBody()}<p>${disclaimer}</p>`)])
		expect(failures.map((failure) => failure.code)).toEqual(["DISCLAIMER_ON_OTHER_PAGE"])
	})

	it("fails the Not-found page that states the OpenRetire disclaimer", () => {
		const disclaimer = dictionaryFor("en").disclaimer
		const failures = checkPageText([
			{ path: "404.html", content: `<main><p>${disclaimer}</p></main>` },
		])
		expect(failures.map((failure) => failure.code)).toEqual(["DISCLAIMER_ON_OTHER_PAGE"])
	})

	it("leaves the Not-found page alone when it states no disclaimer", () => {
		expect(
			checkPageText([{ path: "404.html", content: "<main><h1>Not found</h1></main>" }]),
		).toEqual([])
	})

	it("leaves the organisation home alone, which states no disclaimer", () => {
		expect(checkPageText([home("en", orgBody())])).toEqual([])
	})
})
