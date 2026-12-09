import { makeIdentity, type PulledChange, toHex } from "@trajectonomics/sync-core"
import { systemRandom } from "../core/random"
import { MemoryStore } from "./memory-store"
import type { LogEnvelope, LogPage, RelayClient } from "./relay-calls"
import { admitReader, makeOwnerSpace } from "./test-owner"
import { makeChange } from "./test-owner-change"
import { field } from "./test-owner-wire"

export const PERSON = "acc-person"
export const MCP_ACCOUNT = "acc-mcp"

/** A seeded space and reader deps serving it from memory: owner admitted the MCP server, two changes queued. */
export async function rig() {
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
			notice: undefined,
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
	return { space, deps, store, changes, random, admitted }
}
