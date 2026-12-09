import { describe, expect, test } from "bun:test"
import {
	authorEntry,
	entryHash,
	fromHex,
	makeIdentity,
	signDeletionNotice,
} from "@trajectonomics/sync-core"
import { syncSpace } from "./reader"
import type { LogPage } from "./relay-calls"
import { MCP_ACCOUNT, PERSON, rig } from "./test-rig"

describe("syncSpace lifecycle", () => {
	test("a verified deletion notice wipes the cache terminally, persists, and never pulls", async () => {
		const { space, deps, store, admitted } = await rig()
		await syncSpace(deps, store, PERSON, space.spaceId, 1234)
		const notice = signDeletionNotice({
			spaceId: fromHex(space.spaceId),
			logHead: entryHash(admitted.entry),
			ed25519Seed: space.owner.ed25519Seed,
		})
		const gone: typeof deps.client = {
			readLog: async (): Promise<LogPage> => ({
				entries: [],
				envelopes: [],
				more: false,
				notice,
			}),
			pull: async () => {
				throw new Error("relay POST answered 410")
			},
			join: async () => undefined,
		}
		const state = await syncSpace({ ...deps, client: gone }, store, PERSON, space.spaceId, 2000)
		expect(state.deleted).toBe(true)
		expect(state.revoked).toBe(true)
		expect(state.records).toEqual([])
		expect(state.epochKeys).toEqual({})
		expect(state.problems).toContain("deleted")
		const persisted = await store.loadSpace(PERSON, space.spaceId)
		expect(persisted?.deleted).toBe(true)
		expect(persisted?.records).toEqual([])
		expect(persisted?.epochKeys).toEqual({})
	})

	test("a forged deletion notice is refused and the records stay", async () => {
		const { space, deps, store, admitted, random } = await rig()
		await syncSpace(deps, store, PERSON, space.spaceId, 1234)
		const forged = signDeletionNotice({
			spaceId: fromHex(space.spaceId),
			logHead: entryHash(admitted.entry),
			ed25519Seed: makeIdentity(random).ed25519Seed,
		})
		const lying: typeof deps.client = {
			readLog: async (): Promise<LogPage> => ({
				entries: [],
				envelopes: [],
				more: false,
				notice: forged,
			}),
			pull: async (_spaceId: string, cursor: number) => ({ changes: [], cursor, more: false }),
			join: async () => undefined,
		}
		const state = await syncSpace({ ...deps, client: lying }, store, PERSON, space.spaceId, 2000)
		expect(state.deleted).toBe(false)
		expect(state.problems).toContain("deletion:bad-signature")
		expect(state.records.map((record) => record.id).sort()).toEqual(["tx-1", "wallet-1"])
	})

	test("a removal entry wipes the cache and persists", async () => {
		const { space, deps, store, admitted, random } = await rig()
		await syncSpace(deps, store, PERSON, space.spaceId, 1234)
		const removed = await authorEntry({
			state: admitted.state,
			author: { accountId: space.ownerId, signingSeed: space.owner.ed25519Seed },
			kind: "remove",
			body: { account_id: MCP_ACCOUNT },
			epochKeys: new Map([[1, { spaceKey: space.spaceKey, indexKey: space.indexKey }]]),
			random,
		})
		if (!removed.ok) throw new Error(`remove refused: ${removed.problem}`)
		const entries = [space.genesis, admitted.entry, removed.entry]
		const removedClient: typeof deps.client = {
			readLog: async (_spaceId: string, after: number): Promise<LogPage> => ({
				entries: entries.filter((entry) => entry.n > after),
				envelopes: [],
				more: false,
				notice: undefined,
			}),
			pull: async (_spaceId: string, cursor: number) => ({ changes: [], cursor, more: false }),
			join: async () => undefined,
		}
		const state = await syncSpace(
			{ ...deps, client: removedClient },
			store,
			PERSON,
			space.spaceId,
			2000,
		)
		expect(state.deleted).toBe(false)
		expect(state.revoked).toBe(true)
		expect(state.records).toEqual([])
		expect(state.epochKeys).toEqual({})
		expect(state.problems).toContain("revoked")
		const persisted = await store.loadSpace(PERSON, space.spaceId)
		expect(persisted?.records).toEqual([])
	})

	test("a log page that never advances stops instead of spinning", async () => {
		const { space, deps, store } = await rig()
		const signature = space.genesis.signature
		const bad = {
			...space.genesis,
			signature: `${signature.startsWith("0") ? "1" : "0"}${signature.slice(1)}`,
		}
		const stuck: typeof deps.client = {
			readLog: async (): Promise<LogPage> => ({
				entries: [bad],
				envelopes: [],
				more: true,
				notice: undefined,
			}),
			pull: async () => ({ changes: [], cursor: 0, more: false }),
			join: async () => undefined,
		}
		const state = await syncSpace({ ...deps, client: stuck }, store, PERSON, space.spaceId, 1234)
		expect(state.problems).toContain("log:stalled")
		expect(state.records).toEqual([])
	})

	test("a pull page that never advances the cursor stops instead of spinning", async () => {
		const { space, deps, store } = await rig()
		const stuck: typeof deps.client = {
			...deps.client,
			pull: async () => ({ changes: [], cursor: 0, more: true }),
		}
		const state = await syncSpace({ ...deps, client: stuck }, store, PERSON, space.spaceId, 1234)
		expect(state.problems).toContain("pull:stalled")
		expect(state.cursor).toBe(0)
	})
})
