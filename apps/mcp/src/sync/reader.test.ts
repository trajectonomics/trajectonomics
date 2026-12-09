import { describe, expect, test } from "bun:test"
import {
	fromHex,
	makeIdentity,
	type PulledChange,
	signChange,
	toHex,
} from "@trajectonomics/sync-core"
import { systemRandom } from "../core/random"
import { dispatchTool } from "../core/tools"
import { MemoryStore } from "./memory-store"
import { syncSpace } from "./reader"
import { applyPulled } from "./reader-apply"
import type { LogEnvelope, LogPage, RelayClient } from "./relay-calls"
import { admitReader, makeOwnerSpace } from "./test-owner"
import { makeChange } from "./test-owner-change"
import { field } from "./test-owner-wire"

const PERSON = "acc-person"
const MCP_ACCOUNT = "acc-mcp"

async function rig() {
	const random = systemRandom
	const space = await makeOwnerSpace(random)
	const mcp = makeIdentity(random)
	const admitted = await admitReader(space, random, {
		accountId: MCP_ACCOUNT,
		x25519: toHex(mcp.x25519Public),
		ed25519: toHex(mcp.ed25519Public),
	})
	const entries = [space.genesis, admitted.entry]
	const envelopes: LogEnvelope[] = [
		...space.genesisEnvelopes.map((envelope) => ({ ...envelope, n: 0 })),
		...admitted.envelopes.map((envelope) => ({ ...envelope, n: admitted.entry.n })),
	]
	const accountChange = makeChange(space, random, "ledger.account", "wallet-1", {
		name: field("Kasikorn", 1000),
		type: field("asset", 1000),
		currency: field("THB", 1000),
		archived: field(false, 1000),
		deleted: field(false, 1000),
	})
	const txChange = makeChange(space, random, "ledger.transaction", "tx-1", {
		date: field("2026-12-01", 1001),
		memo: field("Groceries", 1001),
		payee: field("Market", 1001),
		deleted: field(false, 1001),
		legs: field(
			[
				{ account: "wallet-1", amount: "-150.00", currency: "THB" },
				{ account: "cat-food", amount: "150.00", currency: "THB" },
			],
			1001,
		),
	})
	const changes: PulledChange[] = [
		{ ...accountChange, seq: 1 },
		{ ...txChange, seq: 2 },
	]
	const client: RelayClient = {
		readLog: async (_spaceId: string, after: number): Promise<LogPage> => ({
			entries: entries.filter((entry) => entry.n > after),
			envelopes: envelopes.filter((envelope) => envelope.n > after),
			more: false,
			notice: false,
		}),
		pull: async () => ({ changes, cursor: changes.length, more: false }),
		join: async () => undefined,
	}
	const deps = {
		client,
		accountId: MCP_ACCOUNT,
		identity: {
			x25519Private: mcp.x25519Private,
			ed25519Seed: mcp.ed25519Seed,
			publicKeys: { x25519: toHex(mcp.x25519Public), ed25519: toHex(mcp.ed25519Public) },
		},
	}
	const store = new MemoryStore(new Map([[PERSON, [space.spaceId]]]))
	return { space, deps, store, changes, random }
}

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
