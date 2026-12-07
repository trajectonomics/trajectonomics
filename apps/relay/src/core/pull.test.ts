import { describe, expect, test } from "bun:test"
import { validatePullResponse } from "@trajectonomics/sync-core"
import {
	add,
	append,
	type Built,
	buildLog,
	changeOf,
	headBytes,
	makeRelay,
	openTeam,
	pull,
	push,
	spaceCall,
} from "./test-support"

const headOf = (team: Built[]): Uint8Array => headBytes(team.at(-1) as Built)

describe("POST /v1/spaces/{id}/pull", () => {
	test("pages follow the cursor and limit, and every page passes sync-core's pull validator", () => {
		const relay = makeRelay()
		const team = openTeam(relay)
		const changes = ["r1", "r2", "r3", "r4", "r5"].map((record) =>
			changeOf({ by: "ben", record, baseSeq: 0, epoch: 1, logHead: headOf(team) }),
		)
		push(relay, "ben", changes)
		const first = pull(relay, "cy", 0, 2)
		expect(validatePullResponse(first.body).ok).toBe(true)
		expect(first.body).toMatchObject({ cursor: 2, more: true, changes: [{ seq: 1 }, { seq: 2 }] })
		const second = pull(relay, "cy", 2, 2)
		expect(validatePullResponse(second.body).ok).toBe(true)
		expect(second.body).toMatchObject({ cursor: 4, more: true, changes: [{ seq: 3 }, { seq: 4 }] })
		const last = pull(relay, "cy", 4, 2)
		expect(validatePullResponse(last.body).ok).toBe(true)
		expect(last.body).toMatchObject({ cursor: 5, more: false, changes: [{ seq: 5 }] })
	})

	test("a page past the last change is empty and keeps the cursor", () => {
		const relay = makeRelay()
		openTeam(relay)
		expect(pull(relay, "cy", 7, 10).body).toEqual({ changes: [], cursor: 7, more: false })
	})

	test("a restore's cause round-trips, and a change without one has no cause field", () => {
		const relay = makeRelay()
		const team = openTeam(relay)
		push(relay, "ben", [
			changeOf({ by: "ben", record: "r1", baseSeq: 0, epoch: 1, logHead: headOf(team) }),
			changeOf({ by: "ben", record: "r2", baseSeq: 0, epoch: 1, logHead: headOf(team) }),
		])
		push(relay, "ana", [
			changeOf({
				by: "ana",
				record: "r1",
				baseSeq: 1,
				epoch: 1,
				logHead: headOf(team),
				cause: "restore",
			}),
		])
		const page = pull(relay, "cy", 0).body as { changes: Array<Record<string, unknown>> }
		expect(page.changes).toMatchObject([{ seq: 2 }, { seq: 3, cause: "restore" }])
		expect(page.changes[0]).not.toHaveProperty("cause")
	})

	test("an emergency member is 403 at the head, and a reader is 200", () => {
		const relay = makeRelay()
		const team = openTeam(relay)
		const emergency = buildLog([add("ana", "eve", "emergency")], team).at(-1) as Built
		expect(append(relay, "ana", emergency).status).toBe(200)
		expect(pull(relay, "eve", 0).status).toBe(403)
		expect(pull(relay, "cy", 0).status).toBe(200)
	})

	test("a limit below 1 or above 1,000 is 400", () => {
		const relay = makeRelay()
		openTeam(relay)
		expect(pull(relay, "cy", 0, 0)).toMatchObject({ status: 400, body: { field: "limit" } })
		expect(pull(relay, "cy", 0, 1001)).toMatchObject({ status: 400, body: { field: "limit" } })
	})

	test("a writer and a reader may both pull", () => {
		const relay = makeRelay()
		openTeam(relay)
		expect(spaceCall(relay, "ben", "POST", "pull", { cursor: 0, limit: 5 }).status).toBe(200)
		expect(spaceCall(relay, "cy", "POST", "pull", { cursor: 0, limit: 5 }).status).toBe(200)
	})
})
