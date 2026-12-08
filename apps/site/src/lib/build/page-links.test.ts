import { describe, expect, it } from "bun:test"
import { dictionaryFor } from "../language/languages"
import { DEMO_PATH, DOCS_PATH } from "../site"
import { checkPageLinks } from "./page-links"
import { heroCodes, heroHome, heroHomes } from "./testing/hero"
import { home } from "./testing/homes"

describe("the links every Language document must have", () => {
	it("passes every home that links the Docs Portal and the hosted Demo", () => {
		expect(heroCodes(checkPageLinks)).toEqual([])
	})

	it("fails a home with no link to the hosted Demo", () => {
		const page = heroHome("en")
		// The footer repeats the Demo and the Docs links, so every one of them goes, not only the header's.
		const content = page.content.replaceAll(`href="${DEMO_PATH}"`, 'href="/live/"')
		expect(heroCodes(checkPageLinks, { path: page.path, content })).toEqual([
			"PAGE_DEMO_LINK_MISSING",
		])
	})

	it("fails a home with no link to /docs/", () => {
		const page = heroHome("en")
		const content = page.content.replaceAll(`href="${DOCS_PATH}"`, 'href="/documentation/"')
		expect(heroCodes(checkPageLinks, { path: page.path, content })).toEqual([
			"PAGE_DOCS_LINK_MISSING",
		])
	})

	it("counts the href, not the visible text, because the Dictionary supplies the text", () => {
		const page = heroHome("en")
		const content = page.content.replace(`>${dictionaryFor("en").docsLink}<`, ">Handbook<")
		expect(heroCodes(checkPageLinks, { path: page.path, content })).toEqual([])
	})

	it("ignores a link a script only names", () => {
		const page = heroHome("en")
		const withoutDocs = page.content.replaceAll(`href="${DOCS_PATH}"`, 'href="/documentation/"')
		const content = withoutDocs.replace(
			"</head>",
			`<script>const tpl = '<a href="${DOCS_PATH}">Docs</a>'</script></head>`,
		)
		expect(heroCodes(checkPageLinks, { path: page.path, content })).toEqual([
			"PAGE_DOCS_LINK_MISSING",
		])
	})

	it("asks only the Language documents, because a Not-found page is not a Language home", () => {
		const files = [{ path: "404.html", content: "<html><body><main></main></body></html>" }]
		expect(checkPageLinks(files).map((failure) => failure.code)).toEqual([])
	})

	it("leaves the organisation home alone, which carries no product way on", () => {
		expect(checkPageLinks([home("en")])).toEqual([])
	})

	it("names each page that misses the Demo once", () => {
		const pages = heroHomes().map((page) => ({
			path: page.path,
			content: page.content.replaceAll(`href="${DEMO_PATH}"`, 'href="/live/"'),
		}))
		expect(checkPageLinks(pages).map((failure) => failure.path)).toEqual([
			"/th/openretire/",
			"/openretire/",
		])
	})
})
