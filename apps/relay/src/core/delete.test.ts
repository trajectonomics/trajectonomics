import { describe, expect, test } from "bun:test"
import { maintain } from "./maintain"
import { DEFAULT_CONFIG } from "./request"
import {
	add,
	append,
	appendBody,
	type Built,
	buildLog,
	changeOf,
	genesis,
	headBytes,
	makeRelay,
	noticeOf,
	openTeam,
	person,
	pull,
	push,
	SPACE_ID,
	spaceCall,
} from "./test-support"

const DAY = 86_400_000
const last = (log: Built[]): Built => log.at(-1) as Built

/** The owner deletes a space at its head. Returns the head the notice names. */
function deleted(relay: ReturnType<typeof makeRelay>): Built[] {
	const team = openTeam(relay)
	const notice = noticeOf("ana", last(team))
	expect(
		relay.send(person("ana").id, "DELETE", `/v1/spaces/${SPACE_ID}`, { notice }),
	).toMatchObject({
		status: 200,
	})
	return team
}

describe("DELETE /v1/spaces/{id}", () => {
	test("the owner's notice deletes the space: every call after is 410 with the notice", () => {
		const relay = makeRelay()
		const team = deleted(relay)
		const notice = noticeOf("ana", last(team))
		const pulled = pull(relay, "cy", 0)
		expect(pulled).toMatchObject({
			status: 410,
			body: { error: "gone", reason: "deleted", notice },
		})
		expect(pulled.headers).toEqual({})
		expect(
			push(relay, "ben", [
				changeOf({ by: "ben", record: "r1", baseSeq: 0, epoch: 1, logHead: headBytes(last(team)) }),
			]),
		).toMatchObject({ status: 410, body: { notice } })
		expect(append(relay, "ana", last(buildLog([add("ana", "dee", "writer")], team)))).toMatchObject(
			{ status: 410 },
		)
	})

	test("the log of a deleted space answers 200 with its notice, its entries, and no envelopes", () => {
		const relay = makeRelay()
		const team = deleted(relay)
		const read = spaceCall(relay, "cy", "GET", "log")
		expect(read.status).toBe(200)
		expect(read.body).toMatchObject({
			entries: team.map((built) => ({ n: built.entry.n })),
			envelopes: [],
			more: false,
			notice: noticeOf("ana", last(team)),
		})
	})

	test("a notice over a head the log has since passed is 422 stale-head", () => {
		const relay = makeRelay()
		const team = openTeam(relay)
		const stale = noticeOf("ana", team[1] as Built)
		expect(
			relay.send(person("ana").id, "DELETE", `/v1/spaces/${SPACE_ID}`, { notice: stale }),
		).toMatchObject({
			status: 422,
			body: { error: "rejected", problem: "stale-head" },
		})
	})

	test("a notice signed by someone other than the owner is 422 bad-signature, and a non-owner is 403", () => {
		const relay = makeRelay()
		const team = openTeam(relay)
		const forged = noticeOf("ben", last(team))
		expect(
			relay.send(person("ana").id, "DELETE", `/v1/spaces/${SPACE_ID}`, { notice: forged }),
		).toMatchObject({
			status: 422,
			body: { problem: "bad-signature" },
		})
		const notice = noticeOf("ana", last(team))
		expect(
			relay.send(person("ben").id, "DELETE", `/v1/spaces/${SPACE_ID}`, { notice }),
		).toMatchObject({
			status: 403,
		})
	})

	test("an admin may not delete, even with the owner's valid notice: 403", () => {
		const relay = makeRelay()
		const team = buildLog([add("ana", "adm", "admin")], openTeam(relay))
		append(relay, "ana", last(team))
		const notice = noticeOf("ana", last(team))
		expect(
			relay.send(person("adm").id, "DELETE", `/v1/spaces/${SPACE_ID}`, { notice }),
		).toMatchObject({ status: 403 })
		expect(relay.storage.space(SPACE_ID).tombstone()).toBeUndefined()
	})

	test("a year later maintenance drops the log, and the log answers 410 with its reason", () => {
		const relay = makeRelay()
		deleted(relay)
		maintain(relay.storage, relay.clock.now + 366 * DAY, DEFAULT_CONFIG)
		expect(spaceCall(relay, "cy", "GET", "log")).toMatchObject({
			status: 410,
			body: { error: "gone", reason: "deleted" },
		})
	})

	test("the same id can never be created again", () => {
		const relay = makeRelay()
		deleted(relay)
		const [genesisEntry] = buildLog([genesis("ana")])
		expect(
			relay.send(person("ana").id, "POST", "/v1/spaces", appendBody(genesisEntry as Built)),
		).toMatchObject({ status: 409, body: { error: "space-exists" } })
	})

	test("a lapsed tombstone answers every call 410 with reason lapsed, and a stranger still gets 404", () => {
		const relay = makeRelay()
		const team = openTeam(relay)
		relay.storage.space(SPACE_ID).deleteSpace({ kind: "lapsed", at: relay.clock.now })
		expect(pull(relay, "cy", 0)).toMatchObject({ status: 410, body: { reason: "lapsed" } })
		expect(spaceCall(relay, "cy", "GET", "log")).toMatchObject({
			status: 410,
			body: { reason: "lapsed" },
		})
		expect(spaceCall(relay, "eve", "GET", "log").status).toBe(404)
		expect(team.length).toBe(3)
	})
})
