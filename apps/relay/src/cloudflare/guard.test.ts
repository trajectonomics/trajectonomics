import { expect, test } from "bun:test"
import { beginGuard, clearGuard, ensureGuardSchema, guardStateOf } from "./guard"
import { testDurableSql } from "./test-durable-sql"

const GEN_A = "aa".repeat(16)
const GEN_B = "bb".repeat(16)

function freshGuard() {
	const sql = testDurableSql()
	ensureGuardSchema(sql)
	return sql
}

test("a guard never written has count 0 and no marker", () => {
	expect(guardStateOf(freshGuard())).toEqual({ epoch: 0, marker: null })
})

test("begin raises the count and writes the marker, and returns the new count", () => {
	const sql = freshGuard()
	expect(beginGuard(sql, GEN_A)).toBe(1)
	expect(guardStateOf(sql)).toEqual({ epoch: 1, marker: { generation: GEN_A } })
})

test("a second begin raises the count again and replaces the marker", () => {
	const sql = freshGuard()
	beginGuard(sql, GEN_A)
	expect(beginGuard(sql, GEN_B)).toBe(2)
	expect(guardStateOf(sql)).toEqual({ epoch: 2, marker: { generation: GEN_B } })
})

test("clear drops the marker and keeps the count", () => {
	const sql = freshGuard()
	beginGuard(sql, GEN_A)
	clearGuard(sql)
	expect(guardStateOf(sql)).toEqual({ epoch: 1, marker: null })
})

test("clear on a guard never written changes nothing", () => {
	const sql = freshGuard()
	clearGuard(sql)
	expect(guardStateOf(sql)).toEqual({ epoch: 0, marker: null })
})

test("a generation that is not 16 bytes of lowercase hex is refused and writes nothing", () => {
	const sql = freshGuard()
	expect(() => beginGuard(sql, "not-hex")).toThrow("16 bytes of lowercase hex")
	expect(() => beginGuard(sql, "AA".repeat(16))).toThrow("16 bytes of lowercase hex")
	expect(guardStateOf(sql)).toEqual({ epoch: 0, marker: null })
})
