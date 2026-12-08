import { expect, test } from "bun:test"
import type { Member } from "@trajectonomics/sync-core"
import {
	bundleStub,
	envelopes,
	first,
	metaAt,
	second,
	stateAt,
} from "../core/storage-contract-fixtures"
import { SPACE_ID } from "../core/test-people"
import { createSqlStorage } from "../sql/storage"
import { ensureObjectSchema } from "./object-schema"
import {
	ACCOUNT_OBJECT_TABLES,
	EPOCH,
	MEMBERSHIP_CLOCK,
	readState,
	SPACE_OBJECT_TABLES,
	storedEpoch,
} from "./object-state"
import { dueRows } from "./outbox"
import { finishAccountRestore, finishSpaceRestore } from "./restore"
import { durableSqlDb } from "./sql"
import { testDurableSql } from "./test-durable-sql"

const NOW = 1_000
const OLD = "aa".repeat(16)
const NEW = "cc".repeat(16)

/** A space object's database: the shared schema, then its own tables. */
function objectDb(tables: readonly string[]) {
	const sql = testDurableSql()
	ensureObjectSchema(sql, sql.transaction, tables)
	return durableSqlDb(sql)
}

const owner: Member = {
	account_id: "acc-ana",
	role: "owner",
	public_keys: { x25519: "aa".repeat(32), ed25519: "aa".repeat(32) },
	vouchedBy: "acc-ana",
}

test("a space's stored epoch is 0 before any restore", () => {
	expect(storedEpoch(objectDb(SPACE_OBJECT_TABLES))).toBe(0)
})

test("finishing a space's restore sets its generation and epoch, and queues each member's role and each former member's null", () => {
	const db = objectDb(SPACE_OBJECT_TABLES)
	const storage = createSqlStorage(db)
	const space = storage.space(SPACE_ID)
	const state = { ...stateAt(1), members: [owner] }
	space.create(
		{ ...metaAt(0, 0), state: { ...stateAt(0), members: [owner] } },
		first?.entry as never,
		envelopes,
	)
	space.appendLog(second?.entry as never, [], state)

	finishSpaceRestore(db, storage, SPACE_ID, { generation: NEW }, 3, NOW)

	expect(space.meta()?.generation).toBe(NEW)
	expect(storedEpoch(db)).toBe(3)
	expect(readState(db, EPOCH)).toBe(3)
	expect(readState(db, MEMBERSHIP_CLOCK)).toBe(1)
	expect(dueRows(db, NOW).map((row) => [row.account_id, row.role, row.clock])).toEqual([
		["acc-ana", "owner", 1],
		["acc-ben", null, 1],
	])
})

test("finishing a restore of a space with no meta sets nothing but the epoch and clock", () => {
	const db = objectDb(SPACE_OBJECT_TABLES)
	finishSpaceRestore(db, createSqlStorage(db), SPACE_ID, { generation: NEW }, 2, NOW)
	expect(storedEpoch(db)).toBe(2)
	expect(readState(db, MEMBERSHIP_CLOCK)).toBe(1)
	expect(dueRows(db, NOW)).toEqual([])
})

test("finishing an account's restore keeps its keys held when it has a bundle", () => {
	const db = objectDb(ACCOUNT_OBJECT_TABLES)
	const storage = createSqlStorage(db)
	storage.account("acc-ana").putBundle(bundleStub(), OLD)
	finishAccountRestore(db, "acc-ana", { generation: NEW })
	expect(storage.account("acc-ana").get()).toMatchObject({ generation: NEW, keys_held: true })
})

test("finishing an account's restore does not hold keys it does not have", () => {
	const db = objectDb(ACCOUNT_OBJECT_TABLES)
	db.run(
		"INSERT INTO accounts (account_id, generation, bundle, keys_held) VALUES (?, ?, NULL, 0)",
		["acc-ben", OLD],
	)
	finishAccountRestore(db, "acc-ben", { generation: NEW })
	expect(createSqlStorage(db).account("acc-ben").get()).toMatchObject({
		generation: NEW,
		keys_held: false,
	})
})
