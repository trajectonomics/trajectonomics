import { describe, expect, it } from "bun:test"
import { setField, valuesOf } from "@trajectonomics/sync-core"
import { ACCOUNT, accountIndexCache, keyOf, localRowOf, TRANSACTION } from "./mapping"
import { applyBatch, mirrorOfBuilt } from "./mirror-testing"
import { clockAt, recordOf, stateOf } from "./testing"

const LATER = Date.parse("2026-03-01T00:00:00.000Z")
const LATER_ISO = "2026-03-01T00:00:00.000Z"

describe("the account index a batch reads transactions against (cli ADR-0095 §6)", () => {
	it("keeps the accounts it read until it is reset, then reads them again", () => {
		const mirror = mirrorOfBuilt()
		const { salary } = mirror.ids
		const cache = accountIndexCache(mirror.db)
		expect(cache.get()[salary]?.type).toBe("income")
		mirror.db.run("UPDATE account SET type = 'asset' WHERE id = ?", [salary])
		expect(cache.get()[salary]?.type).toBe("income")
		cache.reset()
		expect(cache.get()[salary]?.type).toBe("asset")
	})

	it("gives a transaction the same values through a shared index as through a fresh one", () => {
		const mirror = mirrorOfBuilt()
		const { plain } = mirror.ids
		const shared = localRowOf(mirror.db, TRANSACTION, plain, accountIndexCache(mirror.db))
		expect(shared).toEqual(localRowOf(mirror.db, TRANSACTION, plain))
	})

	it("reads a shape against the accounts written earlier in the batch, not the ones read first", () => {
		const mirror = mirrorOfBuilt()
		const { food, old, plain } = mirror.ids
		// A new account takes the name of `old`, which this batch deletes later, so the account is
		// refused in the first pass and written in the second. The transaction on it comes after.
		const renamed = "0194a000-0099-7000-8000-000000000099"
		const laterTx = "0194b000-0099-7000-8000-000000000099"
		const values = { name: "Old wallet", type: "asset", currency: "THB", archived: false }
		const account = stateOf(ACCOUNT, renamed, { ...values, deleted: false }, clockAt(LATER))
		const deleted = setField(
			recordOf(mirror.records, ACCOUNT, old),
			"deleted",
			true,
			clockAt(LATER),
		)
		const gone = setField(deleted, "openretire.deleted_at", LATER_ISO, clockAt(LATER))
		const plainRecord = recordOf(mirror.records, TRANSACTION, plain)
		const legs = [
			{ account: renamed, amount: "100.00", currency: "THB" },
			{ account: food, amount: "-100.00", currency: "THB" },
		]
		const later = stateOf(
			TRANSACTION,
			laterTx,
			{ ...valuesOf(plainRecord), date: "2026-01-20", legs },
			clockAt(LATER),
		)
		const result = applyBatch(mirror, [account, gone, plainRecord, later])
		expect(result.review.size).toBe(0)
		expect(result.written).toContain(keyOf(TRANSACTION, laterTx))
		expect(result.applied.get(keyOf(TRANSACTION, laterTx))?.["shape"]).toBe("simple")
	})
})
