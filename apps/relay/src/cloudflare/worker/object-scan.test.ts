import { Database } from "bun:sqlite"
import { expect, test } from "bun:test"
import { scanObjectStorage } from "./object-scan"

/** An object's storage scan is refused while its restore is under way, as every other call on it is (ADR 0003). */

function sqlWithMarker() {
	const db = new Database(":memory:")
	db.run("CREATE TABLE notes (body TEXT)")
	db.run("INSERT INTO notes (body) VALUES ('MARKER-OBJECT-SCAN')")
	return { exec: (query: string) => db.query<Record<string, unknown>, []>(query).iterate() }
}

test("a scan of an open object counts the needle", () => {
	const scan = scanObjectStorage({ restoring: false }, sqlWithMarker(), ["MARKER-OBJECT-SCAN"])
	expect(scan.hits).toEqual([1])
})

test("a scan of a restoring object is refused before any row is read", () => {
	const sql = sqlWithMarker()
	let reads = 0
	const counting = {
		exec: (query: string) => {
			reads += 1
			return sql.exec(query)
		},
	}
	expect(() => scanObjectStorage({ restoring: true }, counting, ["MARKER-OBJECT-SCAN"])).toThrow()
	expect(reads).toBe(0)
})
