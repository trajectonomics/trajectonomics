import { describe, expect, test } from "bun:test"
import {
	LANGUAGE_CHOICE_COOKIE,
	LANGUAGE_CHOICE_MAX_AGE_SECONDS,
	languageChoiceLink,
} from "@trajectonomics/language"
import {
	FRONT_PAGE_VARY,
	isBlogFrontPage,
	languageChoiceResponse,
	treeFrontSlashResponse,
} from "./language-choice"

/** The page every test asks about, on the Site's one host. */
const ORIGIN = "https://trajectonomics.com"

/** The shared cookie the writer puts on the registrable domain. */
const SHARED = `${LANGUAGE_CHOICE_COOKIE}=th; Domain=trajectonomics.com; Path=/; Secure; SameSite=Lax; Max-Age=${LANGUAGE_CHOICE_MAX_AGE_SECONDS}`

/** The expiry the writer sends first, so the old host-only cookie is gone. */
const EXPIRY = `${LANGUAGE_CHOICE_COOKIE}=; Path=/; Secure; SameSite=Lax; Max-Age=0`

/** A GET to a page under the blog's base, with the headers the test names. */
function request(path: string, headers: Record<string, string> = {}): Request {
	return new Request(`${ORIGIN}${path}`, { headers })
}

/** Every `Set-Cookie` value a response names, in the order it sent them. */
function setCookiesOf(response: Response | undefined): readonly string[] {
	return response?.headers.getSetCookie() ?? []
}

/** The address a redirect sends the visitor to, or `undefined` when the request serves as before. */
function locationOf(response: Response | undefined): string | undefined {
	return response?.headers.get("location") ?? undefined
}

describe("the Language menu stores the shared choice", () => {
	test("stores Thai and returns to the same page without the parameter", () => {
		const response = languageChoiceResponse(request("/th/blog/guides/a/?lang=th"))
		expect(response?.status).toBe(302)
		expect(locationOf(response)).toBe("/th/blog/guides/a/")
		expect(setCookiesOf(response)).toEqual([EXPIRY, SHARED])
		expect(response?.headers.get("cache-control")).toBe("no-store")
	})

	test("stores English, so a reader can return to the English tree", () => {
		const response = languageChoiceResponse(request("/th/blog/guides/a/?lang=en"))
		expect(locationOf(response)).toBe("/th/blog/guides/a/")
		expect(setCookiesOf(response)[1]).toBe(
			`${LANGUAGE_CHOICE_COOKIE}=en; Domain=trajectonomics.com; Path=/; Secure; SameSite=Lax; Max-Age=${LANGUAGE_CHOICE_MAX_AGE_SECONDS}`,
		)
	})

	test("writes one host-only cookie on a host that cannot carry the domain", () => {
		const response = languageChoiceResponse(new Request("http://localhost:8787/blog/?lang=th"))
		expect(setCookiesOf(response)).toEqual([
			`${LANGUAGE_CHOICE_COOKIE}=th; Path=/; Secure; SameSite=Lax; Max-Age=${LANGUAGE_CHOICE_MAX_AGE_SECONDS}`,
		])
	})

	test("an unknown code stores nothing and still returns to the clean page", () => {
		const response = languageChoiceResponse(request("/blog/guides/a/?lang=de"))
		expect(response?.status).toBe(302)
		expect(locationOf(response)).toBe("/blog/guides/a/")
		expect(setCookiesOf(response)).toEqual([])
		expect(response?.headers.get("cache-control")).toBe("no-store")
	})

	test("an empty choice stores nothing", () => {
		const response = languageChoiceResponse(request("/blog/guides/a/?lang="))
		expect(locationOf(response)).toBe("/blog/guides/a/")
		expect(setCookiesOf(response)).toEqual([])
	})

	test("keeps every other query parameter byte for byte", () => {
		const response = languageChoiceResponse(
			request("/th/blog/?lang=th&type=compare&page=2&q=a%20b&x=1+2"),
		)
		expect(locationOf(response)).toBe("/th/blog/?type=compare&page=2&q=a%20b&x=1+2")
		expect(setCookiesOf(response)).toEqual([EXPIRY, SHARED])
	})

	test("answers HEAD as it answers GET", () => {
		const response = languageChoiceResponse(
			new Request(`${ORIGIN}/th/blog/?lang=th`, { method: "HEAD" }),
		)
		expect(response?.status).toBe(302)
		expect(setCookiesOf(response)).toEqual([EXPIRY, SHARED])
	})

	test("leaves a method other than GET or HEAD to the assets", () => {
		expect(
			languageChoiceResponse(new Request(`${ORIGIN}/th/blog/?lang=th`, { method: "POST" })),
		).toBeUndefined()
	})

	test("does nothing outside the blog's base", () => {
		expect(languageChoiceResponse(request("/docs/?lang=th"))).toBeUndefined()
		expect(languageChoiceResponse(request("/?lang=th"))).toBeUndefined()
	})

	test("stores a choice made on the Thai tree's own address too", () => {
		const response = languageChoiceResponse(request("/th/blog/guides/a/?lang=en"))
		expect(locationOf(response)).toBe("/th/blog/guides/a/")
		expect(setCookiesOf(response)).toContain(EXPIRY)
	})
})

describe("the Thai front page without its trailing slash", () => {
	test("moves /th/blog to /th/blog/ with a 301, keeping the query string", () => {
		const response = treeFrontSlashResponse(request("/th/blog?utm_source=x&q=a%20b"))
		expect(response?.status).toBe(301)
		expect(locationOf(response)).toBe("/th/blog/?utm_source=x&q=a%20b")
	})

	test("leaves the slashed address and every other path alone", () => {
		expect(treeFrontSlashResponse(request("/th/blog/"))).toBeUndefined()
		expect(treeFrontSlashResponse(request("/blog"))).toBeUndefined()
		expect(treeFrontSlashResponse(request("/th/blog/guides/a"))).toBeUndefined()
	})
})

describe("the front page follows the shared Language rule", () => {
	test("no signal at all answers Thai and is never cached", () => {
		const response = languageChoiceResponse(request("/blog/"))
		expect(response?.status).toBe(302)
		expect(locationOf(response)).toBe("/th/blog/")
		expect(response?.headers.get("cache-control")).toBe("no-store")
		expect(response?.headers.get("vary")).toBe(FRONT_PAGE_VARY)
		expect(setCookiesOf(response)).toEqual([])
	})

	test("a Thai browser goes to the Thai tree", () => {
		const response = languageChoiceResponse(request("/blog/", { "accept-language": "th-TH" }))
		expect(locationOf(response)).toBe("/th/blog/")
	})

	test("a Thai country with no browser Language goes to the Thai tree", () => {
		const response = languageChoiceResponse(request("/blog/", { "cf-ipcountry": "TH" }))
		expect(locationOf(response)).toBe("/th/blog/")
	})

	test("an English browser stays on the English front page", () => {
		expect(
			languageChoiceResponse(request("/blog/", { "accept-language": "en-US" })),
		).toBeUndefined()
	})

	test("a crawler abroad with no browser Language stays on the English front page", () => {
		expect(languageChoiceResponse(request("/blog/", { "cf-ipcountry": "US" }))).toBeUndefined()
	})

	test("the stored English choice beats a Thai browser", () => {
		expect(
			languageChoiceResponse(
				request("/blog/", {
					cookie: `${LANGUAGE_CHOICE_COOKIE}=en`,
					"accept-language": "th",
				}),
			),
		).toBeUndefined()
	})

	test("the stored Thai choice moves even an English browser", () => {
		const response = languageChoiceResponse(
			request("/blog/", {
				cookie: `${LANGUAGE_CHOICE_COOKIE}=th`,
				"accept-language": "en",
			}),
		)
		expect(locationOf(response)).toBe("/th/blog/")
	})

	test("/blog without its slash follows the same rule", () => {
		const response = languageChoiceResponse(request("/blog"))
		expect(locationOf(response)).toBe("/th/blog/")
	})

	test("the front page's redirect keeps the query string", () => {
		const response = languageChoiceResponse(request("/blog/?utm_source=x&q=a%20b"))
		expect(locationOf(response)).toBe("/th/blog/?utm_source=x&q=a%20b")
	})

	test("a deep English page is a shared link and never redirects", () => {
		expect(
			languageChoiceResponse(
				request("/blog/guides/one-answer-every-time/", {
					cookie: `${LANGUAGE_CHOICE_COOKIE}=th`,
				}),
			),
		).toBeUndefined()
	})

	test("a page already in the Thai tree serves as it is", () => {
		expect(
			languageChoiceResponse(request("/th/blog/", { cookie: `${LANGUAGE_CHOICE_COOKIE}=th` })),
		).toBeUndefined()
	})

	test("a malformed cookie is no signal, so the default Language answers", () => {
		const response = languageChoiceResponse(
			request("/blog/", { cookie: `${LANGUAGE_CHOICE_COOKIE}=fr` }),
		)
		expect(locationOf(response)).toBe("/th/blog/")
	})

	test("knows only the two front-page spellings", () => {
		expect(isBlogFrontPage("/blog")).toBe(true)
		expect(isBlogFrontPage("/blog/")).toBe(true)
		expect(isBlogFrontPage("/th/blog/")).toBe(false)
		expect(isBlogFrontPage("/blog/guides/a/")).toBe(false)
		expect(isBlogFrontPage("/blogger/")).toBe(false)
	})
})

describe("the Language menu's links", () => {
	test("point at the same page in each tree and carry the choice", () => {
		expect(languageChoiceLink("/th/blog/guides/a/", "th")).toBe("/th/blog/guides/a/?lang=th")
		expect(languageChoiceLink("/blog/", "en")).toBe("/blog/?lang=en")
	})
})
