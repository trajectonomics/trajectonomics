import { describe, expect, test } from "bun:test"
import {
	authorEntry,
	fromHex,
	type Identity,
	type LogEntry,
	makeIdentity,
	type PulledChange,
	replayLog,
	toHex,
} from "@trajectonomics/sync-core"
import { newPersonalSpace } from "../keys/space"
import { cryptoRandom } from "../random"
import { dedupeByBlind, formerKeysOf, headIndexOf, selectScanned } from "./resign-scan"

const change = (seq: number, author: string, blindFill: number): PulledChange => ({
	seq,
	author,
	blind_id: new Uint8Array(16).fill(blindFill),
	epoch: 1,
	log_head: new Uint8Array(32).fill(seq),
	ciphertext: new Uint8Array(41).fill(seq),
	signature: new Uint8Array(64),
})

describe("resign scan selection", () => {
	test("keeps only target-authored changes at or before the cutoff, in seq order", () => {
		const byBlind = dedupeByBlind([
			change(5, "bo", 1),
			change(2, "bo", 2),
			change(3, "ana", 3),
			change(9, "bo", 4),
		])
		const kept = selectScanned(byBlind, new Set(["bo"]), 5)
		expect(kept.map((item) => item.seq)).toEqual([2, 5])
	})

	test("a later page replaces an earlier one's blind id", () => {
		const first = change(1, "bo", 7)
		const later = change(4, "bo", 7)
		const byBlind = dedupeByBlind([first, change(2, "bo", 8), later])
		expect(byBlind.get(toHex(first.blind_id))).toBe(later)
		expect(byBlind.size).toBe(2)
	})

	test("headIndexOf finds a known head's index and misses an unknown one", () => {
		const known = ["00".repeat(32), "11".repeat(32)]
		expect(headIndexOf(known, fromHex("11".repeat(32)))).toBe(1)
		expect(headIndexOf(known, fromHex("99".repeat(32)))).toBeUndefined()
	})
})

/** A log where `bo` joins, leaves, and `cy` then joins: genesis, add bo, leave bo, add cy. */
async function logWithLeaver(): Promise<{
	readonly entries: LogEntry[]
	readonly spaceId: string
	readonly bo: Identity
	readonly cy: Identity
}> {
	const ana = makeIdentity(cryptoRandom)
	const made = await newPersonalSpace({ accountId: "ana", identity: ana, random: cryptoRandom })
	const entries: LogEntry[] = [made.genesis]
	const epochKeys = new Map([[1, { spaceKey: made.spaceKey, indexKey: made.indexKey }]])
	const add = async (member: Identity, accountId: string): Promise<void> => {
		const replayed = replayLog(entries, { spaceId: made.spaceId })
		if (!replayed.ok) throw new Error("the fixture log does not replay")
		const added = await authorEntry({
			state: replayed.state,
			author: { accountId: "ana", signingSeed: ana.ed25519Seed },
			kind: "add",
			body: {
				account_id: accountId,
				public_keys: { x25519: toHex(member.x25519Public), ed25519: toHex(member.ed25519Public) },
				role: "writer",
				history: "all",
			},
			epochKeys,
			random: cryptoRandom,
		})
		if (!added.ok) throw new Error("the fixture add was refused")
		entries.push(added.entry)
	}
	const bo = makeIdentity(cryptoRandom)
	const cy = makeIdentity(cryptoRandom)
	await add(bo, "bo")
	const replayed = replayLog(entries, { spaceId: made.spaceId })
	if (!replayed.ok) throw new Error("the fixture log does not replay")
	const left = await authorEntry({
		state: replayed.state,
		author: { accountId: "bo", signingSeed: bo.ed25519Seed },
		kind: "leave",
		body: {},
		epochKeys,
		random: cryptoRandom,
	})
	if (!left.ok) throw new Error("the fixture leave was refused")
	entries.push(left.entry)
	await add(cy, "cy")
	return { entries, spaceId: made.spaceId, bo, cy }
}

describe("formerKeysOf", () => {
	test("finds a leaver's key in the last state that listed them", async () => {
		const { entries, spaceId, bo, cy } = await logWithLeaver()
		const beforeLeave = formerKeysOf(entries.slice(0, 3), spaceId, ["bo", "cy"])
		expect(toHex(beforeLeave.get("bo") ?? new Uint8Array())).toBe(toHex(bo.ed25519Public))
		expect(beforeLeave.has("cy")).toBe(false)
		const afterAll = formerKeysOf(entries, spaceId, ["bo", "cy"])
		expect(toHex(afterAll.get("bo") ?? new Uint8Array())).toBe(toHex(bo.ed25519Public))
		expect(toHex(afterAll.get("cy") ?? new Uint8Array())).toBe(toHex(cy.ed25519Public))
	})
})
