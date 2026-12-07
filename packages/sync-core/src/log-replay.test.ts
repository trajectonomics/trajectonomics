import { describe, expect, test } from "bun:test"
import { add, buildLog, genesis, transfer } from "../scripts/vectors/log-builder"
import { type LogEntry, replayLog } from "./index"

const honest = [genesis("ana"), add("ana", "bo", "writer", "all", 1)]

describe("replayLog", () => {
	test("a relay that adds itself as a writer, signed with its own key, fails to replay", () => {
		const forged = buildLog([...honest, add("relay", "relay", "writer", "all", 1)])
		expect(replayLog(forged)).toEqual({ ok: false, at: 2, problem: "unknown-author" })
	})

	test("a relay that signs an entry as the owner fails the owner's signature check", () => {
		const forged = buildLog([
			...honest,
			{ ...add("ana", "relay", "writer", "all", 1), signer: "relay" },
		])
		expect(replayLog(forged)).toEqual({ ok: false, at: 2, problem: "bad-signature" })
	})

	test("an empty log has no genesis, at -1", () => {
		expect(replayLog([])).toEqual({ ok: false, at: -1, problem: "no-genesis" })
	})

	test("hostile input is a problem, never a throw: an entry that is null, or an unknown kind", () => {
		const entries = buildLog(honest)
		expect(replayLog([entries[0], null] as unknown as LogEntry[])).toEqual({
			ok: false,
			at: 1,
			problem: "bad-shape",
		})
		const unknownKind = { ...entries[1], kind: "boss" } as unknown as LogEntry
		expect(replayLog([entries[0] as LogEntry, unknownKind])).toEqual({
			ok: false,
			at: 1,
			problem: "bad-shape",
		})
	})

	test("a transfer leaves every other member's role as it was", () => {
		const entries = buildLog([
			...honest,
			add("ana", "cam", "reader", "all", 1),
			transfer("ana", "bo", 1),
		])
		const replay = replayLog(entries)
		expect(replay.ok).toBe(true)
		if (replay.ok) {
			expect(replay.state.owner).toBe("acc-bo")
			expect(replay.state.members.map((m) => `${m.account_id}:${m.role}`)).toEqual([
				"acc-ana:admin",
				"acc-bo:owner",
				"acc-cam:reader",
			])
		}
	})

	test("a log that replays keeps its head and n at the last entry", () => {
		const entries = buildLog(honest)
		const replay = replayLog(entries)
		expect(replay.ok).toBe(true)
		if (replay.ok) {
			expect(replay.state.n).toBe(1)
			expect(replay.state.epoch).toBe(1)
			expect(replay.state.owner).toBe("acc-ana")
		}
	})
})
