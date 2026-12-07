import { describe, expect, test } from "bun:test"
import { maintain } from "./maintain"
import { DEFAULT_CONFIG } from "./request"
import {
	type Built,
	changeOf,
	headBytes,
	makeRelay,
	openTeam,
	person,
	push,
	SPACE_ID,
	spaceCall,
} from "./test-support"

const DAY = 86_400_000
const headOf = (team: Built[]): Uint8Array => headBytes(team.at(-1) as Built)

/** Ben writes `r1` three times: the first two versions are in history. */
function threeVersions(relay: ReturnType<typeof makeRelay>) {
	const team = openTeam(relay)
	push(relay, "ben", [
		changeOf({ by: "ben", record: "r1", baseSeq: 0, epoch: 1, logHead: headOf(team) }),
	])
	push(relay, "ben", [
		changeOf({ by: "ben", record: "r1", baseSeq: 1, epoch: 1, logHead: headOf(team) }),
	])
	push(relay, "ben", [
		changeOf({ by: "ben", record: "r1", baseSeq: 2, epoch: 1, logHead: headOf(team) }),
	])
}

describe("POST /v1/spaces/{id}/history", () => {
	test("an owner or admin gets the replaced changes after since, with received and replaced times", () => {
		const relay = makeRelay()
		threeVersions(relay)
		const reply = spaceCall(relay, "ana", "POST", "history", { since: 0, cursor: 0 })
		expect(reply.status).toBe(200)
		expect(reply.body).toMatchObject({
			more: false,
			cursor: 2,
			changes: [
				{ seq: 1, received_at: relay.clock.now, replaced_at: relay.clock.now },
				{ seq: 2, received_at: relay.clock.now, replaced_at: relay.clock.now },
			],
		})
	})

	test("the cursor pages the history, by the last history id", () => {
		const relay = makeRelay()
		threeVersions(relay)
		const after = spaceCall(relay, "ana", "POST", "history", { since: 0, cursor: 1 })
		expect(after.body).toMatchObject({ cursor: 2, changes: [{ seq: 2 }] })
		const none = spaceCall(relay, "ana", "POST", "history", { since: 0, cursor: 2 })
		expect(none.body).toEqual({ changes: [], cursor: 2, more: false })
	})

	test("a writer or reader is 403, and a body that is not exactly since and cursor is 400", () => {
		const relay = makeRelay()
		threeVersions(relay)
		expect(spaceCall(relay, "ben", "POST", "history", { since: 0, cursor: 0 }).status).toBe(403)
		expect(spaceCall(relay, "cy", "POST", "history", { since: 0, cursor: 0 }).status).toBe(403)
		expect(spaceCall(relay, "ana", "POST", "history", { since: -1, cursor: 0 }).status).toBe(400)
		expect(spaceCall(relay, "ana", "POST", "history", { since: 0 }).status).toBe(400)
		expect(spaceCall(relay, "ana", "POST", "history", { since: 0, cursor: 0, x: 1 }).status).toBe(
			400,
		)
	})

	test("maintenance drops history older than historyDays, and the space's bytes drop with it", () => {
		const relay = makeRelay()
		threeVersions(relay)
		const before = relay.storage.space(SPACE_ID).meta()?.bytes ?? 0
		expect(before).toBe(64 * 3)
		maintain(
			relay.storage,
			relay.clock.now + (DEFAULT_CONFIG.historyDays - 1) * DAY,
			DEFAULT_CONFIG,
		)
		expect(relay.storage.space(SPACE_ID).history(-1, 0, 10).length).toBe(2)
		maintain(
			relay.storage,
			relay.clock.now + (DEFAULT_CONFIG.historyDays + 1) * DAY,
			DEFAULT_CONFIG,
		)
		expect(relay.storage.space(SPACE_ID).history(-1, 0, 10)).toEqual([])
		expect(relay.storage.space(SPACE_ID).meta()?.bytes).toBe(64)
	})

	test("a stranger gets 404 for a space's history", () => {
		const relay = makeRelay()
		threeVersions(relay)
		expect(
			relay.send(person("eve").id, "POST", `/v1/spaces/${SPACE_ID}/history`, {
				since: 0,
				cursor: 0,
			}),
		).toMatchObject({ status: 404 })
	})
})
