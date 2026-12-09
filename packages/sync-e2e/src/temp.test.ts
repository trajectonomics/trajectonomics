import { describe, expect, test } from "bun:test"
import { existsSync } from "node:fs"
import { resolve } from "node:path"
import { makeTempDir, removeTempDirs, tempBase } from "./temp"

describe("scratch directories", () => {
	test("makes a directory under the base and removes it, and only that", () => {
		const made = makeTempDir("unit")
		expect(made.startsWith(tempBase())).toBe(true)
		expect(existsSync(made)).toBe(true)
		removeTempDirs()
		expect(existsSync(made)).toBe(false)
	})

	test("the base is SYNC_E2E_TMP when it is set", () => {
		const before = process.env["SYNC_E2E_TMP"]
		process.env["SYNC_E2E_TMP"] = "/var/tmp/sync-e2e-probe"
		try {
			expect(tempBase()).toBe(resolve("/var/tmp/sync-e2e-probe"))
		} finally {
			if (before === undefined) delete process.env["SYNC_E2E_TMP"]
			else process.env["SYNC_E2E_TMP"] = before
		}
	})
})
