import { describe, expect, it } from "bun:test"
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { isAppError } from "../errors"
import { fileMode } from "../store/testing"
import { makeTempDir } from "../temp-dir"
import { localDateOf } from "./keep"
import {
	addReceipt,
	RECEIPTS_FILE,
	type Receipt,
	readReceipts,
	receiptsPath,
	removeReceipt,
} from "./receipts"

const RECEIPT: Receipt = {
	id: "0000000000000000000001",
	secret: "s".repeat(43),
	kind: "feedback",
	sentOn: "2026-12-03",
	expiresOn: "2027-06-01",
}

function env(): Record<string, string> {
	return { TRAJ_HOME: join(makeTempDir("traj-feedback-receipts-"), "home") }
}

function read(e: Record<string, string>): Receipt[] {
	const receipts = readReceipts(e)
	if (!Array.isArray(receipts)) throw new Error(receipts.body.code)
	return receipts
}

describe("the receipts file", () => {
	it("is empty when nothing was saved", () => {
		expect(readReceipts(env())).toEqual([])
	})

	it("round-trips a receipt and keeps the file to its owner", () => {
		const e = env()
		expect(addReceipt(e, RECEIPT)).toBeUndefined()
		expect(read(e)).toEqual([RECEIPT])
		expect(fileMode(receiptsPath(e))).toBe(0o600)
		expect(JSON.parse(readFileSync(receiptsPath(e), "utf8"))).toEqual({ receipts: [RECEIPT] })
	})

	it("keeps the newest first and replaces a repeated id", () => {
		const e = env()
		addReceipt(e, { ...RECEIPT, id: "0000000000000000000001" })
		addReceipt(e, { ...RECEIPT, id: "0000000000000000000002" })
		addReceipt(e, { ...RECEIPT, id: "0000000000000000000001", kind: "feedback" })
		expect(read(e).map((entry) => entry.id)).toEqual([
			"0000000000000000000001",
			"0000000000000000000002",
		])
	})

	it("removes one receipt and leaves the rest", () => {
		const e = env()
		addReceipt(e, RECEIPT)
		addReceipt(e, { ...RECEIPT, id: "0000000000000000000002" })
		expect(removeReceipt(e, RECEIPT.id)).toBeUndefined()
		expect(read(e).map((entry) => entry.id)).toEqual(["0000000000000000000002"])
		expect(removeReceipt(e, "0000000000000000000009")).toBeUndefined()
	})

	for (const text of ["not json", "{}", '{"receipts":{}}', '{"receipts":[{"id":"x"}]}']) {
		it(`refuses a corrupt file: ${text}`, () => {
			const e = env()
			mkdirSync(e["TRAJ_HOME"]!, { recursive: true })
			writeFileSync(receiptsPath(e), text)
			const read = readReceipts(e)
			expect(isAppError(read) ? read.body.code : "ok").toBe("receipts_corrupt")
		})
	}
})

describe("the local sent-on date", () => {
	it("states a local calendar day, never a time", () => {
		expect(localDateOf(new Date(2026, 11, 3, 23, 59))).toBe("2026-12-03")
		expect(localDateOf(new Date(2027, 0, 9, 0, 1))).toBe("2027-01-09")
	})
})

describe("the file name", () => {
	it("sits beside the ledger in the data directory", () => {
		const e = env()
		expect(receiptsPath(e)).toBe(join(e["TRAJ_HOME"]!, RECEIPTS_FILE))
	})
})
