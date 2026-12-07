import { describe, expect, test } from "bun:test"
import {
	append,
	type Built,
	buildLog,
	changeOf,
	fixed,
	headBytes,
	makeRelay,
	openTeam,
	planOf,
	push,
	type Relay,
	remove,
} from "./test-support"

const headOf = (log: Built[]): Uint8Array => headBytes(log.at(-1) as Built)
const sixtyFour = (by: string, record: string, logHead: Uint8Array, baseSeq = 0) =>
	changeOf({ by, record, baseSeq, epoch: 1, logHead, ciphertext: fixed(record, 64) })

/** Ben writes `r1` and `r2`, 128 bytes in all, under a plan with `sizeCap`. */
function withTwoRecords(relay: Relay): Built[] {
	const team = openTeam(relay)
	push(relay, "ben", [sixtyFour("ben", "r1", headOf(team)), sixtyFour("ben", "r2", headOf(team))])
	return team
}

/** Ana's re-sign of `r1` (64 bytes), under the removal at the head of `removed`. */
function resignOf(removed: Built[]): Record<string, unknown> {
	return changeOf({
		by: "ana",
		record: "r1",
		baseSeq: 1,
		epoch: 2,
		logHead: headOf(removed),
		ciphertext: fixed("r1", 64),
		cause: removed.at(-1)?.entry.n ?? 0,
	})
}

describe("the size cap, and a lapsed plan", () => {
	test("a push past the cap is 413 space-full, and the bytes of a replaced change count too", () => {
		const relay = makeRelay({ plan: planOf(true, 150) })
		const team = withTwoRecords(relay)
		expect(push(relay, "ben", [sixtyFour("ben", "r3", headOf(team))])).toMatchObject({
			status: 413,
			body: { error: "space-full" },
		})
		expect(push(relay, "ben", [sixtyFour("ben", "r1", headOf(team), 1)])).toMatchObject({
			status: 413,
		})
	})

	test("under a lapsed plan a push is 402 lapsed, even within the cap", () => {
		const relay = makeRelay({ plan: planOf(true, 1000) })
		const team = openTeam(relay)
		relay.setPlan(planOf(false, 1000))
		expect(push(relay, "ben", [sixtyFour("ben", "r1", headOf(team))])).toMatchObject({
			status: 402,
			body: { error: "lapsed" },
		})
	})

	test("a lapsed plan takes a re-sign past the cap, and refuses a restore", () => {
		const relay = makeRelay({ plan: planOf(true, 150) })
		const team = withTwoRecords(relay)
		const removed = buildLog([remove("ana", "ben", 2)], team)
		append(relay, "ana", removed.at(-1) as Built)
		relay.setPlan(planOf(false, 150))
		const cause = removed.at(-1)?.entry.n ?? 0
		const resign = changeOf({
			by: "ana",
			record: "r1",
			baseSeq: 1,
			epoch: 2,
			logHead: headOf(removed),
			ciphertext: fixed("r1", 64),
			cause,
		})
		expect(push(relay, "ana", [resign])).toMatchObject({ status: 200, body: { seqs: [3] } })
		const restore = changeOf({
			by: "ana",
			record: "r2",
			baseSeq: 2,
			epoch: 2,
			logHead: headOf(removed),
			cause: "restore",
		})
		expect(push(relay, "ana", [restore])).toMatchObject({ status: 402, body: { error: "lapsed" } })
	})

	test("a re-sign-only push into a space already over its cap is 200", () => {
		const relay = makeRelay({ plan: planOf(true, 150) })
		const team = withTwoRecords(relay)
		const removed = buildLog([remove("ana", "ben", 2)], team)
		append(relay, "ana", removed.at(-1) as Built)
		relay.setPlan(planOf(true, 100))
		expect(push(relay, "ana", [resignOf(removed)])).toMatchObject({
			status: 200,
			body: { seqs: [3] },
		})
	})

	test("under a lapsed plan with a size cap of 0, a re-sign is 200", () => {
		const relay = makeRelay({ plan: planOf(true, 150) })
		const team = withTwoRecords(relay)
		const removed = buildLog([remove("ana", "ben", 2)], team)
		append(relay, "ana", removed.at(-1) as Built)
		relay.setPlan(planOf(false, 0))
		expect(push(relay, "ana", [resignOf(removed)])).toMatchObject({
			status: 200,
			body: { seqs: [3] },
		})
	})

	test("a cap of null is no cap", () => {
		const relay = makeRelay({ plan: planOf(true, null) })
		const team = openTeam(relay)
		expect(push(relay, "ben", [sixtyFour("ben", "r1", headOf(team))]).status).toBe(200)
	})
})
