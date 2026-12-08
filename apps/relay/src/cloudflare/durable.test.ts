import { afterAll, beforeAll, expect, test } from "bun:test"
import { join } from "node:path"
import { removeTempDirs } from "../bun/test-temp"
import { createSqlStorage } from "../sql/storage"
import { durableSqlDb, migrateDurable } from "./sql"
import { testDurableSql } from "./test-durable-sql"
import { runScript } from "./test-script"
import { startWranglerDev, type WranglerDev } from "./test-wrangler-dev"

/**
 * The differential test: the same script runs under `wrangler dev` (workerd, a real Durable Object with
 * its SQLite) and over the fake, and the two transcripts must match.
 */

let dev: WranglerDev | undefined

beforeAll(async () => {
	dev = await startWranglerDev({
		config: join(import.meta.dir, "test-wrangler.jsonc"),
		ready: async (url) => (await fetch(scriptUrl(url, crypto.randomUUID()))).ok,
	})
}, 120_000)

afterAll(() => {
	dev?.stop()
	removeTempDirs()
})

function scriptUrl(base: string, name: string): string {
	return `${base}/?name=${encodeURIComponent(name)}`
}

test("the script's transcript under workerd matches the transcript over the fake", async () => {
	const running = dev
	if (running === undefined) throw new Error("wrangler did not start")
	console.log(`wrangler: ${running.readyLine}`)
	const response = await fetch(scriptUrl(running.url, crypto.randomUUID()))
	expect(response.status).toBe(200)
	const fromWorker = await response.json()

	const fake = testDurableSql()
	migrateDurable(fake, fake.transaction)
	const expected = JSON.parse(JSON.stringify(runScript(createSqlStorage(durableSqlDb(fake)))))
	const bytes = JSON.stringify(expected).length
	console.log(`transcript: ${expected.length} reads, ${bytes} bytes compared`)
	expect(expected.length).toBeGreaterThan(30)
	expect(fromWorker).toEqual(expected)
}, 120_000)
