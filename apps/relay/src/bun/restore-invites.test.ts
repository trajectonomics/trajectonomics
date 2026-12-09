import { afterAll, expect, test } from "bun:test"
import { join } from "node:path"
import { makeAccountRootKey, makeIdentity } from "@trajectonomics/sync-core"
import { counterRandom } from "../core/test-people"
import { backupDataDir } from "./backup"
import { configFrom, type ServerConfig } from "./config"
import { restoreDataDir } from "./restore"
import { startRelay, systemRandom } from "./server"
import { apiAt } from "./test-api"
import { bundleFor, createSpace, type Space } from "./test-sync"
import { makeTempDir, removeTempDirs } from "./test-temp"

afterAll(removeTempDirs)

const TOKEN = "restore-invites-1357-".repeat(2)
const ACCOUNT = "local"
const LONG = 30_000

function configOf(dir: string): ServerConfig {
	const result = configFrom({ RELAY_DATA: dir, RELAY_PORT: "0", RELAY_TOKEN: TOKEN })
	if (!result.ok) throw new Error(result.errors.join("; "))
	return result.config
}

test(
	"a restore keeps the unexpired invites its backup holds, with their expiry",
	async () => {
		const dir = makeTempDir()
		const backup = join(makeTempDir(), "backup.sqlite")
		const ark = makeAccountRootKey(counterRandom("invite ark"))
		const identity = makeIdentity(counterRandom("invite device"))
		const random = counterRandom("invite draws")
		const bundle = bundleFor(identity, ACCOUNT, ark, random)
		const inviteId = "e5".repeat(16)
		const expiresAt = Date.now() + 86_400_000

		const first = await startRelay(configOf(dir))
		let space!: Space
		try {
			const a = apiAt(first.url, TOKEN)
			await a.call("PUT", "/v1/me/keys", bundle)
			space = await createSpace(a, ACCOUNT, identity, random)
			const registered = await a.call("POST", `/v1/spaces/${space.id}/invites`, {
				invite_id: inviteId,
				role: "writer",
				expires_at: expiresAt,
			})
			expect(registered.status).toBe(200)
			backupDataDir(dir, backup)
		} finally {
			await first.stop()
		}

		expect(restoreDataDir(dir, backup, systemRandom)).toEqual({ spaces: 1, accounts: 1 })
		const second = await startRelay(configOf(dir))
		try {
			const listed = await apiAt(second.url, TOKEN).call<{
				invites: { invite_id: string; expires_at: number }[]
			}>("GET", `/v1/spaces/${space.id}/invites`)
			expect(listed.status).toBe(200)
			expect(listed.body.invites).toEqual([
				expect.objectContaining({ invite_id: inviteId, expires_at: expiresAt }),
			])
		} finally {
			await second.stop()
		}
	},
	LONG,
)
