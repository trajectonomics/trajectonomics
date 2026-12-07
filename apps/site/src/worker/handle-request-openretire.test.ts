import { describe, expect, it } from "bun:test"
import { handleRequest } from "./handle-request"
import { type Asked, contentOf, fakeAssets, get } from "./testing/fake-assets"

const PAGE = "/openretire/"
const THAI_PAGE = "/th/openretire/"
const THAI_ETAG = '"openretire-th"'
const ENGLISH_ETAG = '"openretire-en"'
const VARY = "Cookie, Accept-Language, CF-IPCountry, Sec-GPC, DNT"

describe("the Worker's answer at the OpenRetire page's address", () => {
	it("answers a visitor with no choice and no signal with a 302 to the Thai copy", async () => {
		const response = await handleRequest(get(PAGE), fakeAssets())
		expect(response.status).toBe(302)
		expect(response.headers.get("location")).toBe(THAI_PAGE)
		expect(response.headers.get("cache-control")).toBe("no-store")
		expect(response.headers.get("vary")).toBe("Cookie, Accept-Language, CF-IPCountry")
	})

	it("answers English at the address when the browser asks for English", async () => {
		const asked: Asked[] = []
		const response = await handleRequest(get(PAGE, { "accept-language": "en" }), fakeAssets(asked))
		expect(response.status).toBe(200)
		expect(await contentOf(response)).toContain("OpenRetire English")
		expect(asked.map((one) => one.path)).toEqual([PAGE])
	})

	it("keeps the query when it sends a Thai visitor to the Thai copy", async () => {
		const response = await handleRequest(
			get(`${PAGE}?utm=1`, { cookie: "traj_lang=th" }),
			fakeAssets(),
		)
		expect(response.status).toBe(302)
		expect(response.headers.get("location")).toBe(`${THAI_PAGE}?utm=1`)
	})

	it("serves the Thai copy with 200 at its own address, whatever the visitor's signals say", async () => {
		for (const headers of [
			{},
			{ "accept-language": "en" },
			{ "cf-ipcountry": "US" },
			{ cookie: "traj_lang=en" },
		]) {
			const asked: Asked[] = []
			const response = await handleRequest(get(THAI_PAGE, headers), fakeAssets(asked))
			expect(response.status).toBe(200)
			expect(await contentOf(response)).toContain("OpenRetire ไทย")
			expect(asked.map((one) => one.path)).toEqual([THAI_PAGE])
		}
	})

	it("names every signal the Thai copy depends on, and stays out of every shared cache", async () => {
		const response = await handleRequest(get(THAI_PAGE), fakeAssets())
		expect(response.headers.get("vary")).toBe(VARY)
		expect(response.headers.get("cache-control")).toBe("private, no-cache")
	})

	it("carries the ETag of the bytes it serves", async () => {
		const response = await handleRequest(get(THAI_PAGE), fakeAssets())
		expect(response.headers.get("etag")).toBe(THAI_ETAG)
		const english = await handleRequest(get(PAGE, { "accept-language": "en" }), fakeAssets())
		expect(english.headers.get("etag")).toBe(ENGLISH_ETAG)
	})

	it("passes a 304 through with the cache contract the answer would have carried", async () => {
		const asked: Asked[] = []
		const response = await handleRequest(
			get(THAI_PAGE, { "if-none-match": THAI_ETAG }),
			fakeAssets(asked),
		)
		expect(asked[0]?.ifNoneMatch).toBe(THAI_ETAG)
		expect(response.status).toBe(304)
		expect(await contentOf(response)).toBe("")
		expect(response.headers.get("etag")).toBe(THAI_ETAG)
		expect(response.headers.get("vary")).toBe(VARY)
		expect(response.headers.get("cache-control")).toBe("private, no-cache")
	})

	it("answers HEAD with the headers and no body", async () => {
		const response = await handleRequest(
			new Request(`https://trajectonomics.com${THAI_PAGE}`, { method: "HEAD" }),
			fakeAssets(),
		)
		expect(response.status).toBe(200)
		expect(response.headers.get("etag")).toBe(THAI_ETAG)
		expect(response.headers.get("vary")).toBe(VARY)
		expect(await contentOf(response)).toBe("")
	})

	it("stores a Language chosen on the English address and returns to the Thai copy", async () => {
		const response = await handleRequest(get(`${PAGE}?lang=th`), fakeAssets())
		expect(response.status).toBe(302)
		expect(response.headers.get("location")).toBe(THAI_PAGE)
		expect(response.headers.getSetCookie()[1]).toStartWith(
			"traj_lang=th; Domain=trajectonomics.com;",
		)
	})

	it("stores English on the Thai copy and returns to the English address", async () => {
		const response = await handleRequest(get(`${THAI_PAGE}?lang=en`), fakeAssets())
		expect(response.status).toBe(302)
		expect(response.headers.get("location")).toBe(PAGE)
	})

	it("stores a consent answer chosen on the Thai copy and returns to it", async () => {
		const response = await handleRequest(
			get(`${THAI_PAGE}?consent=granted`),
			fakeAssets(),
			() => "3f2b8c1e-9a4d-4e7b-8c2a-1d5e6f7a8b9c",
		)
		expect(response.status).toBe(302)
		expect(response.headers.get("location")).toBe(THAI_PAGE)
		expect(response.headers.get("set-cookie")).toContain("traj_consent=granted")
	})

	it("sends the address without its slash to the slashed address, keeping the query", async () => {
		const response = await handleRequest(get(`${PAGE.slice(0, -1)}?lang=th`), fakeAssets())
		expect(response.status).toBe(301)
		expect(response.headers.get("location")).toBe(`${PAGE}?lang=th`)
	})

	it("sends the Thai copy without its slash to the slashed Thai copy", async () => {
		const response = await handleRequest(get(THAI_PAGE.slice(0, -1)), fakeAssets())
		expect(response.status).toBe(301)
		expect(response.headers.get("location")).toBe(THAI_PAGE)
	})
})
