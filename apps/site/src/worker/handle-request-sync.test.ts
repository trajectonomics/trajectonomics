import { describe, expect, it } from "bun:test"
import { handleRequest } from "./handle-request"
import { type Asked, contentOf, fakeAssets, get } from "./testing/fake-assets"

describe("the Worker's answer at the Sync page's address", () => {
	it("answers Thai at /sync/ when no choice and no signal names a Language", async () => {
		const asked: Asked[] = []
		const response = await handleRequest(get("/sync/"), fakeAssets(asked))
		expect(response.status).toBe(200)
		expect(await contentOf(response)).toContain("Sync ไทย")
		expect(asked.map((one) => one.path)).toEqual(["/th/sync/"])
	})

	it("answers English when the browser asks for English", async () => {
		const asked: Asked[] = []
		const response = await handleRequest(
			get("/sync/", { "accept-language": "en" }),
			fakeAssets(asked),
		)
		expect(await contentOf(response)).toContain("Sync English")
		expect(asked.map((one) => one.path)).toEqual(["/sync/"])
	})

	it("answers Thai from the stored choice, out of the Thai build path", async () => {
		const asked: Asked[] = []
		const response = await handleRequest(
			get("/sync/", { cookie: "traj_lang=th" }),
			fakeAssets(asked),
		)
		expect(await contentOf(response)).toContain("Sync ไทย")
		expect(asked.map((one) => one.path)).toEqual(["/th/sync/"])
	})

	it("names every signal the answer depends on, and stays out of every shared cache", async () => {
		const response = await handleRequest(get("/sync/"), fakeAssets())
		expect(response.headers.get("vary")).toBe("Cookie, Accept-Language, CF-IPCountry, Sec-GPC, DNT")
		expect(response.headers.get("cache-control")).toBe("private, no-cache")
	})

	it("carries the ETag of the Sync bytes it serves", async () => {
		const response = await handleRequest(get("/sync/"), fakeAssets())
		expect(response.headers.get("etag")).toBe('"sync-th"')
	})

	it("passes a 304 through with the cache contract the answer would have carried", async () => {
		const asked: Asked[] = []
		const response = await handleRequest(
			get("/sync/", { "if-none-match": '"sync-th"' }),
			fakeAssets(asked),
		)
		expect(asked[0]?.ifNoneMatch).toBe('"sync-th"')
		expect(response.status).toBe(304)
		expect(await contentOf(response)).toBe("")
		expect(response.headers.get("etag")).toBe('"sync-th"')
		expect(response.headers.get("vary")).toBe("Cookie, Accept-Language, CF-IPCountry, Sec-GPC, DNT")
		expect(response.headers.get("cache-control")).toBe("private, no-cache")
	})

	it("answers HEAD with the headers and no body", async () => {
		const response = await handleRequest(
			new Request("https://trajectonomics.com/sync/", { method: "HEAD" }),
			fakeAssets(),
		)
		expect(response.status).toBe(200)
		expect(response.headers.get("etag")).toBe('"sync-th"')
		expect(response.headers.get("vary")).toBe("Cookie, Accept-Language, CF-IPCountry, Sec-GPC, DNT")
		expect(await contentOf(response)).toBe("")
	})

	it("stores a Language chosen on /sync/ and returns to /sync/", async () => {
		const response = await handleRequest(get("/sync/?lang=th"), fakeAssets())
		expect(response.status).toBe(302)
		expect(response.headers.get("location")).toBe("/sync/")
		expect(response.headers.getSetCookie()[1]).toStartWith(
			"traj_lang=th; Domain=trajectonomics.com;",
		)
	})

	it("stores a consent answer chosen on /sync/ and returns to /sync/", async () => {
		const response = await handleRequest(
			get("/sync/?consent=granted"),
			fakeAssets(),
			() => "3f2b8c1e-9a4d-4e7b-8c2a-1d5e6f7a8b9c",
		)
		expect(response.status).toBe(302)
		expect(response.headers.get("location")).toBe("/sync/")
		expect(response.headers.get("set-cookie")).toContain("traj_consent=granted")
	})

	it("sends /sync to /sync/, keeping the query", async () => {
		const response = await handleRequest(get("/sync?price=149"), fakeAssets())
		expect(response.status).toBe(301)
		expect(response.headers.get("location")).toBe("/sync/?price=149")
	})

	it("sends /th/sync/ to /, so the Thai build path never becomes an address", async () => {
		const asked: Asked[] = []
		const response = await handleRequest(get("/th/sync/"), fakeAssets(asked))
		expect(response.status).toBe(301)
		expect(response.headers.get("location")).toBe("/")
		expect(asked).toEqual([])
	})
})
