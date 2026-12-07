import { describe, expect, it } from "bun:test"
import { handleRequest } from "./handle-request"
import { type Asked, fakeAssets, get } from "./testing/fake-assets"

describe("the Language choice link", () => {
	it("stores Thai and goes to the Thai copy of the English address with no shared cache", async () => {
		const response = await handleRequest(get("/?lang=th"), fakeAssets())
		expect(response.status).toBe(302)
		expect(response.headers.get("location")).toBe("/th/")
		expect(response.headers.get("cache-control")).toBe("no-store")
		expect(response.headers.getSetCookie()).toEqual([
			"traj_lang=; Path=/; Secure; SameSite=Lax; Max-Age=0",
			"traj_lang=th; Domain=trajectonomics.com; Path=/; Secure; SameSite=Lax; Max-Age=31536000",
		])
	})

	it("stores English on the Thai copy and goes to the English address", async () => {
		const response = await handleRequest(get("/th/?lang=en"), fakeAssets())
		expect(response.status).toBe(302)
		expect(response.headers.get("location")).toBe("/")
		expect(response.headers.getSetCookie()[1]).toStartWith(
			"traj_lang=en; Domain=trajectonomics.com;",
		)
	})

	it("keeps the other parameters, and drops only the choice", async () => {
		const response = await handleRequest(get("/openjot/?lang=th&utm=1"), fakeAssets())
		expect(response.headers.get("location")).toBe("/th/openjot/?utm=1")
	})

	it("writes no cookie for a Language the Site does not speak, and stays on the page's own Language", async () => {
		const response = await handleRequest(get("/openjot/?lang=zz"), fakeAssets())
		expect(response.status).toBe(302)
		expect(response.headers.get("location")).toBe("/openjot/")
		expect(response.headers.get("set-cookie")).toBeNull()
		expect(response.headers.get("cache-control")).toBe("no-store")
	})

	it("writes no cookie for an empty choice", async () => {
		const response = await handleRequest(get("/?lang="), fakeAssets())
		expect(response.status).toBe(302)
		expect(response.headers.get("set-cookie")).toBeNull()
	})

	it("reads no asset, because the choice answer is the whole response", async () => {
		const asked: Asked[] = []
		await handleRequest(get("/?lang=th"), fakeAssets(asked))
		expect(asked).toEqual([])
	})
})

describe("the addresses the Site used to answer at", () => {
	const moved: readonly (readonly [string, string])[] = [
		["/en", "/"],
		["/en/", "/"],
		["/en/anything", "/"],
		["/en/openjot", "/openjot/"],
		["/en/openjot/", "/openjot/"],
	]
	for (const [path, location] of moved) {
		it(`answers ${path} with a permanent redirect to ${location}`, async () => {
			const response = await handleRequest(get(path), fakeAssets())
			expect(response.status).toBe(301)
			expect(response.headers.get("location")).toBe(location)
		})
	}

	it("answers no prefix for a path that merely begins with one", async () => {
		for (const path of ["/english", "/theme"]) {
			const response = await handleRequest(get(path), fakeAssets())
			expect(response.status).toBe(404)
		}
	})

	it("sends /th without its slash to the Thai copy's address", async () => {
		const bare = await handleRequest(get("/th"), fakeAssets())
		expect(bare.status).toBe(301)
		expect(bare.headers.get("location")).toBe("/th/")
	})

	it("temporarily forwards /th/blog without caching until the blog Worker mounts /th/blog*, keeping path and query", async () => {
		const front = await handleRequest(get("/th/blog"), fakeAssets())
		expect(front.status).toBe(302)
		expect(front.headers.get("location")).toBe("/blog/th/")
		expect(front.headers.get("cache-control")).toBe("no-store")
		const post = await handleRequest(
			get("/th/blog/compare/openjot-vs-meowjot/?utm=1"),
			fakeAssets(),
		)
		expect(post.status).toBe(302)
		expect(post.headers.get("location")).toBe("/blog/th/compare/openjot-vs-meowjot/?utm=1")
		expect(post.headers.get("cache-control")).toBe("no-store")
	})

	it("hands a deeper path to the assets binding, which answers the one 404", async () => {
		const asked: Asked[] = []
		const response = await handleRequest(get("/no-such-page"), fakeAssets(asked))
		expect(response.status).toBe(404)
		expect(asked.map((one) => one.path)).toEqual(["/no-such-page"])
	})

	it("hands a crawler file to the assets binding unchanged", async () => {
		const response = await handleRequest(get("/sitemap.xml"), fakeAssets())
		expect(response.status).toBe(200)
		expect(response.headers.get("vary")).toBeNull()
		expect(response.headers.get("cache-control")).toBe("public, max-age=0, must-revalidate")
	})
})
