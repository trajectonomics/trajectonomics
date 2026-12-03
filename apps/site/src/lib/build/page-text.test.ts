import { describe, expect, it } from "bun:test"
import { dictionaryFor } from "../language/languages"
import { orgDictionaryFor } from "../language/org-dictionary"
import { checkPageText } from "./page-text"
import { heroCodes, heroHome } from "./testing/hero"
import { home } from "./testing/homes"

describe("the text a Language home renders", () => {
	it("passes every home, whose headline, sub-line and disclaimer are its Dictionary's", () => {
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

	it("fails a home whose footer lost its disclaimer", () => {
		expect(heroCodes(checkPageText, heroHome("en", { disclaimer: "" }))).toEqual([
			"DISCLAIMER_NOT_RENDERED",
		])
	})

	it("leaves the organisation home alone, whose footer carries no disclaimer", () => {
		const dictionary = orgDictionaryFor("en")
		const body = `<h1><span>${dictionary.heroHeadingPrefix}</span> <span>${dictionary.heroHeadingAccent}</span></h1><p>${dictionary.heroSubline}</p>`
		expect(checkPageText([home("en", body)])).toEqual([])
	})
})
