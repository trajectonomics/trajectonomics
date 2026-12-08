import { afterAll, expect, test } from "bun:test"
import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { configFrom, type ServerConfig } from "./config"
import { startRelay } from "./server"
import { runTwoClients } from "./test-flow"
import { MARKER } from "./test-records"
import { makeTempDir, removeTempDirs } from "./test-temp"

afterAll(removeTempDirs)

const TOKEN = "two-clients-954-".repeat(3)
const LONG = 30_000

function configOf(dir: string): ServerConfig {
	const result = configFrom({ RELAY_DATA: dir, RELAY_PORT: "0", RELAY_TOKEN: TOKEN })
	if (!result.ok) throw new Error(result.errors.join("; "))
	return result.config
}

test(
	"two devices of one account share an encrypted space, and the disk holds no plaintext",
	async () => {
		const dir = makeTempDir()
		const relay = await startRelay(configOf(dir))
		const { firstCiphertext } = await runTwoClients(relay.url, TOKEN).finally(() => relay.stop())
		const files = ["relay.sqlite", "relay.sqlite-wal", "relay.sqlite-shm"]
			.map((name) => join(dir, name))
			.filter((path) => existsSync(path))
		const database = readFileSync(join(dir, "relay.sqlite"))
		expect(database.indexOf(firstCiphertext)).toBeGreaterThan(-1)
		for (const path of files) {
			expect(readFileSync(path).indexOf(Buffer.from(MARKER))).toBe(-1)
		}
	},
	LONG,
)
