import { describe, expect, test } from "bun:test"
import { fromHex, type PulledChange, signChange } from "@trajectonomics/sync-core"
import { dispatchTool } from "../core/tools"
import { syncSpace } from "./reader"
import { applyPulled } from "./reader-apply"
import { PERSON, rig } from "./test-rig"

describe("syncSpace", () => {
	test("opens its envelope, verifies and decrypts the owner's changes, and merges them", async () => {
		const { space, deps, store } = await rig()
		const state = await syncSpace(deps, store, PERSON, space.spaceId, 1234)
		expect(state.log?.members.map((member) => [member.account_id, member.role])).toEqual([
			["acc-mcp", "reader"],
			["acc-owner", "owner"],
		])
		expect(state.epochKeys["1"]).toBeDefined()
		expect(state.records.map((record) => record.id).sort()).toEqual(["tx-1", "wallet-1"])
		const result = dispatchTool("wallet_balances", {}, [state]) as {
			balances: { balance: string }[]
		}
		expect(result.balances).toEqual([expect.objectContaining({ balance: "-150.00" })])
		const reloaded = await store.loadSpace(PERSON, space.spaceId)
		expect(reloaded?.cursor).toBe(2)
	})

	test("a forged signature and an unknown epoch are problems, not records", async () => {
		const { space, deps, store, changes, random } = await rig()
		const state = await syncSpace(deps, store, PERSON, space.spaceId, 1234)
		const tx = changes[1]
		if (tx === undefined) throw new Error("fixture change missing")
		const forged: PulledChange = { ...tx, seq: 3, signature: mutated(tx.signature) }
		const afterForged = applyPulled(state, forged)
		expect(afterForged.problems).toContain("change:3:bad-signature")
		expect(afterForged.records).toEqual(state.records)
		const base = changes[0] as PulledChange
		const epochNine = {
			...base,
			seq: 4,
			epoch: 9,
			signature: signChange({
				ed25519Seed: space.owner.ed25519Seed,
				spaceId: fromHex(space.spaceId),
				author: space.ownerId,
				epoch: 9,
				logHead: base.log_head,
				blindId: base.blind_id,
				ciphertext: base.ciphertext,
				cause: undefined,
			}),
		}
		void random
		const afterEpoch = applyPulled(state, epochNine)
		expect(afterEpoch.problems).toContain("change:4:unknown-epoch")
	})
})

function mutated(signature: Uint8Array): Uint8Array {
	const copy = Uint8Array.from(signature)
	copy[0] = (copy[0] ?? 0) ^ 0xff
	return copy
}
