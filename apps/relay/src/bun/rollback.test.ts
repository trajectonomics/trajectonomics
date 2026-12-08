import { afterAll, expect, test } from "bun:test"
import { makeAccountRootKey, makeIdentity, type Random } from "@trajectonomics/sync-core"
import type { Storage } from "../core/index"
import { selfHostedPlan } from "../core/index"
import { counterRandom } from "../core/test-people"
import { defaultJwksSource } from "../web/jwks"
import { createCalls } from "./calls"
import { configFrom } from "./config"
import { openDataStore } from "./data-dir"
import { createHandler } from "./handler"
import { createLive, type Live } from "./live"
import { createSqliteStorage, writesOf } from "./sqlite"
import { apiThrough } from "./test-api"
import { bundleFor, createSpace } from "./test-sync"
import { makeTempDir, removeTempDirs } from "./test-temp"

afterAll(removeTempDirs)

const TOKEN = "rollback-954-".repeat(3)
const NOW = 1_780_000_000_000

test("a core call that throws mid-way rolls back its writes, and announces nothing", async () => {
	const config = configFrom({ RELAY_DATA: makeTempDir(), RELAY_TOKEN: TOKEN })
	if (!config.ok) throw new Error(config.errors.join("; "))
	const store = openDataStore(config.config.dataDir)
	try {
		const real = createSqliteStorage(store.db)
		const failing: Storage = {
			...real,
			account: (accountId) => ({
				...real.account(accountId),
				setMembership: () => {
					throw new Error("membership write failed")
				},
			}),
		}
		const random: Random = counterRandom("rollback draws")
		const announced: unknown[] = []
		const live: Live = { ...createLive(), announce: (effects) => announced.push(effects) }
		const handler = createHandler({
			config: config.config,
			jwks: defaultJwksSource,
			calls: createCalls(store.db, failing, {
				config: { historyDays: 30, rateLimitPerHour: 10000 },
				plan: selfHostedPlan(null),
				random,
				clock: () => NOW,
			}),
			live,
			clock: () => NOW,
		})
		const api = apiThrough(handler, TOKEN)
		const identity = makeIdentity(counterRandom("rollback device"))
		const ark = makeAccountRootKey(counterRandom("rollback ark"))
		expect(
			(await api.call("PUT", "/v1/me/keys", bundleFor(identity, "local", ark, random))).status,
		).toBe(200)
		const writesBefore = writesOf(store.db)
		announced.length = 0

		await expect(createSpace(api, "local", identity, random)).rejects.toThrow("create answered 500")
		expect(real.spaceIds()).toEqual([])
		expect(writesOf(store.db)).toBe(writesBefore)
		expect(announced).toEqual([])
	} finally {
		store.db.close()
		store.lock.release()
	}
})
