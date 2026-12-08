import { Database } from "bun:sqlite"
import { describe, expect, test } from "bun:test"
import { existsSync, mkdirSync, rmSync } from "node:fs"
import { join } from "node:path"
import { isAppError } from "../../errors"
import { ensureDailyCopy } from "./copy"
import { freshHome } from "./session-testing"

const NOW = Date.parse("2026-01-02T12:00:00.000Z")

describe("a failed daily copy", () => {
	test("is sync_copy_failed, leaves no copy behind, and the next call makes it", () => {
		const home = freshHome()
		const db = new Database(join(home, "traj.db"))
		const copy = join(home, "sync", "copies", "2026-01-02.db")
		// A directory at the temporary path makes the copy fail before it writes anything.
		mkdirSync(`${copy}.tmp`, { recursive: true })
		const failed = ensureDailyCopy(home, db, NOW)
		expect(isAppError(failed) ? failed.body.code : undefined).toBe("sync_copy_failed")
		expect(existsSync(copy)).toBe(false)
		rmSync(`${copy}.tmp`, { recursive: true })
		expect(ensureDailyCopy(home, db, NOW)).toBeUndefined()
		expect(existsSync(copy)).toBe(true)
		expect(existsSync(`${copy}.tmp`)).toBe(false)
		db.close()
	})
})
