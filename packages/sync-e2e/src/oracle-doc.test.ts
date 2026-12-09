import { Database } from "bun:sqlite"
import { afterAll, expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { compare } from "./oracle"
import { SKIP, TABLES } from "./oracle-read"
import { makeTempDir, removeTempDirs } from "./temp"

afterAll(() => removeTempDirs())

/** compare.py as `apps/openjot/docs/sync-screens.md` section 12.3 prints it. */
const doc = readFileSync(
	join(import.meta.dir, "..", "..", "..", "apps", "openjot", "docs", "sync-screens.md"),
	"utf8",
)

test("TABLES and SKIP match compare.py in sync-screens.md section 12.3, so the port cannot drift", () => {
	const tables = /TABLES = """([^"]+)"""/.exec(doc)?.[1]?.split(/\s+/).filter(Boolean)
	expect(tables).toEqual([...TABLES])
	const skip = /SKIP = (\{[^}]*\}[^}]*\}[^}]*\}[^}]*\}[^}]*\})/.exec(doc)?.[1] ?? ""
	const parsed = Object.fromEntries(
		[...skip.matchAll(/"(\w+)": \{([^}]*)\}/g)].map((match) => [
			match[1],
			[...(match[2] ?? "").matchAll(/"(\w+)"/g)].map((name) => name[1]).sort(),
		]),
	)
	const ours = Object.fromEntries(
		Object.entries(SKIP).map(([table, columns]) => [table, [...columns].sort()]),
	)
	expect(parsed).toEqual(ours)
})

/** A database with every compared table as `(id)`, plus `extra` columns on `records`, and one record row. */
function makeDb(path: string, extra: string, id: bigint): string {
	const db = new Database(path)
	// A throwaway fixture needs no fsync per statement; on a loaded disk that alone took seconds.
	db.run("PRAGMA journal_mode = MEMORY")
	db.run("PRAGMA synchronous = OFF")
	for (const table of TABLES) {
		const more = table === "records" ? extra : ""
		db.run(`CREATE TABLE "${table}" (id INTEGER${more})`)
	}
	db.run("CREATE TABLE sync_held_records (id TEXT)")
	db.run("CREATE TABLE sync_review (id TEXT)")
	db.query("INSERT INTO records (id) VALUES (?)").run(id)
	db.close()
	return path
}

test("a column only one phone has is a difference, not ignored", () => {
	const dir = makeTempDir("oracle-doc")
	const a = makeDb(join(dir, "a.sqlite3"), "", 1n)
	const b = makeDb(join(dir, "b.sqlite3"), ", added TEXT", 1n)
	const result = compare(a, b)
	expect(result.same).toBe(false)
	expect(result.report.some((line) => line.startsWith("records: the columns differ"))).toBe(true)
})

test("two 64-bit integers past 2^53 that differ are a difference", () => {
	const dir = makeTempDir("oracle-doc")
	const a = makeDb(join(dir, "a.sqlite3"), "", 9007199254740993n)
	const b = makeDb(join(dir, "b.sqlite3"), "", 9007199254740992n)
	expect(compare(a, b).same).toBe(false)
})
