import { describe, expect, it } from "bun:test"
import { handleRequest } from "./handle-request"
import { type Asked, contentOf, fakeAssets, get } from "./testing/fake-assets"

describe("the Worker's answer at the Platform page's address", () => {
	it("answers Thai at /platform/ when no choice and no signal names a Language", async () => {
		const asked: Asked[] = []
		const response = await handleRequest(get("/platform/"), fakeAssets(asked))
		expect(response.status).toBe(200)
		expect(await contentOf(response)).toContain("Platform ไทย")
		expect(asked.map((one) => one.path)).toEqual(["/th/platform/"])
	})

	it("answers English when the browser asks for English", async () => {
		const asked: Asked[] = []
		const response = await handleRequest(
			get("/platform/", { "accept-language": "en" }),
			fakeAssets(asked),
		)
		expect(await contentOf(response)).toContain("Platform English")
		expect(asked.map((one) => one.path)).toEqual(["/platform/"])
	})

	it("answers Thai from the stored choice, out of the Thai build path", async () => {
		const asked: Asked[] = []
		const response = await handleRequest(
			get("/platform/", { cookie: "traj_lang=th" }),
			fakeAssets(asked),
		)
		expect(await contentOf(response)).toContain("Platform ไทย")
		expect(asked.map((one) => one.path)).toEqual(["/th/platform/"])
	})

	it("names every signal the answer depends on, and stays out of every shared cache", async () => {
		const response = await handleRequest(get("/platform/"), fakeAssets())
		expect(response.headers.get("vary")).toBe("Cookie, Accept-Language, CF-IPCountry, Sec-GPC, DNT")
		expect(response.headers.get("cache-control")).toBe("private, no-cache")
	})

	it("carries the ETag of the Platform bytes it serves", async () => {
		const response = await handleRequest(get("/platform/"), fakeAssets())
		expect(response.headers.get("etag")).toBe('"platform-th"')
	})

	it("passes a 304 through with the cache contract the answer would have carried", async () => {
		const asked: Asked[] = []
		const response = await handleRequest(
			get("/platform/", { "if-none-match": '"platform-th"' }),
			fakeAssets(asked),
		)
		expect(asked[0]?.ifNoneMatch).toBe('"platform-th"')
		expect(response.status).toBe(304)
		expect(await contentOf(response)).toBe("")
		expect(response.headers.get("etag")).toBe('"platform-th"')
		expect(response.headers.get("vary")).toBe("Cookie, Accept-Language, CF-IPCountry, Sec-GPC, DNT")
		expect(response.headers.get("cache-control")).toBe("private, no-cache")
	})

	it("answers HEAD with the headers and no body", async () => {
		const response = await handleRequest(
			new Request("https://trajectonomics.com/platform/", { method: "HEAD" }),
			fakeAssets(),
		)
		expect(response.status).toBe(200)
		expect(response.headers.get("etag")).toBe('"platform-th"')
		expect(response.headers.get("vary")).toBe("Cookie, Accept-Language, CF-IPCountry, Sec-GPC, DNT")
		expect(await contentOf(response)).toBe("")
	})

	it("stores a Language chosen on /platform/ and returns to /platform/", async () => {
		const response = await handleRequest(get("/platform/?lang=th"), fakeAssets())
		expect(response.status).toBe(302)
		expect(response.headers.get("location")).toBe("/platform/")
		expect(response.headers.getSetCookie()[1]).toStartWith(
			"traj_lang=th; Domain=trajectonomics.com;",
		)
	})

	it("stores a consent answer chosen on /platform/ and returns to /platform/", async () => {
		const response = await handleRequest(
			get("/platform/?consent=granted"),
			fakeAssets(),
			() => "3f2b8c1e-9a4d-4e7b-8c2a-1d5e6f7a8b9c",
		)
		expect(response.status).toBe(302)
		expect(response.headers.get("location")).toBe("/platform/")
		expect(response.headers.get("set-cookie")).toContain("traj_consent=granted")
	})

	it("sends /platform to /platform/, keeping the query", async () => {
		const response = await handleRequest(get("/platform?x=1"), fakeAssets())
		expect(response.status).toBe(301)
		expect(response.headers.get("location")).toBe("/platform/?x=1")
	})

	it("sends /th/platform/ to /, so the Thai build path never becomes an address", async () => {
		const asked: Asked[] = []
		const response = await handleRequest(get("/th/platform/"), fakeAssets(asked))
		expect(response.status).toBe(301)
		expect(response.headers.get("location")).toBe("/")
		expect(asked).toEqual([])
	})
})
