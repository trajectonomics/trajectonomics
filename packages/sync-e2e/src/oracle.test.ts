import { Database } from "bun:sqlite"
import { afterAll, describe, expect, test } from "bun:test"
import { join } from "node:path"
import { compare } from "./oracle"
import { TABLES } from "./oracle-read"
import { makeTempDir, removeTempDirs } from "./temp"

type Row = (string | number | null)[]

/**
 * A phone database with every compared table, each two columns (`id`, `note`) plus `uses_shared_album`
 * on `accounts`, and the two sync tables, filled from `rows`.
 */
function makeDb(path: string, rows: Readonly<Record<string, readonly Row[]>>): string {
	const db = new Database(path)
	// A throwaway fixture needs no fsync per statement; on a loaded disk that alone took seconds.
	db.run("PRAGMA journal_mode = MEMORY")
	db.run("PRAGMA synchronous = OFF")
	for (const table of TABLES) {
		const extra = table === "accounts" ? ", uses_shared_album INTEGER" : ""
		db.run(`CREATE TABLE "${table}" (id TEXT, note TEXT${extra})`)
	}
	db.run("CREATE TABLE sync_held_records (id TEXT)")
	db.run("CREATE TABLE sync_review (id TEXT)")
	for (const [table, values] of Object.entries(rows)) {
		for (const row of values) {
			const marks = row.map(() => "?").join(", ")
			db.query(`INSERT INTO "${table}" VALUES (${marks})`).run(...row)
		}
	}
	db.close()
	return path
}

/** A fresh scratch directory for one test. Made inside the test, since Bun loads every file before it runs any. */
const scratch = (): string => makeTempDir("oracle")
afterAll(() => removeTempDirs())

describe("the oracle", () => {
	test("two databases with the same rows are the same, and a skipped column is ignored", () => {
		const a = makeDb(join(scratch(), "same-a.sqlite3"), {
			records: [["r1", "memo"]],
			accounts: [["bank", "x", 0]],
		})
		const b = makeDb(join(scratch(), "same-b.sqlite3"), {
			records: [["r1", "memo"]],
			accounts: [["bank", "x", 1]],
		})
		const result = compare(a, b)
		expect(result.same).toBe(true)
		expect(result.report.at(-1)).toBe("SAME")
	})

	test("a changed row is a difference, named by its table, on both sides", () => {
		const a = makeDb(join(scratch(), "changed-a.sqlite3"), { records: [["r1", "memo a"]] })
		const b = makeDb(join(scratch(), "changed-b.sqlite3"), { records: [["r1", "memo b"]] })
		const result = compare(a, b)
		expect(result.same).toBe(false)
		expect(result.report).toContain("records: A 1 B 1 differ 2")
		expect(
			result.report.some((line) => line.startsWith("  only A") && line.includes("memo a")),
		).toBe(true)
		expect(
			result.report.some((line) => line.startsWith("  only B") && line.includes("memo b")),
		).toBe(true)
	})

	test("a duplicate row is a difference, though a set would call the tables equal", () => {
		const a = makeDb(join(scratch(), "dup-a.sqlite3"), { records: [["r1", "x"]] })
		const b = makeDb(join(scratch(), "dup-b.sqlite3"), {
			records: [
				["r1", "x"],
				["r1", "x"],
			],
		})
		const result = compare(a, b)
		expect(result.same).toBe(false)
		expect(result.report).toContain("records: A 1 B 2 differ 1")
	})

	test("held and review counts are reported for each phone, in A then B order", () => {
		const a = makeDb(join(scratch(), "held-a.sqlite3"), { sync_held_records: [["h1"]] })
		const b = makeDb(join(scratch(), "held-b.sqlite3"), { sync_review: [["v1"], ["v2"]] })
		const result = compare(a, b)
		expect(result.held).toEqual([1, 0])
		expect(result.review).toEqual([0, 2])
	})
})
