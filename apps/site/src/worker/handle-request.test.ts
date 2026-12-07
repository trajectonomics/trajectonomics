import { describe, expect, it } from "bun:test"
import { handleRequest } from "./handle-request"
import { type Asked, contentOf, fakeAssets, get } from "./testing/fake-assets"

const VARY = "Cookie, Accept-Language, CF-IPCountry, Sec-GPC, DNT"

describe("the Worker's answer at the English root, which follows the visitor", () => {
	it("sends a visitor with no signal to the Thai copy, the Default Language", async () => {
		const response = await handleRequest(get("/"), fakeAssets())
		expect(response.status).toBe(302)
		expect(response.headers.get("location")).toBe("/th/")
		expect(response.headers.get("cache-control")).toBe("no-store")
		expect(response.headers.get("vary")).toBe("Cookie, Accept-Language, CF-IPCountry")
		expect(response.headers.get("clear-site-data")).toBe('"cache"')
	})

	it("answers English for a visitor abroad whose browser names no Language", async () => {
		const asked: Asked[] = []
		const response = await handleRequest(get("/", { "cf-ipcountry": "US" }), fakeAssets(asked))
		expect(response.status).toBe(200)
		expect(await contentOf(response)).toContain('lang="en"')
		expect(asked.map((one) => one.path)).toEqual(["/"])
	})

	it("answers English when the browser asks for English", async () => {
		const response = await handleRequest(get("/", { "accept-language": "en" }), fakeAssets())
		expect(response.status).toBe(200)
		expect(await contentOf(response)).toContain('lang="en"')
	})

	it("sends a browser that asks for Thai to the Thai copy", async () => {
		const response = await handleRequest(get("/", { "accept-language": "th" }), fakeAssets())
		expect(response.status).toBe(302)
		expect(response.headers.get("location")).toBe("/th/")
	})

	it("sends a request from Thailand that asks for nothing to the Thai copy", async () => {
		const response = await handleRequest(get("/", { "cf-ipcountry": "TH" }), fakeAssets())
		expect(response.headers.get("location")).toBe("/th/")
	})

	it("sends a browser Language the Site does not speak to the default, Thai", async () => {
		const response = await handleRequest(get("/", { "accept-language": "ja" }), fakeAssets())
		expect(response.headers.get("location")).toBe("/th/")
	})

	it("sends a stored Thai choice to the Thai copy, whatever the browser asks", async () => {
		const response = await handleRequest(
			get("/", { cookie: "traj_lang=th", "accept-language": "en" }),
			fakeAssets(),
		)
		expect(response.status).toBe(302)
		expect(response.headers.get("location")).toBe("/th/")
	})

	it("keeps a stored English choice over a Thai browser", async () => {
		const response = await handleRequest(
			get("/", { cookie: "traj_lang=en", "accept-language": "th" }),
			fakeAssets(),
		)
		expect(response.status).toBe(200)
		expect(await contentOf(response)).toContain('lang="en"')
	})

	it("lets the browser's Language beat the country", async () => {
		const response = await handleRequest(
			get("/", { "accept-language": "en", "cf-ipcountry": "TH" }),
			fakeAssets(),
		)
		expect(response.status).toBe(200)
		expect(await contentOf(response)).toContain('lang="en"')
	})

	it("ignores a stored value the Site does not speak", async () => {
		const response = await handleRequest(get("/", { cookie: "traj_lang=zz" }), fakeAssets())
		expect(response.headers.get("location")).toBe("/th/")
	})

	it("answers the default for a hostile stored value rather than passing it on", async () => {
		const response = await handleRequest(
			get("/", { cookie: "traj_lang=../../etc/passwd" }),
			fakeAssets(),
		)
		expect(response.headers.get("location")).toBe("/th/")
	})

	it("reads the choice among other cookies", async () => {
		const response = await handleRequest(
			get("/", { cookie: "a=1; traj_lang=en; b=2", "accept-language": "th" }),
			fakeAssets(),
		)
		expect(response.status).toBe(200)
	})

	it("keeps the query when it sends a visitor to the Thai copy", async () => {
		const response = await handleRequest(get("/?utm=1", { "accept-language": "th" }), fakeAssets())
		expect(response.headers.get("location")).toBe("/th/?utm=1")
	})

	it("names every signal the English page depends on, and stays out of every shared cache", async () => {
		const response = await handleRequest(get("/", { "cf-ipcountry": "US" }), fakeAssets())
		expect(response.headers.get("vary")).toBe(VARY)
		expect(response.headers.get("cache-control")).toBe("private, no-cache")
	})

	it("carries the ETag of the English bytes it serves", async () => {
		const response = await handleRequest(get("/", { "accept-language": "en" }), fakeAssets())
		expect(response.headers.get("etag")).toBe('"root-en"')
	})

	it("sets no cookie on the address itself", async () => {
		const response = await handleRequest(get("/", { "accept-language": "en" }), fakeAssets())
		expect(response.headers.get("set-cookie")).toBeNull()
	})

	it("passes a 304 through with the cache contract the answer would have carried", async () => {
		const asked: Asked[] = []
		const response = await handleRequest(
			get("/", { "if-none-match": '"root-en"', "accept-language": "en" }),
			fakeAssets(asked),
		)
		expect(asked[0]?.ifNoneMatch).toBe('"root-en"')
		expect(response.status).toBe(304)
		expect(await contentOf(response)).toBe("")
		expect(response.headers.get("etag")).toBe('"root-en"')
		expect(response.headers.get("vary")).toBe(VARY)
		expect(response.headers.get("cache-control")).toBe("private, no-cache")
	})

	it("answers HEAD with the headers and no body", async () => {
		const response = await handleRequest(
			new Request("https://trajectonomics.com/", {
				method: "HEAD",
				headers: { "accept-language": "en" },
			}),
			fakeAssets(),
		)
		expect(response.status).toBe(200)
		expect(response.headers.get("vary")).toBe(VARY)
		expect(await contentOf(response)).toBe("")
	})
})

describe("the Thai copy, which answers 200 for every visitor", () => {
	it("serves Thai at /th/ when no choice and no signal names a Language", async () => {
		const asked: Asked[] = []
		const response = await handleRequest(get("/th/"), fakeAssets(asked))
		expect(response.status).toBe(200)
		expect(await contentOf(response)).toContain('lang="th"')
		expect(asked.map((one) => one.path)).toEqual(["/th/"])
	})

	it("never sends a Thai path away, whatever the visitor's signals say", async () => {
		for (const headers of [
			{},
			{ "accept-language": "en" },
			{ "cf-ipcountry": "US" },
			{ cookie: "traj_lang=en" },
		]) {
			const response = await handleRequest(get("/th/", headers), fakeAssets())
			expect(response.status).toBe(200)
			expect(await contentOf(response)).toContain('lang="th"')
		}
	})

	it("carries the ETag of the Thai bytes it serves", async () => {
		const response = await handleRequest(get("/th/"), fakeAssets())
		expect(response.headers.get("etag")).toBe('"thai-home"')
	})

	it("answers the Thai copy of a deeper page that has no asset with the one 404", async () => {
		const asked: Asked[] = []
		const response = await handleRequest(get("/th/anything"), fakeAssets(asked))
		expect(response.status).toBe(404)
		expect(asked.map((one) => one.path)).toEqual(["/th/anything"])
	})
})
