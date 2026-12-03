import { describe, expect, it } from "bun:test"
import {
	ENGLISH_PAGE_PATHS,
	isKnownPagePath,
	LANGUAGE_PAGE_VARY,
	languageMenuHref,
	languagePageRedirect,
	PAGE_PATHS,
	type PageLanguageRequest,
	thaiPathOf,
} from "./language-page"

/** The host the pages are served on in production. */
const HOST = "platform.trajectonomics.com"

/** A GET on one page with the signals the test names. */
function request(
	pathname: string,
	options: Partial<Omit<PageLanguageRequest, "pathname">> = {},
): PageLanguageRequest {
	return {
		method: "GET",
		pathname,
		search: "",
		hostname: HOST,
		cookie: null,
		acceptLanguage: null,
		country: null,
		...options,
	}
}

describe("the page paths the Worker answers", () => {
	it("knows every page in both trees", () => {
		for (const path of ENGLISH_PAGE_PATHS) {
			expect(isKnownPagePath(path)).toBe(true)
			expect(isKnownPagePath(thaiPathOf(path))).toBe(true)
		}
		expect(PAGE_PATHS).toContain("/th/")
		expect(PAGE_PATHS).toContain("/th/account/")
	})

	it("knows no other path, so no other path is ever redirected", () => {
		for (const pathname of [
			"/sign-in",
			"/sign-in/extra/",
			"/th",
			"/th/account/extra/",
			"/english/sign-in/",
			"/account/../admin/",
			"//evil.test/sign-in/",
		]) {
			expect(isKnownPagePath(pathname)).toBe(false)
			expect(languagePageRedirect(request(pathname))).toBeUndefined()
		}
	})
})

describe("the ?lang= choice on a page", () => {
	it("stores Thai and returns to the same page without the parameter", () => {
		const redirect = languagePageRedirect(request("/th/device/", { search: "?lang=th" }))
		expect(redirect?.location).toBe("/th/device/")
		expect(redirect?.setCookies).toEqual([
			"traj_lang=; Path=/; Secure; SameSite=Lax; Max-Age=0",
			"traj_lang=th; Domain=trajectonomics.com; Path=/; Secure; SameSite=Lax; Max-Age=31536000",
		])
		expect(redirect?.vary).toBeUndefined()
	})

	it("keeps a signed OAuth query byte for byte", () => {
		const search = "?client_id=a&sig=x%3D&scope=openid%20email&state=s%2Bt"
		const redirect = languagePageRedirect(
			request("/sign-in/", { search: `?lang=th&${search.slice(1)}` }),
		)
		expect(redirect?.location).toBe(`/sign-in/${search}`)
		expect(redirect?.setCookies[1]).toContain("traj_lang=th; Domain=")
	})

	it("keeps a device user_code byte for byte, on a page already in the Thai tree", () => {
		const redirect = languagePageRedirect(
			request("/th/device/", { search: "?lang=en&user_code=ABCD-EFGH" }),
		)
		expect(redirect?.location).toBe("/th/device/?user_code=ABCD-EFGH")
		expect(redirect?.setCookies[1]).toContain("traj_lang=en; Domain=")
	})

	it("stores nothing for a code it does not speak, and still removes it", () => {
		const redirect = languagePageRedirect(request("/privacy/", { search: "?lang=zz&x=1" }))
		expect(redirect?.location).toBe("/privacy/?x=1")
		expect(redirect?.setCookies).toEqual([])
	})

	it("answers a choice on the legal pages too, which never follow the rule", () => {
		expect(languagePageRedirect(request("/privacy/", { search: "?lang=th" }))?.location).toBe(
			"/privacy/",
		)
		expect(languagePageRedirect(request("/th/terms/", { search: "?lang=en" }))?.location).toBe(
			"/th/terms/",
		)
	})

	it("answers HEAD as it answers GET, and leaves another method to the assets", () => {
		expect(
			languagePageRedirect(request("/sign-in/", { method: "HEAD", search: "?lang=th" }))?.location,
		).toBe("/sign-in/")
		expect(
			languagePageRedirect(request("/sign-in/", { method: "POST", search: "?lang=th" })),
		).toBeUndefined()
	})
})

describe("the chosen Language at an English page", () => {
	it("sends a Thai browser to the Thai tree, keeping the signed query", () => {
		const search = "?client_id=a&sig=x%3D&scope=openid%20email"
		const redirect = languagePageRedirect(request("/sign-in/", { search, acceptLanguage: "th-TH" }))
		expect(redirect?.location).toBe(`/th/sign-in/${search}`)
		expect(redirect?.vary).toBe(LANGUAGE_PAGE_VARY)
		expect(redirect?.setCookies).toEqual([])
	})

	it("sends a stored Thai choice to the Thai tree, whatever the browser says", () => {
		const redirect = languagePageRedirect(
			request("/account/", { cookie: "traj_lang=th", acceptLanguage: "en" }),
		)
		expect(redirect?.location).toBe("/th/account/")
	})

	it("sends a Thai country with no browser Language to the Thai tree", () => {
		expect(languagePageRedirect(request("/device/", { country: "TH" }))?.location).toBe(
			"/th/device/",
		)
	})

	it("sends the home to /th/", () => {
		expect(languagePageRedirect(request("/", { acceptLanguage: "th" }))?.location).toBe("/th/")
	})

	it("keeps a device user_code on the rule's redirect", () => {
		const redirect = languagePageRedirect(
			request("/device/", { search: "?user_code=ABCD-EFGH", acceptLanguage: "th" }),
		)
		expect(redirect?.location).toBe("/th/device/?user_code=ABCD-EFGH")
	})

	it("serves English for an English browser or a stored English choice", () => {
		expect(languagePageRedirect(request("/sign-in/", { acceptLanguage: "en-US" }))).toBeUndefined()
		expect(
			languagePageRedirect(request("/sign-in/", { cookie: "traj_lang=en", acceptLanguage: "th" })),
		).toBeUndefined()
	})

	it("never moves the legal pages, even for a Thai reader", () => {
		expect(languagePageRedirect(request("/privacy/", { cookie: "traj_lang=th" }))).toBeUndefined()
		expect(languagePageRedirect(request("/terms/", { acceptLanguage: "th" }))).toBeUndefined()
	})

	it("never moves a page already in the Thai tree", () => {
		expect(
			languagePageRedirect(request("/th/sign-in/", { cookie: "traj_lang=th" })),
		).toBeUndefined()
		expect(languagePageRedirect(request("/th/privacy/", { acceptLanguage: "th" }))).toBeUndefined()
	})
})

describe("the Language menu's links", () => {
	it("keeps the current query and appends lang with &, never a second ?", () => {
		expect(languageMenuHref("/th/device/", "th", "?user_code=ABCD-EFGH", "")).toBe(
			"/th/device/?user_code=ABCD-EFGH&lang=th",
		)
	})

	it("keeps a signed OAuth query exactly as the browser sent it", () => {
		const search = "?client_id=a&sig=x%3D&scope=openid%20email"
		expect(languageMenuHref("/th/sign-in/", "th", search, "")).toBe(`/th/sign-in/${search}&lang=th`)
	})

	it("carries the hash, and uses ? when there is no query", () => {
		expect(languageMenuHref("/th/account/", "th", "", "#devices")).toBe(
			"/th/account/?lang=th#devices",
		)
		expect(languageMenuHref("/account/", "en", "", "")).toBe("/account/?lang=en")
	})

	it("survives the rule on the way back: a menu switch stores the choice and keeps the code", () => {
		const switched = languageMenuHref("/th/device/", "th", "?user_code=ABCD-EFGH", "")
		const url = new URL(switched, "https://platform.trajectonomics.com")
		const redirect = languagePageRedirect(
			request(url.pathname, { search: url.search, cookie: "traj_lang=en" }),
		)
		expect(redirect?.location).toBe("/th/device/?user_code=ABCD-EFGH")
		expect(redirect?.setCookies[1]).toContain("traj_lang=th; Domain=")
	})
})
