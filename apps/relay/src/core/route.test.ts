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

	test("invites live under the space, and emergency access is not built yet: 404 outside a space", () => {
		for (const method of ["GET", "POST", "DELETE"]) {
			for (const path of ["/v1/invites/abc", "/v1/invites", "/v1/emergency/x"]) {
				expect(routeOf(request(method, path))).toEqual({
					response: { status: 404, body: { error: "not-found" } },
				})
			}
		}
	})
})

describe("routes: the invite calls of root ADR 0010, decision 4", () => {
	const SPACE = `/v1/spaces/${SPACE_ID}`
	const INVITE = "d4".repeat(16)

	test("each invite call is routed to its own op, with the invite id it names", () => {
		const rows: Array<[string, string, Target]> = [
			["POST", `${SPACE}/invites`, { kind: "space", spaceId: SPACE_ID, op: "invite-create" }],
			["GET", `${SPACE}/invites`, { kind: "space", spaceId: SPACE_ID, op: "invite-list" }],
			[
				"DELETE",
				`${SPACE}/invites/${INVITE}`,
				{ kind: "space", spaceId: SPACE_ID, op: "invite-delete", inviteId: INVITE },
			],
			[
				"POST",
				`${SPACE}/invites/${INVITE}/join`,
				{ kind: "space", spaceId: SPACE_ID, op: "join-request", inviteId: INVITE },
			],
			[
				"GET",
				`${SPACE}/invites/${INVITE}/join`,
				{ kind: "space", spaceId: SPACE_ID, op: "join-status", inviteId: INVITE },
			],
			[
				"DELETE",
				`${SPACE}/invites/${INVITE}/join`,
				{ kind: "space", spaceId: SPACE_ID, op: "join-clear", inviteId: INVITE },
			],
		]
		for (const [method, path, target] of rows) {
			expect([method, path, routeOf(request(method, path))]).toEqual([method, path, { target }])
		}
	})

	test("a malformed invite id is 404 whatever the method", () => {
		for (const id of ["abc", INVITE.toUpperCase(), "g".repeat(32), `${INVITE}0`]) {
			for (const [method, path] of [
				["DELETE", `${SPACE}/invites/${id}`],
				["POST", `${SPACE}/invites/${id}/join`],
				["GET", `${SPACE}/invites/${id}/join`],
			] as const) {
				expect(routeOf(request(method, path))).toEqual({
					response: { status: 404, body: { error: "not-found" } },
				})
			}
		}
	})

	test("a known invite path with another method is 405, and an unknown segment is 404", () => {
		const wrong: Array<[string, string]> = [
			["PUT", `${SPACE}/invites`],
			["DELETE", `${SPACE}/invites`],
			["POST", `${SPACE}/invites/${INVITE}`],
			["GET", `${SPACE}/invites/${INVITE}`],
			["PUT", `${SPACE}/invites/${INVITE}/join`],
		]
		for (const [method, path] of wrong) {
			expect(routeOf(request(method, path))).toEqual({
				response: { status: 405, body: { error: "method-not-allowed" } },
			})
		}
		for (const path of [
			`${SPACE}/invites/${INVITE}/nope`,
			`${SPACE}/invites/${INVITE}/join/extra`,
			`${SPACE}/invites/${INVITE}/join/`,
		]) {
			expect(routeOf(request("GET", path))).toEqual({
				response: { status: 404, body: { error: "not-found" } },
			})
		}
	})
})
