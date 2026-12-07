import { describe, expect, test } from "bun:test"
import { bundleOf, makeRelay, person } from "./test-support"

const ana = person("ana").id

describe("GET /v1/me and PUT /v1/me/keys", () => {
	test("an unknown account gets an empty body", () => {
		const relay = makeRelay()
		expect(relay.send(ana, "GET", "/v1/me").body).toEqual({
			account_id: ana,
			generation: null,
			keys: null,
			keys_held: false,
			spaces: [],
		})
	})

	test("a PUT is stored and GET returns it, with the account's generation", () => {
		const relay = makeRelay()
		const bundle = bundleOf("ana", 1)
		expect(relay.send(ana, "PUT", "/v1/me/keys", bundle)).toEqual({
			status: 200,
			body: { version: 1 },
			headers: {},
			effects: [],
		})
		const me = relay.send(ana, "GET", "/v1/me").body as Record<string, unknown>
		expect(me["keys"]).toEqual(bundle)
		expect(me["generation"]).toMatch(/^[0-9a-f]{32}$/)
		expect(me["keys_held"]).toBe(false)
	})

	test("the same version with the same bytes is 200, with other bytes 409, and a lower version 409", () => {
		const relay = makeRelay()
		relay.send(ana, "PUT", "/v1/me/keys", bundleOf("ana", 2))
		expect(relay.send(ana, "PUT", "/v1/me/keys", bundleOf("ana", 2)).status).toBe(200)
		expect(relay.send(ana, "PUT", "/v1/me/keys", bundleOf("ana", 2, "bb"))).toMatchObject({
			status: 409,
			body: { error: "stale-version", version: 2 },
		})
		expect(relay.send(ana, "PUT", "/v1/me/keys", bundleOf("ana", 1))).toMatchObject({
			status: 409,
			body: { error: "stale-version", version: 2 },
		})
	})

	test("a higher version is 200 and replaces the stored bundle", () => {
		const relay = makeRelay()
		relay.send(ana, "PUT", "/v1/me/keys", bundleOf("ana", 1))
		expect(relay.send(ana, "PUT", "/v1/me/keys", bundleOf("ana", 3))).toMatchObject({
			status: 200,
			body: { version: 3 },
		})
	})

	test("a key that is not a string is 422 bad-bundle, never a throw", () => {
		const relay = makeRelay()
		for (const ed25519 of [{ toString: 1, valueOf: 1 }, [{ toString: 1, valueOf: 1 }], 7, null]) {
			const body = { ...bundleOf("ana", 1), publicKeys: { x25519: "", ed25519 } }
			expect(relay.send(ana, "PUT", "/v1/me/keys", body)).toMatchObject({
				status: 422,
				body: { error: "rejected", problem: "bad-bundle" },
			})
		}
	})

	test("a bundle signed by another key is 422 bad-bundle", () => {
		const relay = makeRelay()
		const other = { ...bundleOf("ana", 1), signature: bundleOf("ben", 1).signature }
		expect(relay.send(ana, "PUT", "/v1/me/keys", other)).toMatchObject({
			status: 422,
			body: { error: "rejected", problem: "bad-bundle" },
		})
	})

	test("a bundle for another account is 422 bad-bundle", () => {
		const relay = makeRelay()
		expect(relay.send(person("ben").id, "PUT", "/v1/me/keys", bundleOf("ana", 1))).toMatchObject({
			status: 422,
			body: { problem: "bad-bundle" },
		})
	})

	test("a body that is not a bundle, or has no Ed25519 key, is 422 bad-bundle", () => {
		const relay = makeRelay()
		expect(relay.send(ana, "PUT", "/v1/me/keys", "nope").status).toBe(422)
		expect(relay.send(ana, "PUT", "/v1/me/keys", { version: 1 }).status).toBe(422)
	})

	test("a bundle with a field beyond its seven is 422 bad-bundle, and is not stored", () => {
		const relay = makeRelay()
		expect(
			relay.send(ana, "PUT", "/v1/me/keys", { ...bundleOf("ana", 1), extra: "x" }),
		).toMatchObject({ status: 422, body: { error: "rejected", problem: "bad-bundle" } })
		expect(relay.send(ana, "GET", "/v1/me").body).toMatchObject({ generation: null })
	})

	test("a float in an extra field is 422 bad-bundle and never throws", () => {
		const relay = makeRelay()
		const body = { ...bundleOf("ana", 1), extra: 1.5 }
		expect(() => relay.send(ana, "PUT", "/v1/me/keys", body)).not.toThrow()
		expect(relay.send(ana, "PUT", "/v1/me/keys", body).status).toBe(422)
	})

	test("wraps holding a float or a lone surrogate is 422 bad-bundle, not a throw", () => {
		const relay = makeRelay()
		for (const wraps of [[1.5], ["\ud800"]]) {
			const body = { ...bundleOf("ana", 1), wraps }
			expect(() => relay.send(ana, "PUT", "/v1/me/keys", body)).not.toThrow()
			expect(relay.send(ana, "PUT", "/v1/me/keys", body)).toMatchObject({
				status: 422,
				body: { problem: "bad-bundle" },
			})
		}
	})

	test("wraps nested 10,000 levels deep is refused with 422 or 413, not a throw", () => {
		const relay = makeRelay()
		let deep: unknown = []
		for (let level = 0; level < 10_000; level += 1) deep = [deep]
		const body = { ...bundleOf("ana", 1), wraps: deep }
		let status = 0
		expect(() => {
			status = relay.send(ana, "PUT", "/v1/me/keys", body).status
		}).not.toThrow()
		expect([422, 413]).toContain(status)
	})

	test("the stored bundle has exactly its seven fields, and publicKeys exactly two", () => {
		const relay = makeRelay()
		relay.send(ana, "PUT", "/v1/me/keys", bundleOf("ana", 1))
		const keys = (relay.send(ana, "GET", "/v1/me").body as { keys: Record<string, unknown> }).keys
		expect(Object.keys(keys).sort()).toEqual(
			[
				"accountId",
				"encryptedIdentity",
				"publicKeys",
				"signature",
				"suite",
				"version",
				"wraps",
			].sort(),
		)
		expect(Object.keys(keys["publicKeys"] as object).sort()).toEqual(["ed25519", "x25519"])
	})

	test("a bundle over 65,536 characters of JSON is 413 too-large", () => {
		const relay = makeRelay()
		const big = bundleOf("ana", 1, "aa".repeat(40_000))
		expect(relay.send(ana, "PUT", "/v1/me/keys", big)).toMatchObject({
			status: 413,
			body: { error: "too-large" },
		})
	})
})
