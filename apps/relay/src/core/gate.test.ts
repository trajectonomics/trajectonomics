import { describe, expect, test } from "bun:test"
import {
	add,
	append,
	type Built,
	buildLog,
	makeRelay,
	noticeOf,
	openTeam,
	person,
	remove,
	SPACE_ID,
	spaceCall,
} from "./test-support"

const generationOf = (relay: ReturnType<typeof makeRelay>): string => {
	const generation = relay.storage.space(SPACE_ID).meta()?.generation
	if (generation === undefined) throw new Error("no space")
	return generation
}

const last = (log: Built[]): Built => log.at(-1) as Built

describe("the gate: Sync-Generation and who is admitted", () => {
	test("a member's 403 carries Sync-Generation, but a stranger's 404 on a real space is as bare as an unknown id's", () => {
		const relay = makeRelay()
		openTeam(relay)
		expect(spaceCall(relay, "cy", "POST", "push", { changes: [] })).toMatchObject({
			status: 403,
			headers: { "Sync-Generation": generationOf(relay) },
		})
		const stranger = spaceCall(relay, "eve", "POST", "pull", { cursor: 0, limit: 5 })
		const unknown = `/v1/spaces/${"ee".repeat(16)}/pull`
		const absent = relay.send(person("eve").id, "POST", unknown, { cursor: 0, limit: 1 })
		expect(stranger).toMatchObject({ status: 404, headers: {} })
		expect(stranger.headers).toEqual(absent.headers)
	})

	test("a former member's 403 carries Sync-Generation too", () => {
		const relay = makeRelay()
		const team = openTeam(relay)
		append(relay, "ana", last(buildLog([remove("ana", "ben", 2)], team)))
		expect(spaceCall(relay, "ben", "POST", "pull", { cursor: 0, limit: 5 })).toMatchObject({
			status: 403,
			headers: { "Sync-Generation": generationOf(relay) },
		})
	})

	test("an emergency member may not open the live socket: 403", () => {
		const relay = makeRelay()
		const team = openTeam(relay)
		append(relay, "ana", last(buildLog([add("ana", "dee", "emergency")], team)))
		expect(spaceCall(relay, "dee", "GET", "live")).toMatchObject({ status: 403 })
	})

	test("a deleted space's answers carry no Sync-Generation", () => {
		const relay = makeRelay()
		const team = openTeam(relay)
		const notice = noticeOf("ana", last(team))
		relay.send(person("ana").id, "DELETE", `/v1/spaces/${SPACE_ID}`, { notice })
		expect(spaceCall(relay, "cy", "POST", "pull", { cursor: 0, limit: 5 }).headers).toEqual({})
	})
})
