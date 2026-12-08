import { afterAll, beforeAll, expect, test } from "bun:test"
import { type ChildProcess, spawn } from "node:child_process"
import { createRequire } from "node:module"
import { createServer } from "node:net"
import { dirname, join } from "node:path"
import { makeTempDir, removeTempDirs } from "../bun/test-temp"
import { createSqlStorage } from "../sql/storage"
import { durableSqlDb, migrateDurable } from "./sql"
import { testDurableSql } from "./test-durable-sql"
import { runScript } from "./test-script"

/**
 * The differential test: the same script runs under `wrangler dev` (workerd, a real Durable Object with
 * its SQLite) and over the fake, and the two transcripts must match. Wrangler runs under Node, since
 * Bun's `fetch` cannot drive it.
 */

const READY = /Ready on /
const READY_TIMEOUT_MS = 60_000

let child: ChildProcess | undefined
let port = 0
let readyLine = ""
let output = ""
const dataDir = makeTempDir()

afterAll(() => {
	child?.kill()
	removeTempDirs()
})

async function freePort(): Promise<number> {
	return new Promise((resolve, reject) => {
		const server = createServer()
		server.once("error", reject)
		server.listen(0, "127.0.0.1", () => {
			const address = server.address()
			server.close(() =>
				typeof address === "object" && address !== null
					? resolve(address.port)
					: reject(new Error("no port")),
			)
		})
	})
}

function wranglerBin(): string {
	const require = createRequire(import.meta.url)
	return join(dirname(require.resolve("wrangler/package.json")), "bin", "wrangler.js")
}

beforeAll(async () => {
	port = await freePort()
	child = spawn(
		"node",
		[
			wranglerBin(),
			"dev",
			"--config",
			join(import.meta.dir, "test-wrangler.jsonc"),
			"--ip",
			"127.0.0.1",
			"--port",
			String(port),
			"--persist-to",
			dataDir,
		],
		{ env: { ...process.env, WRANGLER_SEND_METRICS: "false" }, stdio: ["ignore", "pipe", "pipe"] },
	)
	const onData = (chunk: Buffer) => {
		output += chunk.toString()
		const line = output.split("\n").find((text) => READY.test(text))
		if (line !== undefined && readyLine === "") readyLine = line.trim()
	}
	child.stdout?.on("data", onData)
	child.stderr?.on("data", onData)
	const deadline = Date.now() + READY_TIMEOUT_MS
	while (readyLine === "" && Date.now() < deadline) await Bun.sleep(200)
	if (readyLine === "") throw new Error(`wrangler was not ready in time:\n${output}`)
	while (!(await answers()) && Date.now() < deadline) await Bun.sleep(200)
	if (!(await answers())) throw new Error(`wrangler did not answer in time:\n${output}`)
}, READY_TIMEOUT_MS + 5_000)

/** A probe under its own name, so it leaves no state behind for the real run. */
async function answers(): Promise<boolean> {
	try {
		return (await fetch(scriptUrl(crypto.randomUUID()))).ok
	} catch {
		return false
	}
}

function scriptUrl(name: string): string {
	return `http://127.0.0.1:${port}/?name=${encodeURIComponent(name)}`
}

test("the script's transcript under workerd matches the transcript over the fake", async () => {
	console.log(`wrangler: ${readyLine}`)
	const response = await fetch(scriptUrl(crypto.randomUUID()))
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
