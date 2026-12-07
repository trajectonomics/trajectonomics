import { describe, expect, test } from "bun:test"
import { causeChecker } from "./cause"
import {
	add,
	append,
	type Built,
	buildLog,
	changeOf,
	headBytes,
	keyChange,
	makeRelay,
	openTeam,
	pull,
	push,
	type Relay,
	remove,
} from "./test-support"

const headOf = (log: Built[]): Uint8Array => headBytes(log.at(-1) as Built)
const last = (log: Built[]): Built => log.at(-1) as Built

/** The owner's team plus a writer `dee`; ben has written `r1` at the head, then the owner removed ben. */
function afterRemoval(relay: Relay): { log: Built[]; cause: number } {
	const team = buildLog([add("ana", "dee", "writer")], openTeam(relay))
	append(relay, "ana", last(team))
	push(relay, "ben", [
		changeOf({ by: "ben", record: "r1", baseSeq: 0, epoch: 1, logHead: headOf(team) }),
	])
	const log = buildLog([remove("ana", "ben", 2)], team)
	append(relay, "ana", last(log))
	return { log, cause: last(log).entry.n }
}

describe("a cause: a re-sign after a removal, a key change, or a restore", () => {
	test("a 500-change re-sign batch over a 20-entry log is accepted", () => {
		const relay = makeRelay()
		const team = openTeam(relay)
		const grown = buildLog(
			Array.from({ length: 16 }, (_, index) => add("ana", `p${index}`, "reader")),
			team,
		)
		for (const built of grown.slice(team.length)) append(relay, "ana", built)
		const pushed = Array.from({ length: 500 }, (_, index) =>
			changeOf({ by: "ben", record: `r${index}`, baseSeq: 0, epoch: 1, logHead: headOf(grown) }),
		)
		expect(push(relay, "ben", pushed).status).toBe(200)
		const removed = buildLog([remove("ana", "ben", 2)], grown)
		append(relay, "ana", last(removed))
		const cause = last(removed).entry.n
		const resigns = Array.from({ length: 500 }, (_, index) =>
			changeOf({
				by: "ana",
				record: `r${index}`,
				baseSeq: index + 1,
				epoch: 2,
				logHead: headOf(removed),
				cause,
			}),
		)
		expect(push(relay, "ana", resigns)).toMatchObject({ status: 200 })
	}, 30_000)

	test("a batch replays the log once per distinct claim, not once per change", () => {
		let replays = 0
		const passes = causeChecker([], () => {
			replays += 1
			return true
		})
		const claim = { cause: 7, pusher: "ana", previousAuthor: "ben", previousHeadN: 3, newHeadN: 7 }
		for (let index = 0; index < 500; index += 1) passes(claim)
		expect(replays).toBe(1)
		passes({ ...claim, previousHeadN: 4 })
		passes({ ...claim, cause: "restore" })
		expect(replays).toBe(3)
	})

	test("the owner's re-sign of a removed writer's record is accepted, under the removal's entry number", () => {
		const relay = makeRelay()
		const { log, cause } = afterRemoval(relay)
		const reply = push(relay, "ana", [
			changeOf({ by: "ana", record: "r1", baseSeq: 1, epoch: 2, logHead: headOf(log), cause }),
		])
		expect(reply).toMatchObject({ status: 200, body: { seqs: [2] } })
		expect(pull(relay, "cy", 0).body).toMatchObject({
			changes: [{ seq: 2, author: "acc-ana", cause }],
		})
	})

	test("the same claim made by a writer is 422 cause-refused, since only an administrator may re-sign", () => {
		const relay = makeRelay()
		const { log, cause } = afterRemoval(relay)
		expect(
			push(relay, "dee", [
				changeOf({ by: "dee", record: "r1", baseSeq: 1, epoch: 2, logHead: headOf(log), cause }),
			]),
		).toMatchObject({ status: 422, body: { problem: "cause-refused", index: 0 } })
	})

	test("a numeric cause on a record with no previous change is 422 cause-refused", () => {
		const relay = makeRelay()
		const { log, cause } = afterRemoval(relay)
		expect(
			push(relay, "ana", [
				changeOf({ by: "ana", record: "fresh", baseSeq: 0, epoch: 2, logHead: headOf(log), cause }),
			]),
		).toMatchObject({ status: 422, body: { problem: "cause-refused" } })
	})

	test("a restore by a writer is 422, and a restore by the owner is accepted", () => {
		const relay = makeRelay()
		const { log } = afterRemoval(relay)
		expect(
			push(relay, "dee", [
				changeOf({
					by: "dee",
					record: "r1",
					baseSeq: 1,
					epoch: 2,
					logHead: headOf(log),
					cause: "restore",
				}),
			]),
		).toMatchObject({ status: 422, body: { problem: "cause-refused" } })
		expect(
			push(relay, "ana", [
				changeOf({
					by: "ana",
					record: "r1",
					baseSeq: 1,
					epoch: 2,
					logHead: headOf(log),
					cause: "restore",
				}),
			]),
		).toMatchObject({ status: 200, body: { seqs: [2] } })
	})

	test("a claim that names a head the log lacks is refused, as a cause that does not bracket", () => {
		const relay = makeRelay()
		const { log, cause } = afterRemoval(relay)
		expect(
			push(relay, "ana", [
				changeOf({
					by: "ana",
					record: "r1",
					baseSeq: 1,
					epoch: 2,
					logHead: headOf(log),
					cause: cause + 5,
				}),
			]),
		).toMatchObject({ status: 422, body: { problem: "cause-refused" } })
	})

	test("a member's re-sign after its own key change is accepted when the key really changed", () => {
		const relay = makeRelay()
		const team = openTeam(relay)
		push(relay, "ben", [
			changeOf({ by: "ben", record: "r1", baseSeq: 0, epoch: 1, logHead: headOf(team) }),
		])
		const changed = buildLog([keyChange("ana", "ben", "ben2", 1)], team)
		append(relay, "ana", last(changed))
		const resigned = changeOf({
			by: "ben",
			signer: "ben2",
			record: "r1",
			baseSeq: 1,
			epoch: 1,
			logHead: headOf(changed),
			cause: last(changed).entry.n,
		})
		expect(push(relay, "ben", [resigned])).toMatchObject({ status: 200, body: { seqs: [2] } })
	})

	test("a key change that writes the same keys back opens no exemption", () => {
		const relay = makeRelay()
		const team = openTeam(relay)
		push(relay, "ben", [
			changeOf({ by: "ben", record: "r1", baseSeq: 0, epoch: 1, logHead: headOf(team) }),
		])
		const same = buildLog([keyChange("ana", "ben", "ben", 1)], team)
		append(relay, "ana", last(same))
		const resigned = changeOf({
			by: "ben",
			record: "r1",
			baseSeq: 1,
			epoch: 1,
			logHead: headOf(same),
			cause: last(same).entry.n,
		})
		expect(push(relay, "ben", [resigned])).toMatchObject({
			status: 422,
			body: { problem: "cause-refused" },
		})
	})
})
