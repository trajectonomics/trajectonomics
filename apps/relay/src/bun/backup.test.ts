import { Database } from "bun:sqlite"
import { afterAll, expect, test } from "bun:test"
import { existsSync } from "node:fs"
import { join } from "node:path"
import { MIGRATIONS } from "../sql/schema"
import { backupDataDir } from "./backup"
import { configFrom } from "./config"
import { startRelay } from "./server"
import { makeTempDir, removeTempDirs } from "./test-temp"

afterAll(removeTempDirs)

function userVersionOf(path: string): number | undefined {
	const db = new Database(path, { readonly: true })
	try {
		return db.query<{ user_version: number }, []>("PRAGMA user_version").get()?.user_version
	} finally {
		db.close()
	}
}

test("a backup is refused for a schema this relay doesn't know, and the database is left as it was", () => {
	const dir = makeTempDir()
	const raw = new Database(join(dir, "relay.sqlite"), { create: true })
	raw.exec("CREATE TABLE meta (key TEXT PRIMARY KEY, value INTEGER); PRAGMA user_version = 99")
	raw.close()
	const file = join(makeTempDir(), "backup.sqlite")
	expect(() => backupDataDir(dir, file)).toThrow(/its schema is 99/)
	expect(existsSync(file)).toBe(false)
	expect(userVersionOf(join(dir, "relay.sqlite"))).toBe(99)
})

test("a backup of a served database is a copy at the same schema, and the live file is not migrated", async () => {
	const dir = makeTempDir()
	const result = configFrom({ RELAY_DATA: dir, RELAY_PORT: "0", RELAY_TOKEN: "b".repeat(40) })
	if (!result.ok) throw new Error(result.errors.join("; "))
	const relay = await startRelay(result.config)
	try {
		const file = join(makeTempDir(), "backup.sqlite")
		backupDataDir(dir, file)
		expect(userVersionOf(file)).toBe(MIGRATIONS.length)
		expect(userVersionOf(join(dir, "relay.sqlite"))).toBe(MIGRATIONS.length)
	} finally {
		await relay.stop()
	}
}, 30_000)
