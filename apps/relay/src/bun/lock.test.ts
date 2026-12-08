import { afterAll, expect, test } from "bun:test"
import { existsSync } from "node:fs"
import { join } from "node:path"
import { backupDataDir } from "./backup"
import { configFrom, type ServerConfig } from "./config"
import { RefusedError } from "./refused"
import { restoreDataDir } from "./restore"
import { startRelay, systemRandom } from "./server"
import { spawnServe } from "./test-child"
import { makeTempDir, removeTempDirs } from "./test-temp"

afterAll(removeTempDirs)

const LONG = 30_000

function configOf(dir: string): ServerConfig {
	const result = configFrom({ RELAY_DATA: dir, RELAY_PORT: "0" })
	if (!result.ok) throw new Error(result.errors.join("; "))
	return result.config
}

test(
	"a second start on the same directory is refused while the first runs, and succeeds after stop",
	async () => {
		const dir = makeTempDir()
		const first = await startRelay(configOf(dir))
		try {
			await expect(startRelay(configOf(dir))).rejects.toBeInstanceOf(RefusedError)
			await expect(startRelay(configOf(dir))).rejects.toThrow(/another relay holds/)
		} finally {
			await first.stop()
		}
		const second = await startRelay(configOf(dir))
		try {
			expect(second.port).toBeGreaterThan(0)
		} finally {
			await second.stop()
		}
	},
	LONG,
)

test(
	"a server killed with SIGKILL leaves the lock free, so the next start succeeds",
	async () => {
		const dir = makeTempDir()
		const child = await spawnServe(dir)
		try {
			child.proc.kill("SIGKILL")
			await child.proc.exited
		} finally {
			child.proc.kill("SIGKILL")
		}
		const next = await startRelay(configOf(dir))
		try {
			expect(next.port).toBeGreaterThan(0)
		} finally {
			await next.stop()
		}
	},
	LONG,
)

test(
	"a restore is refused while a server in another process holds the directory",
	async () => {
		const dir = makeTempDir()
		const seed = await startRelay(configOf(dir))
		await seed.stop()
		const backup = join(makeTempDir(), "backup.sqlite")
		const child = await spawnServe(dir)
		try {
			backupDataDir(dir, backup)
			expect(() => restoreDataDir(dir, backup, systemRandom)).toThrow(/another relay holds/)
			expect(existsSync(join(dir, "RESTORING"))).toBe(false)
		} finally {
			child.proc.kill("SIGTERM")
			await child.proc.exited
		}
	},
	LONG,
)
