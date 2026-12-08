import { describe, expect, it } from "bun:test"
import { ledgerHome, must, mustOpen } from "../store/testing"
import { exportJsonl, importJsonl } from "./index"
import { goldenJsonl, refused, withoutTxTombstones } from "./testing"

describe("the transaction tombstone through interchange (cli ADR-0095 §7)", () => {
	it("restores a version 6 backup, which has no tombstone column, with every transaction live", async () => {
		const golden = await goldenJsonl()
		const version6 = withoutTxTombstones(golden).replace('"schemaVersion":7', '"schemaVersion":6')
		const store = mustOpen(ledgerHome())
		expect(must(importJsonl(version6, store))).toMatchObject({ tx: 4 })
		expect(must(exportJsonl(store))).toBe(golden)
		store.close()
	})

	it("refuses a version 6 backup that carries a tombstone, at the line that carries it", async () => {
		const golden = await goldenJsonl()
		const text = golden.replace('"schemaVersion":7', '"schemaVersion":6')
		expect(refused(text)).toMatchObject({ code: "invalid_input", exitCode: 2 })
		expect(refused(text).path).toMatch(/^line\.\d+$/)
	})
})
