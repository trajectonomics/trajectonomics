import { describe, expect, test } from "bun:test"
import {
	add,
	append,
	appendBody,
	buildLog,
	createSpace,
	forged,
	genesis,
	makeRelay,
	person,
	planOf,
	SPACE_ID,
} from "./test-support"

describe("POST /v1/spaces", () => {
	test("a genesis the caller wrote is 201 with the generation, and makes the owner a member", () => {
		const relay = makeRelay()
		const log = buildLog([genesis("ana")])
		const created = relay.send(person("ana").id, "POST", "/v1/spaces", appendBody(log[0] as never))
		expect(created.status).toBe(201)
		expect(created.body).toEqual({ generation: expect.stringMatching(/^[0-9a-f]{32}$/) as never })
		expect(created.headers["Sync-Generation"]).toBe(
			(created.body as { generation: string }).generation,
		)
		expect(created.effects).toEqual([
			{ kind: "membership", account_id: "acc-ana", space_id: SPACE_ID, role: "owner" },
		])
		expect(relay.storage.account("acc-ana").spaces()).toEqual([
			{ space_id: SPACE_ID, role: "owner" },
		])
	})

	test("a genesis that also seals to a non-member stores no envelope for them, so a later from-now add sees only its own", () => {
		const relay = makeRelay()
		const log = buildLog([{ ...genesis("ana"), to: ["ana", "dee"] }])
		const created = relay.send(person("ana").id, "POST", "/v1/spaces", appendBody(log[0] as never))
		expect(created.status).toBe(201)
		expect(relay.storage.space(SPACE_ID).envelopesOf("acc-dee", 0, 10)).toEqual([])
		const added = buildLog(
			[add("ana", "dee", "reader", 2, { history: "from-now", to: ["dee"] })],
			log,
		)
		expect(append(relay, "ana", added[1] as never).status).toBe(200)
		const read = relay.send("acc-dee", "GET", `/v1/spaces/${SPACE_ID}/log`)
		expect(
			(read.body as { envelopes: { n: number }[] }).envelopes.map((envelope) => envelope.n),
		).toEqual([1])
	})

	test("a genesis another account wrote is 403, and nothing is stored", () => {
		const relay = makeRelay()
		const log = buildLog([genesis("ana")])
		expect(
			relay.send(person("ben").id, "POST", "/v1/spaces", appendBody(log[0] as never)),
		).toMatchObject({
			status: 403,
		})
		expect(relay.storage.spaceIds()).toEqual([])
	})

	test("an id already in use is 409 space-exists", () => {
		const relay = makeRelay()
		createSpace(relay)
		const again = buildLog([genesis("ana")])
		expect(
			relay.send(person("ana").id, "POST", "/v1/spaces", appendBody(again[0] as never)),
		).toMatchObject({
			status: 409,
			body: { error: "space-exists" },
		})
	})

	test("a lapsed caller's plan is 402 lapsed", () => {
		const relay = makeRelay({ plan: planOf(false) })
		const log = buildLog([genesis("ana")])
		expect(relay.send(person("ana").id, "POST", "/v1/spaces", appendBody(log[0] as never))).toEqual(
			{
				status: 402,
				body: { error: "lapsed" },
				headers: {},
				effects: [],
			},
		)
	})

	test("envelopes that do not hash to the entry's envelopes_hash are 400", () => {
		const relay = makeRelay()
		const [built] = buildLog([genesis("ana")])
		if (built === undefined) throw new Error("no genesis")
		const body = { ...appendBody(built), envelopes: [] }
		expect(relay.send(person("ana").id, "POST", "/v1/spaces", body)).toMatchObject({
			status: 400,
			body: { error: "bad-request", code: "envelopes-mismatch", field: "envelopes" },
		})
	})

	test("a genesis signed by another key is 422 rejected, with bad-signature", () => {
		const relay = makeRelay()
		const [built] = buildLog([genesis("ana")])
		if (built === undefined) throw new Error("no genesis")
		expect(
			relay.send(person("ana").id, "POST", "/v1/spaces", appendBody(forged(built, "eve"))),
		).toMatchObject({ status: 422, body: { error: "rejected", problem: "bad-signature" } })
	})

	test("a log that is not a genesis is 422 rejected", () => {
		const relay = makeRelay()
		const log = buildLog([genesis("ana"), add("ana", "ben", "writer")])
		expect(
			relay.send(person("ana").id, "POST", "/v1/spaces", appendBody(log[1] as never)),
		).toMatchObject({ status: 422, body: { problem: "no-genesis" } })
	})

	test("a later entry goes to the log call, not to create", () => {
		const relay = makeRelay()
		const team = createSpace(relay)
		const next = buildLog([add("ana", "ben", "writer")], team).at(-1)
		if (next === undefined) throw new Error("no entry")
		expect(append(relay, "ana", next).status).toBe(200)
	})
})
