import { describe, expect, test } from "bun:test"
import { carryInRecord } from "./carry-in"

const RECORD = {
	levy: "th-2026-pit",
	periodStart: "2026-01-01",
	tallies: [],
	prepaid: "0.00",
	source: "assumed",
}

describe("the Carry-in record contract", () => {
	test("decodes an assumed empty record and keeps its source", () => {
		expect(carryInRecord.parse(RECORD) as unknown).toEqual(RECORD)
	})
})
