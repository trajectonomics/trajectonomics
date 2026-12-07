import { describe, expect, test } from "bun:test"
import {
	add,
	buildLog,
	genesis,
	keyChange,
	remove,
	type Step,
	setRole,
	transfer,
} from "../scripts/vectors/log-builder"
import { replayLog } from "./index"

const SPACE = buildLog([genesis("ana")])[0]?.space_id ?? ""
const replay = (steps: Step[]) => replayLog(buildLog(steps), { spaceId: SPACE })

describe("key-change: who may replace whose keys (ADR 0004, decision 9)", () => {
	test("the takeover: an admin's key-change of the owner is refused, so the forged remove never lands", () => {
		const outcome = replay([
			genesis("ana"),
			add("ana", "bo", "admin", "all", 1),
			keyChange("bo", "ana", "ana-evil", 1),
			{ ...remove("ana", "bo", 2), signer: "ana-evil" },
		])
		expect(outcome).toEqual({ ok: false, at: 2, problem: "forbidden" })
	})

	test("an admin may not change another admin's keys, but the owner may", () => {
		const base = [
			genesis("ana"),
			add("ana", "al", "admin", "all", 1),
			add("ana", "bea", "admin", "all", 1),
		]
		expect(replay([...base, keyChange("al", "bea", "bea2", 1)])).toEqual({
			ok: false,
			at: 3,
			problem: "forbidden",
		})
		expect(replay([...base, keyChange("ana", "bea", "bea2", 1)]).ok).toBe(true)
	})

	test("an admin changes a writer's or reader's keys, but not an emergency member's", () => {
		const base = [
			genesis("ana"),
			add("ana", "al", "admin", "all", 1),
			add("ana", "bo", "writer", "all", 1),
		]
		expect(replay([...base, keyChange("al", "bo", "bo2", 1)]).ok).toBe(true)
		const emergency = [...base, add("ana", "eve", "emergency", "all", 1)]
		expect(replay([...emergency, keyChange("al", "eve", "eve2", 1)])).toEqual({
			ok: false,
			at: 4,
			problem: "forbidden",
		})
	})

	test("a member may not change their own keys; only the owner may, and a missing target is bad-target", () => {
		const base = [genesis("ana"), add("ana", "bo", "writer", "all", 1)]
		expect(replay([...base, keyChange("bo", "bo", "bo2", 1)])).toEqual({
			ok: false,
			at: 2,
			problem: "forbidden",
		})
		expect(replay([...base, keyChange("ana", "ana", "ana2", 1)]).ok).toBe(true)
		expect(replay([...base, keyChange("ana", "cam", "cam", 1)])).toEqual({
			ok: false,
			at: 2,
			problem: "bad-target",
		})
	})
})

describe("roles that only the owner may move", () => {
	test("only the owner removes an emergency member; an admin may not", () => {
		const base = [
			genesis("ana"),
			add("ana", "al", "admin", "all", 1),
			add("ana", "eve", "emergency", "all", 1),
		]
		expect(replay([...base, remove("al", "eve", 2)])).toEqual({
			ok: false,
			at: 3,
			problem: "forbidden",
		})
		expect(replay([...base, remove("ana", "eve", 2)]).ok).toBe(true)
	})

	test("an admin may not set an emergency member's role, and the owner may", () => {
		const base = [
			genesis("ana"),
			add("ana", "al", "admin", "all", 1),
			add("ana", "eve", "emergency", "all", 1),
		]
		expect(replay([...base, setRole("al", "eve", "writer", 2)])).toEqual({
			ok: false,
			at: 3,
			problem: "forbidden",
		})
		expect(replay([...base, setRole("ana", "eve", "writer", 2)]).ok).toBe(true)
	})

	test("a set-role never grants owner, whoever writes it", () => {
		const outcome = replay([
			genesis("ana"),
			add("ana", "bo", "writer", "all", 1),
			setRole("ana", "bo", "owner", 1),
		])
		expect(outcome).toEqual({ ok: false, at: 2, problem: "bad-body" })
	})

	test("ownership passes to an admin, writer or reader, and never to an emergency member", () => {
		const base = [
			genesis("ana"),
			add("ana", "eve", "emergency", "all", 1),
			add("ana", "bo", "reader", "all", 1),
		]
		expect(replay([...base, transfer("ana", "eve", 1)])).toEqual({
			ok: false,
			at: 3,
			problem: "bad-target",
		})
		const outcome = replay([...base, transfer("ana", "bo", 1)])
		expect(outcome.ok).toBe(true)
		if (outcome.ok) expect(outcome.state.owner).toBe("acc-bo")
	})
})
