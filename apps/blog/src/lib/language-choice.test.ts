import { describe, expect, test } from "bun:test"
import {
	LANGUAGE_CHOICE_COOKIE,
	LANGUAGE_CHOICE_MAX_AGE_SECONDS,
	languageChoiceLink,
	languageChoiceResponse,
} from "./language-choice"

/** The page every test asks about, on the Site's one host. */
const ORIGIN = "https://trajectonomics.com"

/** A GET to a page under the blog's base, with the visitor's cookies when the test has any. */
function request(path: string, cookie?: string): Request {
	const url = `${ORIGIN}${path}`
	return cookie === undefined ? new Request(url) : new Request(url, { headers: { cookie } })
}

/** The one `Set-Cookie` value a response names, or `undefined` when it stores nothing. */
function setCookieOf(response: Response | undefined): string | null | undefined {
	return response?.headers.get("set-cookie")
}

/** The address a redirect sends the visitor to, or `undefined` when the request serves as before. */
function locationOf(response: Response | undefined): string | undefined {
	return response?.headers.get("location") ?? undefined
}

describe("the Language menu stores the shared choice", () => {
	test("stores Thai and returns to the same page without the parameter", () => {
		const response = languageChoiceResponse(request("/blog/th/guides/a/?lang=th"))
		expect(response?.status).toBe(302)
		expect(locationOf(response)).toBe("/blog/th/guides/a/")
		expect(setCookieOf(response)).toBe(
			`${LANGUAGE_CHOICE_COOKIE}=th; Path=/; Secure; SameSite=Lax; Max-Age=${LANGUAGE_CHOICE_MAX_AGE_SECONDS}`,
		)
		expect(response?.headers.get("cache-control")).toBe("no-store")
	})

	test("stores English, so a reader can return to the English tree", () => {
		const response = languageChoiceResponse(request("/blog/th/guides/a/?lang=en"))
		expect(locationOf(response)).toBe("/blog/th/guides/a/")
		expect(setCookieOf(response)).toBe(
			`${LANGUAGE_CHOICE_COOKIE}=en; Path=/; Secure; SameSite=Lax; Max-Age=${LANGUAGE_CHOICE_MAX_AGE_SECONDS}`,
		)
	})

	test("an unknown code stores nothing and still returns to the clean page", () => {
		const response = languageChoiceResponse(request("/blog/guides/a/?lang=de"))
		expect(response?.status).toBe(302)
		expect(locationOf(response)).toBe("/blog/guides/a/")
		expect(setCookieOf(response)).toBeNull()
		expect(response?.headers.get("cache-control")).toBe("no-store")
	})

	test("keeps every other query parameter", () => {
		const response = languageChoiceResponse(request("/blog/th/?lang=th&type=compare&page=2"))
		expect(locationOf(response)).toBe("/blog/th/?type=compare&page=2")
		expect(setCookieOf(response)).toBe(
			`${LANGUAGE_CHOICE_COOKIE}=th; Path=/; Secure; SameSite=Lax; Max-Age=${LANGUAGE_CHOICE_MAX_AGE_SECONDS}`,
		)
	})

	test("answers HEAD as it answers GET", () => {
		const response = languageChoiceResponse(
			new Request(`${ORIGIN}/blog/th/?lang=th`, { method: "HEAD" }),
		)
		expect(response?.status).toBe(302)
		expect(setCookieOf(response)).toContain(`${LANGUAGE_CHOICE_COOKIE}=th`)
	})

	test("leaves a method other than GET or HEAD to the assets", () => {
		expect(
			languageChoiceResponse(new Request(`${ORIGIN}/blog/th/?lang=th`, { method: "POST" })),
		).toBeUndefined()
	})

	test("does nothing outside the blog's base", () => {
		expect(languageChoiceResponse(request("/docs/?lang=th"))).toBeUndefined()
		expect(languageChoiceResponse(request("/?lang=th"))).toBeUndefined()
	})
})

describe("the English front page follows a stored Language", () => {
	test("a Thai reader's /blog/ goes to the Thai tree and is never cached", () => {
		const response = languageChoiceResponse(request("/blog/", `${LANGUAGE_CHOICE_COOKIE}=th`))
		expect(response?.status).toBe(302)
		expect(locationOf(response)).toBe("/blog/th/")
		expect(response?.headers.get("cache-control")).toBe("no-store")
		expect(response?.headers.get("vary")).toBe("Cookie")
		expect(setCookieOf(response)).toBeNull()
	})

	test("/blog without its slash follows the same rule", () => {
		const response = languageChoiceResponse(request("/blog", `${LANGUAGE_CHOICE_COOKIE}=th`))
		expect(locationOf(response)).toBe("/blog/th/")
	})

	test("the front page's redirect keeps the query string", () => {
		const response = languageChoiceResponse(
			request("/blog/?utm_source=x", `${LANGUAGE_CHOICE_COOKIE}=th`),
		)
		expect(locationOf(response)).toBe("/blog/th/?utm_source=x")
	})

	test("an English reader stays on the English front page", () => {
		expect(
			languageChoiceResponse(request("/blog/", `${LANGUAGE_CHOICE_COOKIE}=en`)),
		).toBeUndefined()
	})

	test("a reader with no cookie stays on the English front page", () => {
		expect(languageChoiceResponse(request("/blog/"))).toBeUndefined()
	})

	test("a deep English page is a shared link and never redirects", () => {
		expect(
			languageChoiceResponse(
				request("/blog/guides/one-answer-every-time/", `${LANGUAGE_CHOICE_COOKIE}=th`),
			),
		).toBeUndefined()
	})

	test("a page already in another tree serves as it is", () => {
		expect(
			languageChoiceResponse(request("/blog/th/", `${LANGUAGE_CHOICE_COOKIE}=th`)),
		).toBeUndefined()
	})

	test("a malformed cookie names no Language the blog speaks", () => {
		expect(
			languageChoiceResponse(request("/blog/", `${LANGUAGE_CHOICE_COOKIE}=fr`)),
		).toBeUndefined()
	})
})

describe("the Language menu's links", () => {
	test("point at the same page in each tree and carry the choice", () => {
		expect(languageChoiceLink("/blog/th/guides/a/", "th")).toBe("/blog/th/guides/a/?lang=th")
		expect(languageChoiceLink("/blog/", "en")).toBe("/blog/?lang=en")
	})
})
