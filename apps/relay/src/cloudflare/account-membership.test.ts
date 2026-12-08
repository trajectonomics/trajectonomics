import { expect, test } from "bun:test"
import { createSqlStorage } from "../sql/storage"
import { applyMembership, ownedCount } from "./account-membership"
import { ensureObjectSchema } from "./object-schema"
import { ACCOUNT_OBJECT_TABLES } from "./object-state"
import { durableSqlDb } from "./sql"
import { testDurableSql } from "./test-durable-sql"

const SPACE = "a".repeat(32)
const OTHER = "b".repeat(32)

/** One account's store over a fresh object database. */
function accountStore() {
	const sql = testDurableSql()
	ensureObjectSchema(sql, sql.transaction, ACCOUNT_OBJECT_TABLES)
	const db = durableSqlDb(sql)
	return { db, store: createSqlStorage(db).account("acc-ana") }
}

test("a delivery with no stored stamp is applied, and listed with its stamp", () => {
	const { db, store } = accountStore()
	expect(applyMembership(db, store, SPACE, "owner", { epoch: 0, clock: 1 })).toBe("applied")
	expect(store.spaces()).toEqual([{ space_id: SPACE, role: "owner" }])
})

test("a repeated or older delivery changes nothing", () => {
	const { db, store } = accountStore()
	applyMembership(db, store, SPACE, "writer", { epoch: 0, clock: 5 })
	expect(applyMembership(db, store, SPACE, "reader", { epoch: 0, clock: 5 })).toBe("stale")
	expect(applyMembership(db, store, SPACE, "reader", { epoch: 0, clock: 4 })).toBe("stale")
	expect(store.spaces()).toEqual([{ space_id: SPACE, role: "writer" }])
})

test("a newer clock in the same epoch replaces the role", () => {
	const { db, store } = accountStore()
	applyMembership(db, store, SPACE, "writer", { epoch: 0, clock: 5 })
	expect(applyMembership(db, store, SPACE, "reader", { epoch: 0, clock: 6 })).toBe("applied")
	expect(store.spaces()).toEqual([{ space_id: SPACE, role: "reader" }])
})

test("a newer epoch wins even with a lower clock, so a pre-restore delivery never undoes a post-restore one", () => {
	const { db, store } = accountStore()
	applyMembership(db, store, SPACE, "owner", { epoch: 1, clock: 9 })
	expect(applyMembership(db, store, SPACE, "reader", { epoch: 2, clock: 1 })).toBe("applied")
	expect(applyMembership(db, store, SPACE, "owner", { epoch: 1, clock: 99 })).toBe("stale")
	expect(store.spaces()).toEqual([{ space_id: SPACE, role: "reader" }])
})

test("a removal of a space the account neither lists nor holds a stamp for stores nothing", () => {
	const { db, store } = accountStore()
	expect(applyMembership(db, store, OTHER, null, { epoch: 0, clock: 3 })).toBe("ignored")
	expect(store.spaces()).toEqual([])
})

test("a removal of a listed space drops it", () => {
	const { db, store } = accountStore()
	applyMembership(db, store, SPACE, "writer", { epoch: 0, clock: 1 })
	expect(applyMembership(db, store, SPACE, null, { epoch: 0, clock: 2 })).toBe("applied")
	expect(store.spaces()).toEqual([])
})

test("the owned count counts only the spaces the account owns", () => {
	const { db, store } = accountStore()
	applyMembership(db, store, SPACE, "owner", { epoch: 0, clock: 1 })
	applyMembership(db, store, OTHER, "reader", { epoch: 0, clock: 1 })
	expect(ownedCount(store)).toBe(1)
})
