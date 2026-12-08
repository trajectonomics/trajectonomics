import { describe, expect, it } from "bun:test"
import { type JsonObject, mergeRecords, setField, valuesOf } from "@trajectonomics/sync-core"
import { exportJsonl } from "../../interchange/write"
import { must } from "../../store/testing"
import { localEdits } from "./local-edits"
import { ACCOUNT, isObject, keyOf, TRANSACTION } from "./mapping"
import { applyBatch, mirrorOfBuilt } from "./mirror-testing"
import { accountsWhere, onlyRow, transactionsWhere } from "./row-reads"
import { clockAt, recordOf, stateOf, storedOf } from "./testing"

const LATER_ISO = "2026-03-01T00:00:00.000Z"
const LATER = Date.parse(LATER_ISO)

/** The legs of a transaction's values, each one an object: the shape the mapping writes. */
function legsOf(values: JsonObject): JsonObject[] {
	const legs = values["legs"]
	if (!Array.isArray(legs)) throw new Error("a transaction holds its legs as an array")
	return legs.filter(isObject)
}

describe("the rules a batch from another device meets (cli ADR-0095 §4 to §7)", () => {
	it("hides a tombstoned transaction from the listings and keeps its row for the export", () => {
		const mirror = mirrorOfBuilt()
		const { plain } = mirror.ids
		const base = recordOf(mirror.records, TRANSACTION, plain)
		const tombstone = setField(
			setField(base, "deleted", true, clockAt(LATER)),
			"openretire.deleted_at",
			LATER_ISO,
			clockAt(LATER),
		)
		const result = applyBatch(mirror, [tombstone])
		expect(result.written).toEqual([keyOf(TRANSACTION, plain)])
		expect(mirror.store.getTransaction(plain)).toBeNull()
		expect(onlyRow(transactionsWhere(mirror.db, plain)).tx.deletedAt).toBe(LATER_ISO)
		const live = must(mirror.store.listTransactions({ sort: "id" })).map((tx) => tx.id)
		expect(live).not.toContain(plain)
		const all = must(mirror.store.listTransactions({ sort: "id", includeDeleted: true }))
		expect(all.map((tx) => tx.id)).toContain(plain)
		expect(must(exportJsonl(mirror.store))).toContain(`"deletedAt":"${LATER_ISO}"`)
	})

	it("refuses a remote deletion of an account that live postings still use, and keeps the account", () => {
		const mirror = mirrorOfBuilt()
		const { cash } = mirror.ids
		const base = recordOf(mirror.records, ACCOUNT, cash)
		const remote = setField(
			setField(base, "deleted", true, clockAt(LATER)),
			"openretire.deleted_at",
			LATER_ISO,
			clockAt(LATER),
		)
		const result = applyBatch(mirror, [remote])
		expect(result.review.get(keyOf(ACCOUNT, cash))).toEqual(["account-in-use"])
		expect(result.written).not.toContain(keyOf(ACCOUNT, cash))
		expect(onlyRow(accountsWhere(mirror.db, cash)).deletedAt).toBeNull()
	})

	it("keeps a transaction on an account the ledger does not hold for review, then writes it once the account arrives", () => {
		const mirror = mirrorOfBuilt()
		const { plain, salary } = mirror.ids
		const newAccount = "0194a000-0077-7000-8000-000000000077"
		const newTx = "0194b000-0077-7000-8000-000000000077"
		const values = valuesOf(recordOf(mirror.records, TRANSACTION, plain))
		const legs = legsOf(values).map((leg, index) =>
			index === 0 ? { ...leg, account: newAccount } : leg,
		)
		const tx = stateOf(TRANSACTION, newTx, { ...values, legs }, clockAt(LATER))
		const first = applyBatch(mirror, [tx])
		expect(first.review.get(keyOf(TRANSACTION, newTx))).toEqual(["UNKNOWN_ACCOUNT"])
		expect(transactionsWhere(mirror.db, newTx)).toEqual([])
		const copied = valuesOf(recordOf(mirror.records, ACCOUNT, salary))
		const account = stateOf(ACCOUNT, newAccount, { ...copied, name: "Later" }, clockAt(LATER))
		const retry = applyBatch(mirror, [account, tx])
		expect(retry.written).toEqual(
			expect.arrayContaining([keyOf(ACCOUNT, newAccount), keyOf(TRANSACTION, newTx)]),
		)
		expect(onlyRow(transactionsWhere(mirror.db, newTx)).tx.id).toBe(newTx)
	})

	it("applies a record that carries no bookkeeping fields, and finds no local edit in it afterwards", () => {
		const mirror = mirrorOfBuilt()
		const bare = "0194a000-0088-7000-8000-000000000088"
		const state = stateOf(
			ACCOUNT,
			bare,
			{ name: "Bare", type: "asset", currency: "THB" },
			clockAt(LATER),
		)
		const result = applyBatch(mirror, [state])
		expect(result.written).toEqual([keyOf(ACCOUNT, bare)])
		expect(onlyRow(accountsWhere(mirror.db, bare))).toMatchObject({
			version: 1,
			createdAt: LATER_ISO,
			updatedAt: LATER_ISO,
		})
		const applied = new Map([...mirror.result.applied, ...result.applied])
		expect(localEdits(mirror.db, storedOf([...mirror.records, state], applied)).edits).toEqual([])
	})

	it("keeps a field and a leg key this ledger does not map, through a local edit to the legs", () => {
		const mirror = mirrorOfBuilt()
		const { plain } = mirror.ids
		const values = valuesOf(recordOf(mirror.records, TRANSACTION, plain))
		const legs = legsOf(values).map((leg, index) =>
			index === 0 ? { ...leg, memo_line: "kept" } : leg,
		)
		const base = stateOf(TRANSACTION, plain, { ...values, legs }, clockAt(LATER))
		const remote = setField(base, "payee", "Shop", clockAt(LATER))
		const result = applyBatch(mirror, [remote])
		expect(result.written).toEqual([keyOf(TRANSACTION, plain)])
		mirror.db.run(
			`UPDATE posting SET dimensions = '{"project":"x"}' WHERE tx_id = ? AND ordinal = 0`,
			[plain],
		)
		const applied = new Map([...mirror.result.applied, ...result.applied])
		const records = mirror.records.map((record) =>
			record.type === TRANSACTION && record.id === plain ? remote : record,
		)
		const { edits } = localEdits(mirror.db, storedOf(records, applied))
		expect(edits.map((edit) => edit.field)).toEqual(["legs", "shape"])
		expect(edits[0]?.value).toEqual(
			expect.arrayContaining([expect.objectContaining({ memo_line: "kept" })]),
		)
	})

	it("merges two versions of one record by the later clock of each field, whichever side merges first", () => {
		const mirror = mirrorOfBuilt()
		const { cash } = mirror.ids
		const local = recordOf(mirror.records, ACCOUNT, cash)
		const remote = setField(local, "name", "Cash on hand", clockAt(LATER))
		const one = mergeRecords(local, remote).state
		const other = mergeRecords(remote, local).state
		expect(valuesOf(one)).toEqual(valuesOf(other))
		applyBatch(mirror, [one])
		expect(onlyRow(accountsWhere(mirror.db, cash)).name).toBe("Cash on hand")
	})
})
