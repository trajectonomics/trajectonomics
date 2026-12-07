import { describe, expect, test } from "bun:test"
import {
	add,
	buildLog,
	genesis,
	keyChange,
	type Step,
	setRole,
	transfer,
} from "../scripts/vectors/log-builder"
import { replayLog } from "./index"

const SPACE = buildLog([genesis("ana")])[0]?.space_id ?? ""
const replay = (steps: Step[]) => replayLog(buildLog(steps), { spaceId: SPACE })

const base: Step[] = [
	genesis("ana"),
	add("ana", "bo", "admin", "all", 1),
	add("ana", "cam", "writer", "all", 1),
]
const setByAdmin = keyChange("bo", "cam", "cam-bo", 1)
const confirm = keyChange("ana", "cam", "cam-bo", 1)

describe("the owner's promotion and transfer need keys the owner vouched for", () => {
	test("a key change by an admin, then the owner's transfer to that member, is refused", () => {
		expect(replay([...base, setByAdmin, transfer("ana", "cam", 1)])).toEqual({
			ok: false,
			at: 4,
			problem: "forbidden",
		})
	})

	test("the same attack with a move to emergency is refused, since only the owner can remove that role", () => {
		expect(replay([...base, setByAdmin, setRole("ana", "cam", "emergency", 2)])).toEqual({
			ok: false,
			at: 4,
			problem: "forbidden",
		})
		expect(replay([...base, setByAdmin, confirm, setRole("ana", "cam", "emergency", 2)]).ok).toBe(
			true,
		)
	})

	test("the same attack with a promotion to admin in place of the transfer is refused", () => {
		expect(replay([...base, setByAdmin, setRole("ana", "cam", "admin", 1)])).toEqual({
			ok: false,
			at: 4,
			problem: "forbidden",
		})
	})

	test("a member an admin added, then promoted without confirmation, is refused", () => {
		const byAdmin = [
			genesis("ana"),
			add("ana", "bo", "admin", "all", 1),
			add("bo", "cam", "writer", "all", 1),
		]
		expect(replay([...byAdmin, setRole("ana", "cam", "admin", 1)])).toEqual({
			ok: false,
			at: 3,
			problem: "forbidden",
		})
	})
})

describe("the owner's confirming key-change lets the same transfer or promotion through", () => {
	test("after the confirming key-change, the same transfer succeeds", () => {
		const outcome = replay([...base, setByAdmin, confirm, transfer("ana", "cam", 1)])
		expect(outcome.ok).toBe(true)
		if (outcome.ok) expect(outcome.state.owner).toBe("acc-cam")
	})

	test("after the confirming key-change, the same promotion succeeds", () => {
		const outcome = replay([...base, setByAdmin, confirm, setRole("ana", "cam", "admin", 1)])
		expect(outcome.ok).toBe(true)
	})

	test("a key-change to the keys the member already holds only updates who vouched for them", () => {
		const outcome = replay([...base, confirm])
		expect(outcome).toMatchObject({
			ok: true,
			state: {
				members: expect.arrayContaining([
					expect.objectContaining({ account_id: "acc-cam", vouchedBy: "acc-ana" }),
				]),
			},
		})
	})

	test("the owner is vouched for by itself at genesis, and an add records its author", () => {
		const outcome = replay([...base, setByAdmin])
		expect(outcome).toMatchObject({
			ok: true,
			state: {
				members: expect.arrayContaining([
					expect.objectContaining({ account_id: "acc-ana", vouchedBy: "acc-ana" }),
					expect.objectContaining({ account_id: "acc-bo", vouchedBy: "acc-ana" }),
					expect.objectContaining({ account_id: "acc-cam", vouchedBy: "acc-bo" }),
				]),
			},
		})
	})
})
