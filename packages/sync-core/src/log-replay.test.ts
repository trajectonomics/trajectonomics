import { describe, expect, test } from "bun:test"
import {
	add,
	buildLog,
	genesis,
	leave,
	remove,
	rotate,
	transfer,
} from "../scripts/vectors/log-builder"
import { entryHash, type LogEntry, replayLog, toHex } from "./index"

const honest = [genesis("ana"), add("ana", "bo", "writer", "all", 1)]
const SPACE = buildLog([genesis("ana")])[0]?.space_id ?? ""
const OPTS = { spaceId: SPACE }
const headOf = (entry: LogEntry | undefined): string => toHex(entryHash(entry as LogEntry))

describe("replayLog", () => {
	test("a relay that adds itself as a writer, signed with its own key, fails to replay", () => {
		const forged = buildLog([...honest, add("relay", "relay", "writer", "all", 1)])
		expect(replayLog(forged, OPTS)).toEqual({ ok: false, at: 2, problem: "unknown-author" })
	})

	test("a relay that signs an entry as the owner fails the owner's signature check", () => {
		const forged = buildLog([
			...honest,
			{ ...add("ana", "relay", "writer", "all", 1), signer: "relay" },
		])
		expect(replayLog(forged, OPTS)).toEqual({ ok: false, at: 2, problem: "bad-signature" })
	})

	test("an empty log has no genesis, at -1", () => {
		expect(replayLog([], OPTS)).toEqual({ ok: false, at: -1, problem: "no-genesis" })
	})

	test("hostile input is a problem, never a throw: an entry that is null, or an unknown kind", () => {
		const entries = buildLog(honest)
		expect(replayLog([entries[0], null] as unknown as LogEntry[], OPTS)).toEqual({
			ok: false,
			at: 1,
			problem: "bad-shape",
		})
		const unknownKind = { ...entries[1], kind: "boss" } as unknown as LogEntry
		expect(replayLog([entries[0] as LogEntry, unknownKind], OPTS)).toEqual({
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
		const replay = replayLog(entries, OPTS)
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
		const replay = replayLog(entries, OPTS)
		expect(replay.ok).toBe(true)
		if (replay.ok) {
			expect(replay.state.n).toBe(1)
			expect(replay.state.epoch).toBe(1)
			expect(replay.state.owner).toBe("acc-ana")
		}
	})

	test("an entry that names another space is refused as wrong-space, at its position", () => {
		const entries = buildLog(honest)
		expect(replayLog(entries, { spaceId: "00".repeat(16) })).toEqual({
			ok: false,
			at: 0,
			problem: "wrong-space",
		})
	})

	test("an add without envelopes is refused: its envelopes_hash is required", () => {
		const entries = buildLog([
			genesis("ana"),
			{ ...add("ana", "bo", "writer", "all", 1), envelopes: false },
		])
		expect(replayLog(entries, OPTS)).toEqual({ ok: false, at: 1, problem: "bad-envelopes-hash" })
	})

	test("a remove of a member who was never added has no target", () => {
		const entries = buildLog([genesis("ana"), remove("ana", "bo", 2)])
		expect(replayLog(entries, OPTS)).toEqual({ ok: false, at: 1, problem: "bad-target" })
	})

	test("leavers wait in rotationPending until a rotate starts the next epoch", () => {
		const entries = buildLog([
			...honest,
			add("ana", "cam", "writer", "all", 1),
			leave("bo", 1),
			rotate("ana", 2),
		])
		const before = replayLog(entries.slice(0, 4), OPTS)
		expect(before.ok && before.state.rotationPending).toEqual(["acc-bo"])
		const after = replayLog(entries, OPTS)
		expect(after.ok && after.state.rotationPending).toEqual([])
	})
})

describe("replayLog against the head a device remembers", () => {
	const entries = buildLog([...honest, add("ana", "cam", "reader", "all", 1)])
	const remembered = { n: 1, head: headOf(entries[1]) }

	test("a log that still holds the remembered entry at its n replays", () => {
		expect(replayLog(entries, { spaceId: SPACE, remembered }).ok).toBe(true)
	})

	test("a log cut before the remembered n is forked, at that n", () => {
		expect(replayLog(entries.slice(0, 1), { spaceId: SPACE, remembered })).toEqual({
			ok: false,
			at: 1,
			problem: "forked",
		})
	})

	test("a fresh genesis for the same space replays alone, but is forked at 0 against the device's head", () => {
		const fresh = buildLog([genesis("zoe")])
		const remembered = { n: 0, head: headOf(entries[0]) }
		expect(replayLog(fresh, { spaceId: SPACE }).ok).toBe(true)
		expect(replayLog(fresh, { spaceId: SPACE, remembered })).toEqual({
			ok: false,
			at: 0,
			problem: "forked",
		})
	})
})
