import { Database } from "bun:sqlite"
import { describe, expect, test } from "bun:test"
import { type ScanSql, scanStorage } from "./storage-scan"

/** A `ScanSql` over an in-memory database: `exec` answers rows as objects of column values, as a Durable Object's does. */
function sqlOf(db: Database): ScanSql {
	return {
		exec: (query: string) => ({
			toArray: () => db.query<Record<string, unknown>, []>(query).all(),
		}),
	}
}

const bytes = (text: string): Uint8Array => new TextEncoder().encode(text)

describe("scanStorage", () => {
	test("a needle in a text column is a hit, once per row", () => {
		const db = new Database(":memory:")
		db.run("CREATE TABLE notes (id INTEGER PRIMARY KEY, body TEXT)")
		db.run("INSERT INTO notes (body) VALUES (?), (?), (?)", [
			"before MARKER-1234 after",
			"MARKER-1234 and MARKER-1234 again",
			"nothing here",
		])
		expect(scanStorage(sqlOf(db), ["MARKER-1234", "absent-needle-1"])).toEqual({
			tables: 1,
			rows: 3,
			hits: [2, 0],
		})
	})

	test("a needle is found in a blob by its UTF-8 bytes, at the start and at the end", () => {
		const db = new Database(":memory:")
		db.run("CREATE TABLE blobs (id INTEGER PRIMARY KEY, data BLOB)")
		const needle = "ünïcode-needle-🔑"
		const middle = new Uint8Array([0, 1, ...bytes(needle), 2, 3])
		const edges = new Uint8Array([...bytes(needle), 9, ...bytes(needle)])
		db.run("INSERT INTO blobs (data) VALUES (?), (?)", [middle, edges])
		expect(scanStorage(sqlOf(db), [needle, "missing-needle-99"])).toEqual({
			tables: 1,
			rows: 2,
			hits: [2, 0],
		})
	})

	test("a needle split across two columns is not a hit", () => {
		const db = new Database(":memory:")
		db.run("CREATE TABLE split (a TEXT, b TEXT)")
		db.run("INSERT INTO split (a, b) VALUES ('MARKER-', 'AAAA')")
		expect(scanStorage(sqlOf(db), ["MARKER-AAAA"])).toEqual({ tables: 1, rows: 1, hits: [0] })
	})

	test("two occurrences in one row count once", () => {
		const db = new Database(":memory:")
		db.run("CREATE TABLE twice (body TEXT)")
		db.run("INSERT INTO twice (body) VALUES ('needle-xyz-1 then needle-xyz-1')")
		expect(scanStorage(sqlOf(db), ["needle-xyz-1"])).toEqual({ tables: 1, rows: 1, hits: [1] })
	})

	test("tables named sqlite_* or _cf_* are never read", () => {
		const db = new Database(":memory:")
		db.run('CREATE TABLE "_cf_KV" (key TEXT, value TEXT)')
		db.run("INSERT INTO \"_cf_KV\" (key, value) VALUES ('k', 'needle-in-internal-table')")
		db.run("CREATE TABLE auto_items (id INTEGER PRIMARY KEY AUTOINCREMENT, body TEXT)")
		db.run("INSERT INTO auto_items (body) VALUES ('plain')")
		// `sqlite_sequence` now holds the name `auto_items`; a read of it would hit the second needle.
		expect(scanStorage(sqlOf(db), ["needle-in-internal-table", "auto_items"])).toEqual({
			tables: 1,
			rows: 1,
			hits: [0, 0],
		})
	})

	test("an empty table counts as a table with no rows", () => {
		const db = new Database(":memory:")
		db.run("CREATE TABLE empty_t (x TEXT)")
		expect(scanStorage(sqlOf(db), ["anything-at-all"])).toEqual({
			tables: 1,
			rows: 0,
			hits: [0],
		})
	})

	test("a database with no tables reads nothing", () => {
		expect(scanStorage(sqlOf(new Database(":memory:")), ["needle-no-tables"])).toEqual({
			tables: 0,
			rows: 0,
			hits: [0],
		})
	})

	test("numbers and nulls hold no text, so no needle hits them", () => {
		const db = new Database(":memory:")
		db.run("CREATE TABLE nums (n INTEGER, z TEXT)")
		db.run("INSERT INTO nums (n, z) VALUES (12345678901, NULL)")
		expect(scanStorage(sqlOf(db), ["12345678901"])).toEqual({ tables: 1, rows: 1, hits: [0] })
	})

	test("the result holds counts only, never a value", () => {
		const db = new Database(":memory:")
		db.run("CREATE TABLE secret (body TEXT)")
		db.run("INSERT INTO secret (body) VALUES ('needle-secret-value')")
		const result = scanStorage(sqlOf(db), ["needle-secret-value"])
		expect(Object.keys(result).sort()).toEqual(["hits", "rows", "tables"])
		expect(JSON.stringify(result)).not.toContain("needle-secret-value")
	})

	test("a table whose name needs quoting is read", () => {
		const db = new Database(":memory:")
		db.run('CREATE TABLE "odd""name" (body TEXT)')
		db.run('INSERT INTO "odd""name" (body) VALUES (\'needle-in-odd-name\')')
		expect(scanStorage(sqlOf(db), ["needle-in-odd-name"])).toEqual({
			tables: 1,
			rows: 1,
			hits: [1],
		})
	})

	test("an empty needle is refused, since it would hold in every row", () => {
		const db = new Database(":memory:")
		db.run("CREATE TABLE any (body TEXT)")
		expect(() => scanStorage(sqlOf(db), [""])).toThrow(TypeError)
	})
})
