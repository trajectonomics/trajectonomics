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
		const response = await worker.fetch(request("/blog/th/?lang=th"), env)
		expect(response.status).toBe(302)
		expect(response.headers.get("location")).toBe("/blog/th/")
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
		expect(response.headers.get("location")).toBe("/blog/th/")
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
