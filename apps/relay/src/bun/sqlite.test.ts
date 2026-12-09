import { afterAll, expect, test } from "bun:test"
import { join } from "node:path"
import { storageContract } from "../core/storage-contract"
import { MIGRATIONS } from "../sql/schema"
import { createSqliteStorage, openDatabase, writesOf } from "./sqlite"
import { makeTempDir, removeTempDirs } from "./test-temp"

afterAll(removeTempDirs)

storageContract("sqlite", () =>
	createSqliteStorage(openDatabase(join(makeTempDir(), "relay.sqlite"))),
)

test("reopening a database keeps its rows and its write count, and does not migrate twice", () => {
	const path = join(makeTempDir(), "relay.sqlite")
	const first = openDatabase(path)
	first.run("UPDATE meta SET value = 7 WHERE key = 'writes'")
	first.close()
	const second = openDatabase(path)
	expect(writesOf(second)).toBe(7)
	expect(
		second.query<{ user_version: number }, []>("PRAGMA user_version").get()?.user_version,
	).toBe(MIGRATIONS.length)
	second.close()
})
