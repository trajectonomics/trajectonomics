import { describe, expect, test } from "bun:test"
import { fixed } from "../scripts/vectors/helpers"
import { add, buildLog, genesis, publicKeysOf, remove } from "../scripts/vectors/log-builder"
import {
	blindId,
	checkChange,
	currentKeyOf,
	encryptRecord,
	entryHash,
	fromHex,
	type LogEntry,
	replayLog,
	signChange,
	toHex,
	verifyChange,
} from "./index"

/** Entries 0 to 7: the owner adds five members, and entry 7 removes cam. */
const entries: LogEntry[] = buildLog([
	genesis("ana"),
	add("ana", "bo", "writer", "all", 1),
	add("ana", "cam", "writer", "all", 1),
	add("ana", "dee", "reader", "all", 1),
	add("ana", "eve", "reader", "all", 1),
	add("ana", "fay", "writer", "all", 1),
	add("ana", "gil", "writer", "all", 1),
	remove("ana", "cam", 2),
])
const heads = entries.map((entry) => toHex(entryHash(entry)))
const FIX_SPACE = entries[0]?.space_id ?? ""

function stateAt(count: number) {
	const replay = replayLog(entries.slice(0, count), { spaceId: FIX_SPACE })
	if (!replay.ok) throw new Error(`the fixture log stops at ${replay.at}: ${replay.problem}`)
	return replay.state
}

describe("a removed member's change", () => {
	test("the attack: cam, removed at entry 7, claims the older head 6, and is not valid", () => {
		const claim = { author: "acc-cam", logHead: heads[6] ?? "", verified: true }
		expect(checkChange(claim, stateAt(8), heads)).toEqual({ valid: false, warnings: [] })
	})

	test("the same change is valid against the state before the removal, so the head is what decides", () => {
		const claim = { author: "acc-cam", logHead: heads[6] ?? "", verified: true }
		expect(checkChange(claim, stateAt(7), heads).valid).toBe(true)
	})

	test("cam's old key still verifies the change, which is why the role test at the head is needed", () => {
		const blind = blindId(fixed("index key", 32), "account", "a1")
		const ciphertext = encryptRecord({
			spaceKey: fixed("space key", 32),
			indexKey: fixed("index key", 32),
			spaceId: fixed("space id", 16),
			epoch: 1,
			type: "account",
			id: "a1",
			fields: { amount: ["1", 1] },
			device: "d",
			random: (n) => fixed("nonce", n),
		}).ciphertext
		const signature = signChange({
			ed25519Seed: fixed("log identity seed cam", 32),
			spaceId: fixed("space id", 16),
			author: "acc-cam",
			epoch: 1,
			logHead: fromHex(heads[6] ?? ""),
			blindId: blind,
			ciphertext,
			cause: undefined,
		})
		const old = fromHex(publicKeysOf("cam").ed25519)
		const verified = verifyChange({
			publicKey: old,
			signature,
			spaceId: fixed("space id", 16),
			author: "acc-cam",
			epoch: 1,
			logHead: fromHex(heads[6] ?? ""),
			blindId: blind,
			ciphertext,
			cause: undefined,
		})
		expect(verified).toBe(true)
		expect(currentKeyOf(stateAt(8), "acc-cam")).toBeUndefined()
	})
})

describe("checkChange", () => {
	test("a writer's change at the head is valid, and an unseen head is only a warning", () => {
		const claim = { author: "acc-bo", logHead: heads[7] ?? "", verified: true }
		expect(checkChange(claim, stateAt(8), heads)).toEqual({ valid: true, warnings: [] })
		const unseen = { ...claim, logHead: "ab".repeat(32) }
		expect(checkChange(unseen, stateAt(8), heads)).toEqual({
			valid: true,
			warnings: ["unknown-head"],
		})
	})

	test("a member's key is the one the state holds, and a stranger has none", () => {
		expect(currentKeyOf(stateAt(8), "acc-bo")).toEqual(fromHex(publicKeysOf("bo").ed25519))
		expect(currentKeyOf(stateAt(8), "acc-eve")).toEqual(fromHex(publicKeysOf("eve").ed25519))
		expect(currentKeyOf(stateAt(8), "acc-nobody")).toBeUndefined()
	})
})
