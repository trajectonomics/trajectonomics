import { describe, expect, test } from "bun:test"
import { movedPostRedirect, oldHostRedirect, oldLanguageTreeRedirect } from "./redirect"

/** A request to the blog's old host, the address every old link uses. */
function oldHost(path: string, method = "GET"): Request {
	return new Request(`https://blog.trajectonomics.com${path}`, { method })
}

/** A request on the Site's one host. */
function site(path: string, method = "GET"): Request {
	return new Request(`https://trajectonomics.com${path}`, { method })
}

/** The Location of the redirect a request answers with, or `undefined` when it does not redirect. */
function locationOf(request: Request): string | undefined {
	return oldHostRedirect(request)?.headers.get("location") ?? undefined
}

describe("the old blog host", () => {
	test("sends its root to the blog's front page under the Site", () => {
		expect(locationOf(oldHost("/"))).toBe("https://trajectonomics.com/blog/")
	})

	test("keeps a deep path, with its trailing slash", () => {
		expect(locationOf(oldHost("/compare/deep-path/"))).toBe(
			"https://trajectonomics.com/blog/compare/deep-path/",
		)
	})

	test("keeps a query string", () => {
		expect(locationOf(oldHost("/compare/a/?utm_source=old&page=2"))).toBe(
			"https://trajectonomics.com/blog/compare/a/?utm_source=old&page=2",
		)
	})

	test("does not put the base on a path that already has it", () => {
		expect(locationOf(oldHost("/blog/compare/a/"))).toBe(
			"https://trajectonomics.com/blog/compare/a/",
		)
		expect(locationOf(oldHost("/blog"))).toBe("https://trajectonomics.com/blog/")
	})

	test("sends a Thai address, on either old form, straight to its /th/blog/ address", () => {
		expect(locationOf(oldHost("/th/"))).toBe("https://trajectonomics.com/th/blog/")
		expect(locationOf(oldHost("/th"))).toBe("https://trajectonomics.com/th/blog/")
		expect(locationOf(oldHost("/th/compare/a/?x=1"))).toBe(
			"https://trajectonomics.com/th/blog/compare/a/?x=1",
		)
		expect(locationOf(oldHost("/blog/th/"))).toBe("https://trajectonomics.com/th/blog/")
		expect(locationOf(oldHost("/blog/th/compare/a/"))).toBe(
			"https://trajectonomics.com/th/blog/compare/a/",
		)
	})

	test("does not read a path that only starts with th as the Thai tree", () => {
		expect(locationOf(oldHost("/thai-tax/"))).toBe("https://trajectonomics.com/blog/thai-tax/")
	})

	test("jumps a moved Post's old address to its current one in a single redirect", () => {
		expect(locationOf(oldHost("/guides/ai-subscription-by-budget/"))).toBe(
			"https://trajectonomics.com/blog/compare/ai-subscription-by-budget/",
		)
		expect(locationOf(oldHost("/th/guides/ai-subscription-by-budget/"))).toBe(
			"https://trajectonomics.com/th/blog/compare/ai-subscription-by-budget/",
		)
		expect(locationOf(oldHost("/blog/th/guides/ai-subscription-by-budget/"))).toBe(
			"https://trajectonomics.com/th/blog/compare/ai-subscription-by-budget/",
		)
	})

	test("answers HEAD as well as GET", () => {
		expect(locationOf(oldHost("/", "HEAD"))).toBe("https://trajectonomics.com/blog/")
	})

	test("is a 301, the permanent redirect", () => {
		expect(oldHostRedirect(oldHost("/"))?.status).toBe(301)
	})

	test("does not redirect another host, so the Site, previews and localhost serve normally", () => {
		for (const host of [
			"https://trajectonomics.com/blog/",
			"https://example.com/",
			"http://localhost:4321/blog/",
			"https://www.blog.trajectonomics.com/",
		]) {
			expect(locationOf(new Request(host))).toBeUndefined()
		}
	})

	test("leaves a method other than GET or HEAD to the assets", () => {
		expect(oldHostRedirect(oldHost("/", "POST"))).toBeUndefined()
	})
})

describe("the retired /blog/th/ address", () => {
	function locationOfTree(request: Request): string | undefined {
		return oldLanguageTreeRedirect(request)?.headers.get("location") ?? undefined
	}

	test("moves to /th/blog/ with a 301, keeping the query string", () => {
		const response = oldLanguageTreeRedirect(site("/blog/th/?lang=en&q=a%20b"))
		expect(response?.status).toBe(301)
		expect(response?.headers.get("location")).toBe("/th/blog/?lang=en&q=a%20b")
	})

	test("moves a Thai page, its bare front page, and a slashless page in one hop", () => {
		expect(locationOfTree(site("/blog/th"))).toBe("/th/blog/")
		expect(locationOfTree(site("/blog/th/compare/a/"))).toBe("/th/blog/compare/a/")
		expect(locationOfTree(site("/blog/th/compare/a"))).toBe("/th/blog/compare/a/")
	})

	test("jumps a moved Post's retired Thai address to its current one in one redirect", () => {
		expect(locationOfTree(site("/blog/th/guides/ai-subscription-by-budget/"))).toBe(
			"/th/blog/compare/ai-subscription-by-budget/",
		)
	})

	test("answers HEAD and refuses other methods and paths", () => {
		expect(locationOfTree(site("/blog/th/", "HEAD"))).toBe("/th/blog/")
		expect(oldLanguageTreeRedirect(site("/blog/th/", "POST"))).toBeUndefined()
		expect(oldLanguageTreeRedirect(site("/th/blog/"))).toBeUndefined()
		expect(oldLanguageTreeRedirect(site("/blog/guides/a/"))).toBeUndefined()
	})
})

describe("moved Posts on either tree", () => {
	function locationOfMoved(request: Request): string | undefined {
		return movedPostRedirect(request)?.headers.get("location") ?? undefined
	}

	test("sends a former English address to its current one, keeping the query string", () => {
		const response = movedPostRedirect(site("/blog/guides/ai-subscription-by-budget/?page=2"))
		expect(response?.status).toBe(301)
		expect(response?.headers.get("location")).toBe(
			"/blog/compare/ai-subscription-by-budget/?page=2",
		)
	})

	test("sends a former Thai address, with or without its slash, to its current one", () => {
		expect(locationOfMoved(site("/th/blog/guides/ai-subscription-by-budget"))).toBe(
			"/th/blog/compare/ai-subscription-by-budget/",
		)
		expect(locationOfMoved(site("/th/blog/guides/ai-subscription-by-budget/"))).toBe(
			"/th/blog/compare/ai-subscription-by-budget/",
		)
	})

	test("leaves the current address and an unmoved Post alone", () => {
		expect(movedPostRedirect(site("/blog/compare/ai-subscription-by-budget/"))).toBeUndefined()
		expect(movedPostRedirect(site("/th/blog/guides/a/"))).toBeUndefined()
		expect(
			movedPostRedirect(site("/blog/guides/ai-subscription-by-budget/", "POST")),
		).toBeUndefined()
	})
})
