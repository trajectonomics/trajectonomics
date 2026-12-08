import { afterAll, expect, test } from "bun:test"
import { existsSync, mkdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { runCli } from "./cli"
import { spawnServe } from "./test-child"
import { makeTempDir, removeTempDirs } from "./test-temp"

afterAll(removeTempDirs)

const TOKEN = "cli-954-".repeat(5)
const LONG = 30_000

test(
	"bad usage and bad config exit 2, and a restore from a missing file exits 1",
	async () => {
		const dir = makeTempDir()
		expect(await runCli(["nonsense"], {})).toBe(2)
		expect(await runCli(["backup"], { RELAY_DATA: dir })).toBe(2)
		expect(await runCli(["serve"], { RELAY_DATA: dir, RELAY_HOST: "0.0.0.0" })).toBe(2)
		expect(await runCli(["restore", join(dir, "absent.sqlite")], { RELAY_DATA: dir })).toBe(1)
		expect(existsSync(join(dir, "RESTORING"))).toBe(false)
	},
	LONG,
)

test(
	"the serve command answers, and on SIGTERM writes the clean-shutdown record and exits 0",
	async () => {
		const dir = makeTempDir()
		const child = await spawnServe(dir, { RELAY_TOKEN: TOKEN })
		try {
			expect((await fetch(`${child.url}/healthz`)).status).toBe(200)
			child.proc.kill("SIGTERM")
			expect(await child.proc.exited).toBe(0)
		} finally {
			child.proc.kill("SIGKILL")
		}
		expect(JSON.parse(readFileSync(join(dir, "relay.state"), "utf8"))).toEqual({ writes: 0 })
	},
	LONG,
)

test(
	"the serve command refuses a second server on the same directory with exit 1",
	async () => {
		const dir = makeTempDir()
		const first = await spawnServe(dir, { RELAY_TOKEN: TOKEN })
		try {
			const second = Bun.spawn([process.execPath, join(import.meta.dir, "cli.ts"), "serve"], {
				env: { ...process.env, RELAY_DATA: dir, RELAY_PORT: "0", RELAY_TOKEN: TOKEN },
				stderr: "pipe",
			})
			expect(await second.exited).toBe(1)
			expect(await new Response(second.stderr).text()).toContain("another relay holds")
			first.proc.kill("SIGTERM")
			expect(await first.proc.exited).toBe(0)
		} finally {
			first.proc.kill("SIGKILL")
		}
	},
	LONG,
)

test(
	"a stop that cannot record its clean shutdown exits 1",
	async () => {
		const dir = makeTempDir()
		mkdirSync(join(dir, "relay.state.tmp"))
		const child = await spawnServe(dir, { RELAY_TOKEN: TOKEN })
		try {
			child.proc.kill("SIGTERM")
			expect(await child.proc.exited).toBe(1)
		} finally {
			child.proc.kill("SIGKILL")
		}
	},
	LONG,
)
