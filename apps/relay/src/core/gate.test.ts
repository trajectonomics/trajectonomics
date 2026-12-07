import { describe, expect, test } from "bun:test"
import {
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

describe("the gate: Sync-Generation and who is admitted", () => {
	test("an error about a space that exists carries Sync-Generation, but an unknown space does not", () => {
		const relay = makeRelay()
		openTeam(relay)
		expect(spaceCall(relay, "eve", "POST", "pull", { cursor: 0, limit: 5 }).headers).toEqual({
			"Sync-Generation": generationOf(relay),
		})
		const unknown = `/v1/spaces/${"ee".repeat(16)}/pull`
		expect(relay.send(person("eve").id, "POST", unknown, { cursor: 0, limit: 1 })).toMatchObject({
			status: 404,
			headers: {},
		})
	})

	test("a former member's 403 carries Sync-Generation too", () => {
		const relay = makeRelay()
		const team = openTeam(relay)
		append(relay, "ana", buildLog([remove("ana", "ben", 2)], team).at(-1) as Built)
		expect(spaceCall(relay, "ben", "POST", "pull", { cursor: 0, limit: 5 })).toMatchObject({
			status: 403,
			headers: { "Sync-Generation": generationOf(relay) },
		})
	})

	test("a deleted space's answers carry no Sync-Generation", () => {
		const relay = makeRelay()
		const team = openTeam(relay)
		const notice = noticeOf("ana", team.at(-1) as Built)
		relay.send(person("ana").id, "DELETE", `/v1/spaces/${SPACE_ID}`, { notice })
		expect(spaceCall(relay, "cy", "POST", "pull", { cursor: 0, limit: 5 }).headers).toEqual({})
	})
})
