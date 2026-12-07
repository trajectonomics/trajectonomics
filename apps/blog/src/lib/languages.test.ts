import { describe, expect, test } from "bun:test"
import {
	buildPathOf,
	chooseTranslation,
	inBlogOrder,
	isLanguage,
	PREFIXED_LANGUAGES,
	perLanguage,
	ROOT_LANGUAGE,
	siteHomeOf,
	treeOf,
	treePath,
} from "./languages"

describe("the Language Trees", () => {
	test("English is the root tree, and every other Language has a prefix", () => {
		expect(ROOT_LANGUAGE).toBe("en")
		expect(PREFIXED_LANGUAGES).toEqual(["th"])
	})

	test("a page's address in a tree", () => {
		expect(treePath("en", "/guides/a/")).toBe("/blog/guides/a/")
		expect(treePath("th", "/guides/a/")).toBe("/th/blog/guides/a/")
		expect(treePath("th", "/")).toBe("/th/blog/")
	})

	test("refuses a relative path", () => {
		expect(() => treePath("th", "guides/a/")).toThrow()
	})

	test("maps a public path under the blog to its build path, for both trees", () => {
		expect(buildPathOf("/blog/")).toBe("")
		expect(buildPathOf("/blog/guides/a/")).toBe("guides/a/")
		expect(buildPathOf("/blog/_astro/app.css")).toBe("_astro/app.css")
		expect(buildPathOf("/th/blog/")).toBe("th/")
		expect(buildPathOf("/th/blog/guides/a/")).toBe("th/guides/a/")
		expect(buildPathOf("/th/blog")).toBe("th/")
	})

	test("maps nothing outside the blog, and the retired /blog/th/ address to its build path", () => {
		expect(buildPathOf("/docs/")).toBeUndefined()
		expect(buildPathOf("/thai-tax/")).toBeUndefined()
		expect(buildPathOf("/blog/th/guides/a/")).toBe("th/guides/a/")
	})

	test("links each tree's pages to its own Site Home", () => {
		expect(siteHomeOf("en")).toBe("/")
		expect(siteHomeOf("th")).toBe("/th/")
	})

	test("reads a built file's or a path's tree from its first segment", () => {
		expect(treeOf("index.html")).toBe("en")
		expect(treeOf("guides/a/index.html")).toBe("en")
		expect(treeOf("th/index.html")).toBe("th")
		expect(treeOf("/th/guides/a/")).toBe("th")
		expect(treeOf("/thai-tax/")).toBe("en")
	})

	test("knows only its own Languages", () => {
		expect(isLanguage("th")).toBe(true)
		expect(isLanguage("fr")).toBe(false)
	})

	test("gives one value per Language", () => {
		expect(perLanguage((language) => treePath(language, "/"))).toEqual({
			en: "/blog/",
			th: "/th/blog/",
		})
	})

	test("orders Languages the blog's way, each once", () => {
		expect(inBlogOrder(["th", "en", "th"])).toEqual(["en", "th"])
	})
})

describe("the Translation a page shows", () => {
	test("is the Interface Language when the Post is written in it", () => {
		expect(chooseTranslation(["en", "th"], "th")).toBe("th")
		expect(chooseTranslation(["en", "th"], "en")).toBe("en")
	})

	test("falls back to English when the Post is not in the Interface Language", () => {
		expect(chooseTranslation(["en"], "th")).toBe("en")
	})

	test("falls back to the Post's own Language when it has no English", () => {
		expect(chooseTranslation(["th"], "en")).toBe("th")
	})

	test("refuses a Post with no Translation", () => {
		expect(() => chooseTranslation([], "en")).toThrow()
	})
})
