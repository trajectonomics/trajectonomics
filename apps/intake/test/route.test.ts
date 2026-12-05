import { expect, test } from "bun:test"
import { routeRequest } from "../src/core/route"
import { harness } from "./support/env"
import { getRequest, INTERNAL_HOST, jsonRequest, PUBLIC_HOST, send } from "./support/request"

const internalInput = {
	hostname: PUBLIC_HOST,
	pathname: "/internal/v1/attach",
	method: "POST",
}

test("the internal routes answer on the public host as not_found", () => {
	expect(routeRequest(internalInput)).toEqual({ kind: "not_found" })
	for (const pathname of ["/internal/v1/list", "/internal/v1/delete", "/internal/v1/forget"]) {
		expect(routeRequest({ ...internalInput, pathname })).toEqual({ kind: "not_found" })
	}
})

test("the internal host answers the public routes as not_found", () => {
	expect(
		routeRequest({ hostname: INTERNAL_HOST, pathname: "/v1/feedback", method: "POST" }),
	).toEqual({ kind: "not_found" })
	expect(routeRequest({ hostname: INTERNAL_HOST, pathname: "/health", method: "GET" })).toEqual({
		kind: "not_found",
	})
})

test("each public route names its one method", () => {
	expect(routeRequest({ hostname: PUBLIC_HOST, pathname: "/health", method: "GET" })).toEqual({
		kind: "health",
	})
	expect(routeRequest({ hostname: PUBLIC_HOST, pathname: "/health", method: "POST" })).toEqual({
		kind: "method_not_allowed",
		allow: "GET",
	})
	expect(routeRequest({ hostname: PUBLIC_HOST, pathname: "/v1/feedback", method: "GET" })).toEqual({
		kind: "method_not_allowed",
		allow: "POST",
	})
	expect(
		routeRequest({ hostname: PUBLIC_HOST, pathname: "/v1/receipts/status", method: "PUT" }),
	).toEqual({ kind: "method_not_allowed", allow: "POST" })
})

test("the internal routes are POST only", () => {
	expect(
		routeRequest({ hostname: INTERNAL_HOST, pathname: "/internal/v1/attach", method: "GET" }),
	).toEqual({ kind: "method_not_allowed", allow: "POST" })
})

test("an unknown path is not_found", () => {
	expect(routeRequest({ hostname: PUBLIC_HOST, pathname: "/v2/feedback", method: "POST" })).toEqual(
		{ kind: "not_found" },
	)
})

test("health answers 200 with no-store", async () => {
	const answer = await send(harness(), getRequest("/health"))
	expect(answer.status).toBe(200)
	expect(answer.body).toEqual({ ok: true })
	expect(answer.response.headers.get("cache-control")).toBe("no-store")
})

test("a public host answers /internal/* 404 and never redirects", async () => {
	const answer = await send(harness(), jsonRequest("/internal/v1/attach", {}))
	expect(answer.status).toBe(404)
	expect(answer.body).toEqual({ error: "not_found" })
	expect(answer.response.headers.get("location")).toBeNull()
})

test("a wrong method is 405 with allow", async () => {
	const answer = await send(harness(), getRequest("/v1/feedback"))
	expect(answer.status).toBe(405)
	expect(answer.body).toEqual({ error: "method_not_allowed" })
	expect(answer.response.headers.get("allow")).toBe("POST")
})

test("a Host header on a public URL never reaches the internal routes", async () => {
	const h = harness({ notify: false })
	const spoofed = jsonRequest("/internal/v1/list", { sub: "sub-a" }, { omitClient: true })
	spoofed.headers.set("host", INTERNAL_HOST)
	const answer = await send(h, spoofed)
	expect(answer.status).toBe(404)
	expect(answer.body).toEqual({ error: "not_found" })
})
