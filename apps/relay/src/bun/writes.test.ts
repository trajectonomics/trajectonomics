import { afterAll, expect, test } from "bun:test"
import { join } from "node:path"
import { makeAccountRootKey, makeIdentity } from "@trajectonomics/sync-core"
import { counterRandom } from "../core/test-people"
import { configFrom } from "./config"
import { startRelay } from "./server"
import { openDatabase, writesOf } from "./sqlite"
import { apiAt } from "./test-api"
import { changeFor, type Plain } from "./test-records"
import { bundleFor, createSpace } from "./test-sync"
import { makeTempDir, removeTempDirs } from "./test-temp"

afterAll(removeTempDirs)

const TOKEN = "writes-954-".repeat(4)
const ACCOUNT = "local"
const LONG = 30_000

test(
	"a pull leaves the write count where it was, and a push raises it by one",
	async () => {
		const dir = makeTempDir()
		const config = configFrom({ RELAY_DATA: dir, RELAY_PORT: "0", RELAY_TOKEN: TOKEN })
		if (!config.ok) throw new Error(config.errors.join("; "))
		const relay = await startRelay(config.config)
		const counted = openDatabase(join(dir, "relay.sqlite"))
		try {
			const a = apiAt(relay.url, TOKEN)
			const identity = makeIdentity(counterRandom("writes device"))
			const ark = makeAccountRootKey(counterRandom("writes ark"))
			const random = counterRandom("writes draws")
			expect(
				(await a.call("PUT", "/v1/me/keys", bundleFor(identity, ACCOUNT, ark, random))).status,
			).toBe(200)
			const space = await createSpace(a, ACCOUNT, identity, random)
			const before = writesOf(counted)

			const pulled = await a.call("POST", `/v1/spaces/${space.id}/pull`, { cursor: 0, limit: 10 })
			expect(pulled.status).toBe(200)
			expect(writesOf(counted)).toBe(before)

			const plain: Plain = { type: "note", id: "n1", fields: { text: "counted once" } }
			const sealed = changeFor(space, { identity, account: ACCOUNT }, plain, 0, random)
			const pushed = await a.call("POST", `/v1/spaces/${space.id}/push`, {
				changes: [sealed.wire],
			})
			expect(pushed.status).toBe(200)
			expect(writesOf(counted)).toBe(before + 1)
		} finally {
			counted.close()
			await relay.stop()
		}
	},
	LONG,
)
