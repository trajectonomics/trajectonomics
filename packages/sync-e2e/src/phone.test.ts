import { afterAll, describe, expect, test } from "bun:test"
import { chmodSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { Phone } from "./phone"
import { failureOf } from "./phone-reply"
import { phoneEnv } from "./phone-run"
import { PhoneError } from "./phone-types"
import { makeTempDir, removeTempDirs } from "./temp"

const SINK = "http://127.0.0.1:9"

/**
 * A stand-in for `sync-phone`, so the harness's plumbing is tested without the binary. It echoes what
 * it was given, fails `sql` when told to, and refuses a `usage` command with exit 2.
 */
const FAKE = `#!${process.execPath}
const [dir, command] = process.argv.slice(-2)
const stdin = await Bun.stdin.text()
const input = stdin.trim() === "" ? {} : JSON.parse(stdin)
if (command === "usage") {
  console.error("sync-phone: the input is not an object")
  console.log(JSON.stringify({ ok: false, error: "usage" }))
  process.exit(2)
}
if (command === "sql" && input.sql === "bad") {
  console.log(JSON.stringify({ ok: false, error: "sql-failed" }))
  process.exit(1)
}
console.error("a log line")
const relayKeys = Object.keys(process.env).filter((name) => name.startsWith("RELAY_"))
console.log(JSON.stringify({ ok: true, dir, input, proxy: process.env.HTTP_PROXY, noProxy: process.env.NO_PROXY, relayKeys }))
process.exit(0)
`

function fakeBinary(): string {
	const path = join(makeTempDir("fake-phone"), "sync-phone")
	writeFileSync(path, FAKE)
	chmodSync(path, 0o755)
	return path
}

afterAll(() => removeTempDirs())

describe("a phone", () => {
	test("sends its input on stdin, points every proxy variable at the sink, and drops RELAY_*", async () => {
		process.env["RELAY_PROBE"] = "must-not-reach-the-phone"
		try {
			const dir = makeTempDir("phone-a")
			const phone = new Phone(dir, fakeBinary(), SINK)
			const result = await phone.run("status", { token: "t" })
			expect(result.exit).toBe(0)
			expect(result.reply?.["input"]).toEqual({ token: "t" })
			expect(result.reply?.["dir"]).toBe(dir)
			expect(result.reply?.["proxy"]).toBe(SINK)
			expect(result.reply?.["noProxy"]).toBe("127.0.0.1,localhost")
			expect(result.reply?.["relayKeys"]).not.toContain("RELAY_PROBE")
			expect(phone.log()).toContain("a log line")
			expect(phone.dbPath).toBe(join(dir, "moojot.sqlite3"))
		} finally {
			delete process.env["RELAY_PROBE"]
		}
	})

	test("a refusal with exit 1 throws PhoneError with the fixed code, and tryRun reports it", async () => {
		const phone = new Phone(makeTempDir("phone-b"), fakeBinary(), SINK)
		const refused = await phone.tryRun("sql", { sql: "bad" })
		expect(refused).toMatchObject({ ok: false, exit: 1, code: "sql-failed" })
		let caught: unknown
		try {
			await phone.sql("bad")
		} catch (error) {
			caught = error
		}
		expect(caught).toBeInstanceOf(PhoneError)
		expect((caught as PhoneError).code).toBe("sql-failed")
	})

	test("a usage error with exit 2 is refused with its stderr", async () => {
		const phone = new Phone(makeTempDir("phone-c"), fakeBinary(), SINK)
		const refused = await phone.tryRun("usage")
		expect(refused).toMatchObject({ ok: false, exit: 2, code: "usage" })
		expect(refused.ok ? "" : refused.stderr).toContain("not an object")
	})

	test("maps each exit code to its error: a usage error, a reply's code, or the exit alone", () => {
		const reply = (exit: number, error?: string) => ({
			exit,
			reply: error === undefined ? undefined : { ok: false, error },
			stderr: "why\n",
		})
		expect(failureOf("sql", reply(2)).code).toBe("usage")
		expect(failureOf("sql", reply(1, "record-failed")).code).toBe("record-failed")
		expect(failureOf("sql", reply(1)).code).toBe("exit-1")
		expect(failureOf("sql", reply(137)).message).toContain("exited 137: why")
	})

	test("PHONE env sets every proxy variable in both cases and keeps the rest of the parent", () => {
		const env = phoneEnv({ http_proxy: "old", RELAY_TOKEN: "t", PATH: "/bin" }, SINK)
		for (const name of [
			"HTTP_PROXY",
			"http_proxy",
			"HTTPS_PROXY",
			"https_proxy",
			"ALL_PROXY",
			"all_proxy",
		]) {
			expect(env[name]).toBe(SINK)
		}
		expect(env["NO_PROXY"]).toBe("127.0.0.1,localhost")
		expect(env["no_proxy"]).toBe("127.0.0.1,localhost")
		expect(env["PATH"]).toBe("/bin")
		expect(env).not.toHaveProperty("RELAY_TOKEN")
	})
})
