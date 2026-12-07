import { describe, expect, test } from "bun:test"
import { routeOf, type Target } from "./route"
import { SPACE_ID } from "./test-support"

const request = (method: string, path: string) => ({ method, path, query: {}, body: undefined })

describe("routes: every path of relay ADR 0001, decision 4", () => {
	test("each call is routed to its own kind, from its own method", () => {
		const rows: Array<[string, string, Target]> = [
			["GET", "/v1/me", { kind: "me" }],
			["PUT", "/v1/me/keys", { kind: "keys" }],
			["POST", "/v1/spaces", { kind: "create" }],
			["DELETE", `/v1/spaces/${SPACE_ID}`, { kind: "space", spaceId: SPACE_ID, op: "delete" }],
			["GET", `/v1/spaces/${SPACE_ID}/log`, { kind: "space", spaceId: SPACE_ID, op: "log-read" }],
			[
				"POST",
				`/v1/spaces/${SPACE_ID}/log`,
				{ kind: "space", spaceId: SPACE_ID, op: "log-append" },
			],
			["POST", `/v1/spaces/${SPACE_ID}/pull`, { kind: "space", spaceId: SPACE_ID, op: "pull" }],
			["GET", `/v1/spaces/${SPACE_ID}/live`, { kind: "space", spaceId: SPACE_ID, op: "live" }],
			["POST", `/v1/spaces/${SPACE_ID}/push`, { kind: "space", spaceId: SPACE_ID, op: "push" }],
			[
				"POST",
				`/v1/spaces/${SPACE_ID}/history`,
				{ kind: "space", spaceId: SPACE_ID, op: "history" },
			],
		]
		for (const [method, path, target] of rows) {
			expect([method, path, routeOf(request(method, path))]).toEqual([method, path, { target }])
		}
	})

	test("a path with no such route is 404, and a known path with another method is 405", () => {
		expect(routeOf(request("GET", "/v1/nope"))).toEqual({
			response: { status: 404, body: { error: "not-found" } },
		})
		expect(routeOf(request("GET", "/v2/me"))).toEqual({
			response: { status: 404, body: { error: "not-found" } },
		})
		expect(routeOf(request("POST", "/v1/me"))).toEqual({
			response: { status: 405, body: { error: "method-not-allowed" } },
		})
		expect(routeOf(request("GET", `/v1/spaces/${SPACE_ID}`))).toEqual({
			response: { status: 405, body: { error: "method-not-allowed" } },
		})
		expect(routeOf(request("GET", `/v1/spaces/${SPACE_ID}/push`))).toEqual({
			response: { status: 405, body: { error: "method-not-allowed" } },
		})
	})

	test("a malformed space id is 404 whatever the method, and so is an unknown space call", () => {
		for (const id of ["ABCDEF", `${SPACE_ID.toUpperCase()}`, "zz".repeat(16), `${SPACE_ID}0`]) {
			expect(routeOf(request("POST", `/v1/spaces/${id}/pull`))).toEqual({
				response: { status: 404, body: { error: "not-found" } },
			})
		}
		expect(routeOf(request("POST", `/v1/spaces/${SPACE_ID}/nothing`))).toEqual({
			response: { status: 404, body: { error: "not-found" } },
		})
	})

	test("invites and emergency access are not built yet: 404 on every method", () => {
		for (const method of ["GET", "POST", "DELETE"]) {
			for (const path of ["/v1/invites/abc", "/v1/invites", "/v1/emergency/x"]) {
				expect(routeOf(request(method, path))).toEqual({
					response: { status: 404, body: { error: "not-found" } },
				})
			}
		}
	})
})
