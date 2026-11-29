import { describe, expect, test } from "bun:test"
import { routeRequest } from "../src/core/route"
import { handleRequest } from "../src/http/router"
import { NOW_MS } from "./support/fixtures"
import { get, harness, legacy } from "./support/http"

function at(hostname: string, pathname: string) {
	return routeRequest({ hostname, pathname, search: "", method: "GET" })
}

describe("the product route", () => {
	test("resolves on both hosts and both prefixes", () => {
		expect(at("trajectonomics.com", "/data/api/product")).toEqual({ kind: "product" })
		expect(at("data.trajectonomics.com", "/api/product")).toEqual({ kind: "product" })
		expect(at("data.trajectonomics.com", "/data/api/product")).toEqual({ kind: "product" })
		expect(at("localhost", "/data/api/product")).toEqual({ kind: "product" })
	})

	test("the router serves it without redirecting", async () => {
		const context = harness()
		const apex = await handleRequest(get("/api/product"), context.env, { nowMs: NOW_MS })
		expect(apex.status).toBe(200)
		const body = (await apex.json()) as { metrics: Record<string, unknown> }
		expect(Object.keys(body.metrics)).toHaveLength(4)
		const old = await handleRequest(legacy("/api/product"), context.env, { nowMs: NOW_MS })
		expect(old.status).toBe(200)
		expect(old.headers.get("location")).toBeNull()
	})
})
