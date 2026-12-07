import { describe, expect, test } from "bun:test"
import { add, buildLog, genesis, leave, rotate } from "../scripts/vectors/log-builder"
import { checkCause, replayLog } from "./index"

const SPACE = buildLog([genesis("ana")])[0]?.space_id ?? ""
const left = buildLog([genesis("ana"), add("ana", "bo", "writer", "all", 1), leave("bo", 1)])
const rejoined = buildLog([add("ana", "bo", "writer", "all", 1), rotate("ana", 2)], left)

describe("a member who left and is added again is no leaver (ADR 0004, decision 2)", () => {
	test("while they are away, a leaver waits for a rotate", () => {
		expect(replayLog(left, { spaceId: SPACE })).toMatchObject({
			ok: true,
			state: { rotationPending: ["acc-bo"] },
		})
	})

	test("the add that brings them back clears them from rotationPending", () => {
		const back = rejoined.slice(0, left.length + 1)
		expect(replayLog(back, { spaceId: SPACE })).toMatchObject({
			ok: true,
			state: { rotationPending: [] },
		})
	})

	test("the next rotate no longer concerns them, so their old change cannot cause a re-sign", () => {
		const claim = {
			cause: 4,
			pusher: "acc-ana",
			previousAuthor: "acc-bo",
			previousHeadN: 3,
			newHeadN: 4,
		}
		expect(checkCause(claim, rejoined)).toBe(false)
	})
})
