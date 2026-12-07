import { describe, expect, test } from "bun:test"
import { replayLog } from "@trajectonomics/sync-core"
import {
	add,
	append,
	type Built,
	buildLog,
	leave,
	makeRelay,
	openTeam,
	remove,
	rotate,
	SPACE_ID,
	spaceCall,
} from "./test-support"

const last = (log: Built[]): Built => log.at(-1) as Built

describe("GET /v1/spaces/{id}/log", () => {
	test("an entry that seals to a non-member stores no envelope for them, so a re-add gets only its own", () => {
		const relay = makeRelay()
		const team = openTeam(relay)
		const added = buildLog([add("ana", "dee", "writer", 1, { to: ["dee"] })], team)
		append(relay, "ana", last(added))
		const removed = buildLog([remove("ana", "dee", 2)], added)
		append(relay, "ana", last(removed))
		const rotated = buildLog([{ ...rotate("ana", 3), to: ["ana", "dee"] }], removed)
		expect(append(relay, "ana", last(rotated)).status).toBe(200)
		expect(relay.storage.space(SPACE_ID).envelopesOf("acc-dee", 0, 10)).toEqual([])
		const readded = buildLog(
			[add("ana", "dee", "reader", 4, { history: "from-now", to: ["dee"] })],
			rotated,
		)
		expect(append(relay, "ana", last(readded)).status).toBe(200)
		expect(spaceCall(relay, "dee", "GET", "log").body).toMatchObject({
			envelopes: [{ n: 6, recipient: "acc-dee", epoch: 4 }],
		})
		expect(
			(spaceCall(relay, "dee", "GET", "log").body as { envelopes: unknown[] }).envelopes,
		).toHaveLength(1)
	})

	test("a former member gets no envelopes, even one the store holds for them", () => {
		const relay = makeRelay()
		const team = openTeam(relay)
		const added = buildLog([add("ana", "dee", "writer", 1, { to: ["dee"] })], team)
		append(relay, "ana", last(added))
		const removed = buildLog([remove("ana", "dee", 2)], added)
		append(relay, "ana", last(removed))
		const rotated = buildLog([{ ...rotate("ana", 3), to: ["ana", "dee"] }], removed)
		const built = last(rotated)
		const replay = replayLog(
			rotated.map((step) => step.entry),
			{ spaceId: SPACE_ID },
		)
		if (!replay.ok) throw new Error(replay.problem)
		relay.storage.space(SPACE_ID).appendLog(built.entry, built.envelopes, replay.state)
		expect(relay.storage.space(SPACE_ID).envelopesOf("acc-dee", 0, 10)).toHaveLength(1)
		expect(spaceCall(relay, "dee", "GET", "log")).toMatchObject({
			status: 200,
			body: { envelopes: [] },
		})
	})

	test("an emergency member reads every entry with no envelopes, though envelopes are addressed to them", () => {
		const relay = makeRelay()
		const team = openTeam(relay)
		const held = buildLog([add("ana", "dee", "emergency", 1, { to: ["dee"] })], team)
		expect(append(relay, "ana", last(held)).status).toBe(200)
		expect(relay.storage.space(SPACE_ID).envelopesOf("acc-dee", 0, 10)).toHaveLength(1)
		expect(spaceCall(relay, "dee", "GET", "log")).toMatchObject({
			status: 200,
			body: { envelopes: [] },
		})
	})

	test("a removed member gets no envelopes, and a re-add from now gets only the new entry's", () => {
		const relay = makeRelay()
		const team = openTeam(relay)
		const added = buildLog([add("ana", "dee", "writer", 1, { to: ["dee"] })], team)
		append(relay, "ana", last(added))
		const removed = buildLog([remove("ana", "dee", 2)], added)
		append(relay, "ana", last(removed))
		expect(spaceCall(relay, "dee", "GET", "log").body).toMatchObject({ envelopes: [] })
		const readded = buildLog(
			[add("ana", "dee", "reader", 3, { history: "from-now", to: ["dee"] })],
			removed,
		)
		expect(append(relay, "ana", last(readded)).status).toBe(200)
		expect(spaceCall(relay, "dee", "GET", "log").body).toMatchObject({
			envelopes: [{ n: 5, recipient: "acc-dee", epoch: 3 }],
		})
	})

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
	}, 30_000)

	test("a removed member can still read the log, and a stranger is 404", () => {
		const relay = makeRelay()
		const team = openTeam(relay)
		const removed = buildLog([remove("ana", "ben", 2)], team)
		append(relay, "ana", removed.at(-1) as Built)
		expect(spaceCall(relay, "ben", "GET", "log").status).toBe(200)
		expect(spaceCall(relay, "eve", "GET", "log").status).toBe(404)
	})
})
