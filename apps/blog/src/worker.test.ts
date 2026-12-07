import { describe, expect, test } from "bun:test"
import worker from "./worker"

/** The assets stand-in: it answers the request's path, so a test can tell it was reached unchanged. */
const env = {
	ASSETS: {
		fetch: (request: Request) =>
			Promise.resolve(
				new Response(`asset:${new URL(request.url).pathname}`, {
					headers: { "cache-control": "public, max-age=0, must-revalidate" },
				}),
			),
	},
}

/** A GET on the Site's one host, with the headers a test names. */
function request(path: string, headers: Record<string, string> = {}): Request {
	return new Request(`https://trajectonomics.com${path}`, { headers })
}

describe("the blog Worker", () => {
	test("redirects the old host before it reads a Language choice", async () => {
		const response = await worker.fetch(
			new Request("https://blog.trajectonomics.com/blog/?lang=th"),
			env,
		)
		expect(response.status).toBe(301)
		expect(response.headers.get("location")).toBe("https://trajectonomics.com/blog/?lang=th")
	})

	test("answers a Language choice before the assets", async () => {
		const response = await worker.fetch(request("/th/blog/?lang=th"), env)
		expect(response.status).toBe(302)
		expect(response.headers.get("location")).toBe("/th/blog/")
	})

	test("forwards every other request to the assets unchanged", async () => {
		const response = await worker.fetch(request("/blog/guides/a/"), env)
		expect(response.status).toBe(200)
		expect(await response.text()).toBe("asset:/blog/guides/a/")
		expect(response.headers.get("vary")).toBeNull()
	})

	test("a reader with no signal goes to the Thai front page before the assets", async () => {
		const response = await worker.fetch(request("/blog/"), env)
		expect(response.status).toBe(302)
		expect(response.headers.get("location")).toBe("/th/blog/")
	})

	test("serves a Thai page from its build path, and never names the retired address", async () => {
		const response = await worker.fetch(request("/th/blog/guides/a/"), env)
		expect(response.status).toBe(200)
		expect(await response.text()).toBe("asset:/blog/th/guides/a/")
	})

	test("serves the Thai front page at /th/blog/ from /blog/th/", async () => {
		const response = await worker.fetch(request("/th/blog/"), env)
		expect(await response.text()).toBe("asset:/blog/th/")
	})

	test("moves the assets' trailing-slash redirect back to the public Thai address", async () => {
		const redirecting = {
			ASSETS: {
				fetch: () =>
					Promise.resolve(
						new Response(null, { status: 307, headers: { location: "/blog/th/compare/a/" } }),
					),
			},
		}
		const response = await worker.fetch(request("/th/blog/compare/a"), redirecting)
		expect(response.status).toBe(307)
		expect(response.headers.get("location")).toBe("/th/blog/compare/a/")
	})

	test("answers a retired /blog/th/ address with one 301 to its /th/blog/ address", async () => {
		const response = await worker.fetch(request("/blog/th/guides/ai-subscription-by-budget/"), env)
		expect(response.status).toBe(301)
		expect(response.headers.get("location")).toBe("/th/blog/compare/ai-subscription-by-budget/")
	})

	test("answers a moved Post's old Thai address with one 301 to its current address", async () => {
		const response = await worker.fetch(request("/th/blog/guides/ai-subscription-by-budget/"), env)
		expect(response.status).toBe(301)
		expect(response.headers.get("location")).toBe("/th/blog/compare/ai-subscription-by-budget/")
	})

	test("moves the bare Thai front page to its slashed address", async () => {
		const response = await worker.fetch(request("/th/blog"), env)
		expect(response.status).toBe(301)
		expect(response.headers.get("location")).toBe("/th/blog/")
	})

	test("sends the old host's Thai address to /th/blog/ in one redirect", async () => {
		const response = await worker.fetch(
			new Request("https://blog.trajectonomics.com/th/guides/ai-subscription-by-budget/"),
			env,
		)
		expect(response.status).toBe(301)
		expect(response.headers.get("location")).toBe(
			"https://trajectonomics.com/th/blog/compare/ai-subscription-by-budget/",
		)
	})

	test("the English front page serves the asset and names the signals it depends on", async () => {
		const response = await worker.fetch(
			request("/blog/", { "accept-language": "en-US", "cf-ipcountry": "TH" }),
			env,
		)
		expect(await response.text()).toBe("asset:/blog/")
		expect(response.headers.get("vary")).toBe("Cookie, Accept-Language, CF-IPCountry")
		expect(response.headers.get("cache-control")).toBe("public, max-age=0, must-revalidate")
	})
})
