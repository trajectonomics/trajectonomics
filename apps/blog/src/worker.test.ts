import { describe, expect, test } from "bun:test"
import worker from "./worker"

/** The assets stand-in: it answers the request's path, so a test can tell it was reached unchanged. */
const env = {
	ASSETS: {
		fetch: (request: Request) =>
			Promise.resolve(new Response(`asset:${new URL(request.url).pathname}`)),
	},
}

/** A GET on the Site's one host. */
function request(path: string, cookie?: string): Request {
	const url = `https://trajectonomics.com${path}`
	return cookie === undefined ? new Request(url) : new Request(url, { headers: { cookie } })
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
	})

	test("forwards the English front page of a reader with no choice", async () => {
		const response = await worker.fetch(request("/blog/"), env)
		expect(await response.text()).toBe("asset:/blog/")
	})
})
