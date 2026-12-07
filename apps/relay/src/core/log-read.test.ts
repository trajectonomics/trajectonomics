import { describe, expect, test } from "bun:test"
import {
	append,
	type Built,
	buildLog,
	leave,
	makeRelay,
	openTeam,
	remove,
	SPACE_ID,
	spaceCall,
} from "./test-support"

describe("GET /v1/spaces/{id}/log", () => {
	test("a member reads every entry, and gets the envelopes addressed to it", () => {
		const relay = makeRelay()
		openTeam(relay)
		const owner = spaceCall(relay, "ana", "GET", "log")
		expect(owner.status).toBe(200)
		expect(owner.body).toMatchObject({ more: false, entries: [{ n: 0 }, { n: 1 }, { n: 2 }] })
		expect((owner.body as { envelopes: unknown[] }).envelopes.length).toBeGreaterThan(0)
		const reader = spaceCall(relay, "cy", "GET", "log")
		expect(reader.body).toMatchObject({ envelopes: [] })
	})

	test("after=n returns the entries past n, and a bad after is 400", () => {
		const relay = makeRelay()
		openTeam(relay)
		const tail = relay.send("acc-cy", "GET", `/v1/spaces/${SPACE_ID}/log`, undefined, {
			after: "1",
		})
		expect(tail.body).toMatchObject({ entries: [{ n: 2 }] })
		for (const after of ["abc", "-1", "1.5", ""]) {
			expect(
				relay.send("acc-cy", "GET", `/v1/spaces/${SPACE_ID}/log`, undefined, { after }),
			).toMatchObject({ status: 400, body: { error: "bad-request", field: "after" } })
		}
	})

	test("a page is at most 1,000 entries, and more says whether another follows", () => {
		const relay = makeRelay()
		const team = openTeam(relay)
		const long = buildLog(
			Array.from({ length: 1000 }, () => leave("ana", 1)),
			team,
		)
		const space = relay.storage.space(SPACE_ID)
		const state = space.meta()?.state
		if (state === undefined) throw new Error("no state")
		for (const built of long.slice(team.length))
			space.appendLog(built.entry, built.envelopes, state)
		const first = spaceCall(relay, "ana", "GET", "log")
		expect(first.body).toMatchObject({ more: true })
		expect((first.body as { entries: unknown[] }).entries.length).toBe(1000)
		const rest = relay.send("acc-ana", "GET", `/v1/spaces/${SPACE_ID}/log`, undefined, {
			after: "999",
		})
		expect(rest.body).toMatchObject({ more: false })
		expect((rest.body as { entries: unknown[] }).entries.length).toBe(1003 - 1000)
	})

	test("a removed member can still read the log, and a stranger is 404", () => {
		const relay = makeRelay()
		const team = openTeam(relay)
		const removed = buildLog([remove("ana", "ben", 2)], team)
		append(relay, "ana", removed.at(-1) as Built)
		expect(spaceCall(relay, "ben", "GET", "log").status).toBe(200)
		expect(spaceCall(relay, "eve", "GET", "log").status).toBe(404)
	})
})
