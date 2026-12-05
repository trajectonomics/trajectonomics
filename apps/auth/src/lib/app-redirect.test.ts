import { describe, expect, it } from "bun:test"
import { leavesTheWeb } from "./app-redirect"

describe("a redirect that leaves the web", () => {
	it("is the app's private-use scheme with its signed-in code", () => {
		expect(leavesTheWeb("com.trajectonomics.openjot:/oauth/callback?code=x&state=y")).toBe(true)
	})

	it("is any scheme other than http and https", () => {
		expect(leavesTheWeb("traj://callback")).toBe(true)
		expect(leavesTheWeb("MYAPP:/done")).toBe(true)
	})

	it("is not a web address, which a page assigns as it always has", () => {
		expect(leavesTheWeb("https://trajectonomics.com/data/auth/callback?code=x")).toBe(false)
		expect(leavesTheWeb("http://localhost:3000/callback")).toBe(false)
		expect(leavesTheWeb("HTTPS://trajectonomics.com/")).toBe(false)
	})

	it("is not a value the URL parser cannot read", () => {
		expect(leavesTheWeb("")).toBe(false)
		expect(leavesTheWeb("/account/")).toBe(false)
	})
})
