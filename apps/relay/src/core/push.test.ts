import { describe, expect, test } from "bun:test"
import {
	add,
	append,
	type Built,
	buildLog,
	changeOf,
	fixed,
	headBytes,
	makeRelay,
	openTeam,
	pull,
	push,
	remove,
	rotate,
	SPACE_ID,
} from "./test-support"

const head = (log: Built[]): Uint8Array => headBytes(log.at(-1) as Built)

describe("POST /v1/spaces/{id}/push", () => {
	test("changes get consecutive seqs, and the space moves on", () => {
		const relay = makeRelay()
		const team = openTeam(relay)
		const reply = push(relay, "ben", [
			changeOf({ by: "ben", record: "r1", baseSeq: 0, epoch: 1, logHead: head(team) }),
			changeOf({ by: "ben", record: "r2", baseSeq: 0, epoch: 1, logHead: head(team) }),
		])
		expect(reply.status).toBe(200)
		expect(reply.body).toEqual({ seqs: [1, 2] })
		expect(reply.effects).toEqual([{ kind: "moved", space_id: SPACE_ID, seq: 2 }])
	})

	test("a stale base_seq is 409 with every stale id, and writes nothing", () => {
		const relay = makeRelay()
		const team = openTeam(relay)
		push(relay, "ben", [
			changeOf({ by: "ben", record: "r1", baseSeq: 0, epoch: 1, logHead: head(team) }),
			changeOf({ by: "ben", record: "r2", baseSeq: 0, epoch: 1, logHead: head(team) }),
		])
		const both = [
			changeOf({ by: "ben", record: "r1", baseSeq: 0, epoch: 1, logHead: head(team) }),
			changeOf({ by: "ben", record: "r2", baseSeq: 0, epoch: 1, logHead: head(team) }),
		]
		const stale = push(relay, "ben", both)
		expect(stale).toMatchObject({ status: 409 })
		expect(stale.body).toEqual({
			stale: [both[0]?.["blind_id"], both[1]?.["blind_id"]],
		})
		expect(pull(relay, "cy", 0).body).toMatchObject({
			changes: [{ seq: 1 }, { seq: 2 }],
			cursor: 2,
		})
	})

	test("the same blind id twice in one batch is 400 duplicate-record", () => {
		const relay = makeRelay()
		const team = openTeam(relay)
		const one = changeOf({ by: "ben", record: "r1", baseSeq: 0, epoch: 1, logHead: head(team) })
		expect(push(relay, "ben", [one, one])).toMatchObject({
			status: 400,
			body: { error: "duplicate-record", blind_id: one["blind_id"] },
		})
	})

	test("a change in an epoch other than the current one is 422 wrong-epoch, after a rotate", () => {
		const relay = makeRelay()
		const team = openTeam(relay)
		const rotated = buildLog([rotate("ana", 2)], team)
		expect(append(relay, "ana", rotated.at(-1) as Built).status).toBe(200)
		const stale = changeOf({
			by: "ben",
			record: "r1",
			baseSeq: 0,
			epoch: 1,
			logHead: head(rotated),
		})
		expect(push(relay, "ben", [stale])).toMatchObject({
			status: 422,
			body: { problem: "wrong-epoch", index: 0 },
		})
	})

	test("a log head the space has never had is 422 unknown-head", () => {
		const relay = makeRelay()
		openTeam(relay)
		const change = changeOf({
			by: "ben",
			record: "r1",
			baseSeq: 0,
			epoch: 1,
			logHead: fixed("nope", 32),
		})
		expect(push(relay, "ben", [change])).toMatchObject({
			status: 422,
			body: { problem: "unknown-head", index: 0 },
		})
	})

	test("a signature by another key is 422 bad-signature, and so is one from another member", () => {
		const relay = makeRelay()
		const team = openTeam(relay)
		const eve = changeOf({
			by: "ben",
			signer: "eve",
			record: "r1",
			baseSeq: 0,
			epoch: 1,
			logHead: head(team),
		})
		expect(push(relay, "ben", [eve])).toMatchObject({
			status: 422,
			body: { problem: "bad-signature" },
		})
		const cy = changeOf({
			by: "ben",
			signer: "cy",
			record: "r1",
			baseSeq: 0,
			epoch: 1,
			logHead: head(team),
		})
		expect(push(relay, "ben", [cy])).toMatchObject({
			status: 422,
			body: { problem: "bad-signature" },
		})
	})

	test("a reader is 403, and a removed member is 403", () => {
		const relay = makeRelay()
		const team = openTeam(relay)
		const change = changeOf({ by: "cy", record: "r1", baseSeq: 0, epoch: 1, logHead: head(team) })
		expect(push(relay, "cy", [change]).status).toBe(403)
		const removed = buildLog([remove("ana", "ben", 2)], team)
		expect(append(relay, "ana", removed.at(-1) as Built).status).toBe(200)
		const after = changeOf({
			by: "ben",
			record: "r2",
			baseSeq: 0,
			epoch: 2,
			logHead: head(removed),
		})
		expect(push(relay, "ben", [after]).status).toBe(403)
	})

	test("a ciphertext over 64 KiB is 400, and a batch with one bad change writes none of them", () => {
		const relay = makeRelay()
		const team = openTeam(relay)
		const huge = changeOf({
			by: "ben",
			record: "big",
			baseSeq: 0,
			epoch: 1,
			logHead: head(team),
			ciphertext: fixed("big", 65537),
		})
		expect(push(relay, "ben", [huge])).toMatchObject({
			status: 400,
			body: { error: "bad-request", code: "ciphertext-too-large", field: "ciphertext" },
		})
		const good = changeOf({ by: "ben", record: "r1", baseSeq: 0, epoch: 1, logHead: head(team) })
		const bad = changeOf({ by: "ben", record: "r2", baseSeq: 0, epoch: 9, logHead: head(team) })
		expect(push(relay, "ben", [good, bad]).status).toBe(422)
		expect(pull(relay, "cy", 0).body).toMatchObject({ changes: [], cursor: 0 })
	})

	test("a replaced change moves to history, and the new one is the current", () => {
		const relay = makeRelay()
		const team = openTeam(relay)
		push(relay, "ben", [
			changeOf({ by: "ben", record: "r1", baseSeq: 0, epoch: 1, logHead: head(team) }),
		])
		const again = push(relay, "ben", [
			changeOf({ by: "ben", record: "r1", baseSeq: 1, epoch: 1, logHead: head(team) }),
		])
		expect(again.body).toEqual({ seqs: [2] })
		expect(relay.storage.space(SPACE_ID).history(-1, 0, 10)).toMatchObject([
			{ seq: 1, history_id: 1 },
		])
		expect(pull(relay, "cy", 0).body).toMatchObject({ changes: [{ seq: 2 }] })
	})

	test("a member's add is still followed by a push from the new member", () => {
		const relay = makeRelay()
		const team = openTeam(relay)
		const more = buildLog([add("ana", "dee", "writer")], team)
		expect(append(relay, "ana", more.at(-1) as Built).status).toBe(200)
		const change = changeOf({ by: "dee", record: "r1", baseSeq: 0, epoch: 1, logHead: head(more) })
		expect(push(relay, "dee", [change]).body).toEqual({ seqs: [1] })
	})
})
