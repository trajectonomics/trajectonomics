import { expect, test } from "bun:test"
import { ensureObjectSchema } from "./object-schema"
import { SPACE_OBJECT_TABLES } from "./object-state"
import {
	backoffMs,
	deliverDue,
	dueRows,
	MAX_BACKOFF_MS,
	nextDueAt,
	queueIfIdle,
	queueRole,
} from "./outbox"
import { durableSqlDb } from "./sql"
import { testDurableSql } from "./test-durable-sql"

/** A fresh space object's database: the shared schema, then the outbox and the state table. */
function freshDb() {
	const sql = testDurableSql()
	ensureObjectSchema(sql, sql.transaction, SPACE_OBJECT_TABLES)
	return durableSqlDb(sql)
}

test("a delivery that fails is retried after its backoff, then acknowledged and removed", async () => {
	const db = freshDb()
	queueRole(db, "acc-ana", "writer", 1, 1000)
	let attempts = 0
	const deliver = async () => {
		attempts += 1
		if (attempts === 1) throw new Error("the account object is down")
	}
	await deliverDue(db, 1000, deliver)
	expect(dueRows(db, 1000 + 999)).toEqual([])
	expect(nextDueAt(db)).toBe(1000 + 1000)
	await deliverDue(db, 2000, deliver)
	expect(attempts).toBe(2)
	expect(dueRows(db, Number.MAX_SAFE_INTEGER)).toEqual([])
})

test("a newer row survives the ack of an older one, because the ack names its clock", async () => {
	const db = freshDb()
	queueRole(db, "acc-ana", "writer", 1, 0)
	await deliverDue(db, 0, async () => {
		queueRole(db, "acc-ana", "reader", 2, 0)
	})
	expect(dueRows(db, 0)).toEqual([
		{ account_id: "acc-ana", role: "reader", clock: 2, attempts: 0, next_at: 0 },
	])
})

test("an older clock never replaces a pending newer row", () => {
	const db = freshDb()
	queueRole(db, "acc-ana", "reader", 3, 0)
	queueRole(db, "acc-ana", "writer", 2, 0)
	expect(dueRows(db, 0).map((row) => [row.role, row.clock])).toEqual([["reader", 3]])
})

test("the healing rule queues only when nothing is pending", () => {
	const db = freshDb()
	queueRole(db, "acc-ana", "writer", 4, 0)
	queueIfIdle(db, "acc-ana", "reader", 9, 0)
	queueIfIdle(db, "acc-ben", "reader", 9, 0)
	expect(dueRows(db, 0).map((row) => [row.account_id, row.role, row.clock])).toEqual([
		["acc-ana", "writer", 4],
		["acc-ben", "reader", 9],
	])
})

test("a null role is queued for a removed account", () => {
	const db = freshDb()
	queueRole(db, "acc-ana", null, 5, 0)
	expect(dueRows(db, 0)).toEqual([
		{ account_id: "acc-ana", role: null, clock: 5, attempts: 0, next_at: 0 },
	])
})

test("backoff doubles from a second and stops at an hour", () => {
	expect(backoffMs(0)).toBe(1000)
	expect(backoffMs(1)).toBe(2000)
	expect(backoffMs(3)).toBe(8000)
	expect(backoffMs(12)).toBe(MAX_BACKOFF_MS)
	expect(backoffMs(40)).toBe(MAX_BACKOFF_MS)
})
