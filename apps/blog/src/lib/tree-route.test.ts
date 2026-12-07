import { describe, expect, test } from "bun:test"
import { assetRequestOf, publicResponseOf } from "./tree-route"

const ORIGIN = "https://trajectonomics.com"

describe("the assets request for a prefixed tree", () => {
	test("reads the page at its build path under the base, keeping the query", () => {
		const asset = assetRequestOf(new Request(`${ORIGIN}/th/blog/guides/a/?x=1`))
		expect(asset?.url).toBe(`${ORIGIN}/blog/th/guides/a/?x=1`)
	})

	test("reads the Thai front page at /blog/th/", () => {
		expect(assetRequestOf(new Request(`${ORIGIN}/th/blog/`))?.url).toBe(`${ORIGIN}/blog/th/`)
		expect(assetRequestOf(new Request(`${ORIGIN}/th/blog`))?.url).toBe(`${ORIGIN}/blog/th/`)
	})

	test("keeps the method and manual redirect handling so trailing-slash 307s survive", () => {
		const asset = assetRequestOf(new Request(`${ORIGIN}/th/blog/`, { method: "HEAD" }))
		expect(asset?.method).toBe("HEAD")
		expect(asset?.redirect).toBe("manual")
	})

	test("leaves the English tree and the shared files to the assets as they are", () => {
		expect(assetRequestOf(new Request(`${ORIGIN}/blog/guides/a/`))).toBeUndefined()
		expect(assetRequestOf(new Request(`${ORIGIN}/blog/_astro/app.css`))).toBeUndefined()
		expect(assetRequestOf(new Request(`${ORIGIN}/thai-tax/`))).toBeUndefined()
	})
})

describe("the assets' redirect for a prefixed tree", () => {
	const assetUrl = `${ORIGIN}/blog/th/compare/a`

	test("moves a trailing-slash redirect back to the public /th/blog/ address", () => {
		const response = publicResponseOf(
			new Response(null, { status: 307, headers: { location: "/blog/th/compare/a/?x=1" } }),
			assetUrl,
		)
		expect(response.status).toBe(307)
		expect(response.headers.get("location")).toBe("/th/blog/compare/a/?x=1")
	})

	test("reads an absolute Location on the same host too", () => {
		const response = publicResponseOf(
			new Response(null, { status: 307, headers: { location: `${ORIGIN}/blog/th/compare/a/` } }),
			assetUrl,
		)
		expect(response.headers.get("location")).toBe("/th/blog/compare/a/")
	})

	test("never leaves /blog/th/ in a Location", () => {
		const response = publicResponseOf(
			new Response(null, { status: 307, headers: { location: "/blog/th" } }),
			assetUrl,
		)
		expect(response.headers.get("location")).toBe("/th/blog")
	})

	test("passes through a response with no Location, and an English one", () => {
		const plain = new Response("ok")
		expect(publicResponseOf(plain, assetUrl)).toBe(plain)
		const english = new Response(null, { status: 307, headers: { location: "/blog/guides/a/" } })
		expect(publicResponseOf(english, assetUrl).headers.get("location")).toBe("/blog/guides/a/")
	})
})
