import { afterAll, expect, test } from "bun:test"
import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { runCli } from "./cli"
import { makeTempDir, removeTempDirs } from "./test-temp"

afterAll(removeTempDirs)

const TOKEN = "cli-954-".repeat(5)
const CLI = join(import.meta.dir, "cli.ts")

test("bad usage and bad config exit 2, and a restore from a missing file exits 1", async () => {
	const dir = makeTempDir()
	expect(await runCli(["nonsense"], {})).toBe(2)
	expect(await runCli(["backup"], { RELAY_DATA: dir })).toBe(2)
	expect(await runCli(["serve"], { RELAY_DATA: dir, RELAY_HOST: "0.0.0.0" })).toBe(2)
	expect(await runCli(["restore", join(dir, "absent.sqlite")], { RELAY_DATA: dir })).toBe(1)
	expect(existsSync(join(dir, "RESTORING"))).toBe(false)
})

test("the serve command prints its address, answers, and on SIGTERM writes the clean-shutdown record", async () => {
	const dir = makeTempDir()
	const proc = Bun.spawn([process.execPath, CLI, "serve"], {
		env: { ...process.env, RELAY_DATA: dir, RELAY_PORT: "0", RELAY_TOKEN: TOKEN },
		stdout: "pipe",
		stderr: "pipe",
	})
	const line = await firstLine(proc.stdout)
	const match = /^relay listening on (\S+) \(mode none\)$/.exec(line)
	expect(match).not.toBeNull()
	const url = match?.[1] ?? ""
	expect((await fetch(`${url}/healthz`)).status).toBe(200)
	proc.kill("SIGTERM")
	expect(await proc.exited).toBe(0)
	expect(JSON.parse(readFileSync(join(dir, "relay.state"), "utf8"))).toEqual({ writes: 0 })
})

test("the serve command refuses a second server on the same directory with exit 1", async () => {
	const dir = makeTempDir()
	const first = Bun.spawn([process.execPath, CLI, "serve"], {
		env: { ...process.env, RELAY_DATA: dir, RELAY_PORT: "0", RELAY_TOKEN: TOKEN },
		stdout: "pipe",
	})
	await firstLine(first.stdout)
	const second = Bun.spawn([process.execPath, CLI, "serve"], {
		env: { ...process.env, RELAY_DATA: dir, RELAY_PORT: "0", RELAY_TOKEN: TOKEN },
		stderr: "pipe",
	})
	expect(await second.exited).toBe(1)
	expect(await new Response(second.stderr).text()).toContain("another relay holds")
	first.kill("SIGTERM")
	expect(await first.exited).toBe(0)
})

/** The first line a stream prints, read as it arrives. */
async function firstLine(stream: ReadableStream<Uint8Array>): Promise<string> {
	const reader = stream.getReader()
	const decoder = new TextDecoder()
	let text = ""
	while (!text.includes("\n")) {
		const chunk = await reader.read()
		if (chunk.done) break
		text += decoder.decode(chunk.value)
	}
	reader.releaseLock()
	return text.split("\n")[0] ?? ""
}
