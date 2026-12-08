import { afterAll, describe, expect, test } from "bun:test"
import { copyFileSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { makeAccountRootKey, makeIdentity } from "@trajectonomics/sync-core"
import { counterRandom } from "../core/test-people"
import { backupDataDir } from "./backup"
import { configFrom, type ServerConfig } from "./config"
import { RefusedError } from "./refused"
import { type Relay, startRelay } from "./server"
import { bundleFor } from "./test-sync"
import { makeTempDir, removeTempDirs } from "./test-temp"

afterAll(removeTempDirs)

const TOKEN = "s".repeat(40)

function configIn(dir: string): ServerConfig {
	const result = configFrom({ RELAY_DATA: dir, RELAY_PORT: "0", RELAY_TOKEN: TOKEN })
	if (!result.ok) throw new Error(result.errors.join("; "))
	return result.config
}

/** One request that changes a row: the local account's key bundle, signed by its own device. */
async function writeOnce(url: string): Promise<void> {
	const identity = makeIdentity(counterRandom("state device"))
	const ark = makeAccountRootKey(counterRandom("state ark"))
	const bundle = bundleFor(identity, "local", ark, counterRandom("state draws"))
	const reply = await fetch(`${url}/v1/me/keys`, {
		method: "PUT",
		headers: { authorization: `Bearer ${TOKEN}`, "content-type": "application/json" },
		body: JSON.stringify(bundle),
	})
	expect(reply.status).toBe(200)
}

function stateOf(dir: string): unknown {
	return JSON.parse(readFileSync(join(dir, "relay.state"), "utf8"))
}

/** Runs `use` against a started relay, and stops it whether or not `use` fails. */
async function withRelay(dir: string, use: (relay: Relay) => Promise<void>): Promise<void> {
	const relay = await startRelay(configIn(dir))
	try {
		await use(relay)
	} finally {
		await relay.stop()
	}
}

describe("the clean-shutdown record", () => {
	test("a clean stop records the write count, and a start over it succeeds", async () => {
		const dir = makeTempDir()
		await withRelay(dir, async (relay) => {
			await writeOnce(relay.url)
			await writeOnce(relay.url)
		})
		expect(stateOf(dir)).toEqual({ writes: 2 })
		await withRelay(dir, async () => {})
	})

	test("a directory mid-restore refuses a start", async () => {
		const dir = makeTempDir()
		writeFileSync(join(dir, "RESTORING"), "x")
		await expect(startRelay(configIn(dir))).rejects.toBeInstanceOf(RefusedError)
		await expect(startRelay(configIn(dir))).rejects.toThrow(/mid-restore/)
	})

	test("a database older than the last clean stop refuses a start", async () => {
		const dir = makeTempDir()
		const backup = join(makeTempDir(), "before.sqlite")
		await withRelay(dir, async (relay) => {
			backupDataDir(dir, backup)
			await writeOnce(relay.url)
		})
		copyFileSync(backup, join(dir, "relay.sqlite"))
		await expect(startRelay(configIn(dir))).rejects.toThrow(
			/older than the one this relay last shut down/,
		)
	})

	test("a crash leaves an older record, and a start over it succeeds", async () => {
		const dir = makeTempDir()
		await withRelay(dir, async (relay) => {
			await writeOnce(relay.url)
		})
		writeFileSync(join(dir, "relay.state"), JSON.stringify({ writes: 0 }))
		await withRelay(dir, async () => {})
	})
})
