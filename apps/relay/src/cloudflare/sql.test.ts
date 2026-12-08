import { describe, expect, test } from "bun:test"
import { storageContract } from "../core/storage-contract"
import { MIGRATIONS } from "../sql/schema"
import { createSqlStorage } from "../sql/storage"
import { durableSqlDb, migrateDurable } from "./sql"
import { testDurableSql } from "./test-durable-sql"

function migrated() {
	const fake = testDurableSql()
	migrateDurable(fake, fake.transaction)
	return fake
}

storageContract("durable object sql", () => createSqlStorage(durableSqlDb(migrated())))

describe("migrateDurable", () => {
	test("migrating a migrated database is a no-op", () => {
		const fake = migrated()
		migrateDurable(fake, fake.transaction)
		const versions = fake.exec("SELECT version FROM relay_schema").toArray()
		expect(versions).toEqual([{ version: MIGRATIONS.length }])
	})

	test("a stored version past the schema throws, as Bun's migrate does", () => {
		const fake = testDurableSql()
		migrateDurable(fake, fake.transaction)
		fake.exec("DELETE FROM relay_schema")
		fake.exec("INSERT INTO relay_schema (version) VALUES (?)", MIGRATIONS.length + 1)
		expect(() => migrateDurable(fake, fake.transaction)).toThrow(
			`the database is at schema ${MIGRATIONS.length + 1}; this relay reads up to ${MIGRATIONS.length}`,
		)
	})

	test("the fake refuses PRAGMA user_version, so a store that uses one fails here", () => {
		const fake = testDurableSql()
		expect(() => fake.exec("PRAGMA user_version")).toThrow("not authorized: SQLITE_AUTH")
		expect(() => fake.exec("  pragma user_version = 1")).toThrow("not authorized: SQLITE_AUTH")
		expect(() => fake.exec("BEGIN")).toThrow("not authorized: SQLITE_AUTH")
	})
})
