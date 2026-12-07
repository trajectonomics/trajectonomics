import { describe, expect, test } from "bun:test"
import {
	append,
	type Built,
	buildLog,
	bundleOf,
	changeOf,
	headBytes,
	makeRelay,
	openTeam,
	planOf,
	pull,
	push,
	remove,
	spaceCall,
} from "./test-support"

const headOf = (log: Built[]): Uint8Array => headBytes(log.at(-1) as Built)

describe("a lapsed plan: writing stops, taking access away and reading keep working", () => {
	test("a push is 402, while pull, history and the log still answer 200", () => {
		const relay = makeRelay({ plan: planOf(true) })
		const team = openTeam(relay)
		relay.setPlan(planOf(false))
		expect(
			push(relay, "ben", [
				changeOf({ by: "ben", record: "r1", baseSeq: 0, epoch: 1, logHead: headOf(team) }),
			]),
		).toMatchObject({ status: 402 })
		expect(pull(relay, "cy", 0).status).toBe(200)
		expect(spaceCall(relay, "ana", "POST", "history", { since: 0, cursor: 0 }).status).toBe(200)
		expect(spaceCall(relay, "cy", "GET", "log").status).toBe(200)
	})

	test("the keys route keeps working, since it is the caller's own account", () => {
		const relay = makeRelay({ plan: planOf(true) })
		openTeam(relay)
		relay.setPlan(planOf(false))
		expect(relay.send("acc-ana", "PUT", "/v1/me/keys", bundleOf("ana", 1)).status).toBe(200)
	})

	test("the owner may still delete the space, and a re-sign batch is still accepted", () => {
		const relay = makeRelay({ plan: planOf(true) })
		const team = openTeam(relay)
		push(relay, "ben", [
			changeOf({ by: "ben", record: "r1", baseSeq: 0, epoch: 1, logHead: headOf(team) }),
		])
		const removed = buildLog([remove("ana", "ben", 2)], team)
		append(relay, "ana", removed.at(-1) as Built)
		relay.setPlan(planOf(false))
		const resigned = push(relay, "ana", [
			changeOf({
				by: "ana",
				record: "r1",
				baseSeq: 1,
				epoch: 2,
				logHead: headOf(removed),
				cause: removed.at(-1)?.entry.n ?? 0,
			}),
		])
		expect(resigned).toMatchObject({ status: 200, body: { seqs: [2] } })
	})
})
