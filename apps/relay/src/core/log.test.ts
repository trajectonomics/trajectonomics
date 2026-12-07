import { describe, expect, test } from "bun:test"
import {
	add,
	append,
	buildLog,
	forged,
	keyChange,
	leave,
	makeRelay,
	openTeam,
	planOf,
	remove,
	SPACE_ID,
	type Step,
	setRole,
	transfer,
} from "./test-support"

const next = (log: ReturnType<typeof openTeam>, step: Step) => buildLog([step], log)

describe("POST /v1/spaces/{id}/log", () => {
	test("a member adds a writer: 200, the new member's effect, and the log effect", () => {
		const relay = makeRelay()
		const team = openTeam(relay)
		const built = next(team, add("ana", "dee", "writer")).at(-1)
		if (built === undefined) throw new Error("no entry")
		const reply = append(relay, "ana", built)
		expect(reply.status).toBe(200)
		expect(reply.body).toEqual({ n: 3, head: expect.stringMatching(/^[0-9a-f]{64}$/) as never })
		expect(reply.effects).toEqual([
			{ kind: "membership", account_id: "acc-dee", space_id: SPACE_ID, role: "writer" },
			{ kind: "log", space_id: SPACE_ID, n: 3 },
		])
		expect(relay.storage.account("acc-dee").spaces()).toEqual([
			{ space_id: SPACE_ID, role: "writer" },
		])
	})

	test("an entry whose prev_hash is not the head is 409 not-head, with the head", () => {
		const relay = makeRelay()
		const team = openTeam(relay)
		const stale = buildLog([add("ana", "dee", "writer")], team.slice(0, 1)).at(-1)
		if (stale === undefined) throw new Error("no entry")
		expect(append(relay, "ana", stale)).toMatchObject({
			status: 409,
			body: { error: "not-head", n: 2, head: expect.stringMatching(/^[0-9a-f]{64}$/) as never },
		})
	})

	test("a member may append an entry another member signed: the replay decides, so a valid one is 200", () => {
		const relay = makeRelay()
		const team = openTeam(relay)
		const built = next(team, add("ana", "dee", "writer")).at(-1)
		if (built === undefined) throw new Error("no entry")
		expect(append(relay, "ben", built)).toMatchObject({ status: 200, body: { n: 3 } })
		expect(relay.storage.account("acc-dee").spaces()).toEqual([
			{ space_id: SPACE_ID, role: "writer" },
		])
	})

	test("a member's append of another member's forged entry is the replay's verdict, not a 403", () => {
		const relay = makeRelay()
		const team = openTeam(relay)
		const built = next(team, add("ana", "dee", "writer")).at(-1)
		if (built === undefined) throw new Error("no entry")
		const forgedEntry = forged(built, "ben")
		expect(append(relay, "ben", forgedEntry)).toMatchObject({
			status: 422,
			body: { error: "rejected" },
		})
	})

	test("a writer's add is 422 with the replay problem", () => {
		const relay = makeRelay()
		const team = openTeam(relay)
		const built = next(team, add("ben", "dee", "writer")).at(-1)
		if (built === undefined) throw new Error("no entry")
		expect(append(relay, "ben", built)).toMatchObject({
			status: 422,
			body: { error: "rejected", problem: "forbidden" },
		})
	})

	test("a stranger is 404, and a former member is 403", () => {
		const relay = makeRelay()
		const team = openTeam(relay)
		const removed = next(team, remove("ana", "ben", 2)).at(-1)
		if (removed === undefined) throw new Error("no entry")
		const stranger = next(team, leave("eve", 1)).at(-1)
		if (stranger === undefined) throw new Error("no entry")
		expect(append(relay, "eve", stranger)).toMatchObject({ status: 404 })
		expect(append(relay, "ana", removed).status).toBe(200)
		const former = buildLog([leave("ben", 2)], buildLog([remove("ana", "ben", 2)], team)).at(-1)
		if (former === undefined) throw new Error("no entry")
		expect(append(relay, "ben", former)).toMatchObject({ status: 403 })
	})

	test("a lapsed owner refuses add and a promotion, and takes remove through", () => {
		const relay = makeRelay()
		const team = openTeam(relay)
		relay.setPlan(planOf(false))
		const added = buildLog([add("ana", "dee", "writer")], team).at(-1)
		if (added === undefined) throw new Error("no entry")
		expect(append(relay, "ana", added)).toMatchObject({ status: 402, body: { error: "lapsed" } })
		const removed = buildLog([remove("ana", "ben", 2)], team)
		expect(append(relay, "ana", removed.at(-1) as never).status).toBe(200)
		const promoted = buildLog([setRole("ana", "cy", "writer", 2)], removed).at(-1)
		if (promoted === undefined) throw new Error("no entry")
		expect(append(relay, "ana", promoted)).toMatchObject({ status: 402 })
	})

	test("a lapsed owner may demote a member, but not promote one", () => {
		const relay = makeRelay()
		const team = openTeam(relay)
		relay.setPlan(planOf(false))
		const demoted = buildLog([setRole("ana", "ben", "reader", 2)], team).at(-1)
		if (demoted === undefined) throw new Error("no entry")
		expect(append(relay, "ana", demoted).status).toBe(200)
		const promoted = buildLog(
			[setRole("ana", "cy", "writer", 3)],
			buildLog([setRole("ana", "ben", "reader", 2)], team),
		).at(-1)
		if (promoted === undefined) throw new Error("no entry")
		expect(append(relay, "ana", promoted)).toMatchObject({ status: 402 })
	})

	test("a lapsed owner still takes a key change through", () => {
		const relay = makeRelay()
		const team = openTeam(relay)
		relay.setPlan(planOf(false))
		const changed = buildLog([keyChange("ana", "ben", "ben-new", 1)], team).at(-1)
		if (changed === undefined) throw new Error("no entry")
		expect(append(relay, "ana", changed).status).toBe(200)
	})

	test("a transfer to an account no plan covers is 402, and to a covered one is accepted", () => {
		const relay = makeRelay()
		const team = openTeam(relay)
		relay.setPlan({ statusOf: (id) => ({ covered: id !== "acc-ben", sizeCap: null }) })
		const refused = buildLog([transfer("ana", "ben", 1)], team).at(-1)
		if (refused === undefined) throw new Error("no entry")
		expect(append(relay, "ana", refused)).toMatchObject({ status: 402 })
		const accepted = buildLog([transfer("ana", "cy", 1)], team).at(-1)
		if (accepted === undefined) throw new Error("no entry")
		expect(append(relay, "ana", accepted).status).toBe(200)
	})
})
