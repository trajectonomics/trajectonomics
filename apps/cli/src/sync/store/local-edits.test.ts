import { describe, expect, it } from "bun:test"
import { setField } from "@trajectonomics/sync-core"
import { isAppError } from "../../errors"
import { localEdits } from "./local-edits"
import { ACCOUNT, keyOf, localRowOf, TRANSACTION } from "./mapping"
import { applyBatch, mirrorOfBuilt } from "./mirror-testing"
import { clockAt, recordOf, storedOf } from "./testing"

const LATER = Date.parse("2026-03-01T00:00:00.000Z")

describe("the local edits a local write leaves (cli ADR-0095 §5)", () => {
	it("turns closing an account into its archive, update time and version, stamped with the row's update time", () => {
		const mirror = mirrorOfBuilt()
		const { food } = mirror.ids
		expect(isAppError(mirror.store.closeAccount(food))).toBe(false)
		const row = mirror.db
			.query<{ updated_at: string }, [string]>("SELECT updated_at FROM account WHERE id = ?")
			.get(food)
		const { edits } = localEdits(mirror.db, storedOf(mirror.records, mirror.result.applied))
		expect(edits.filter((edit) => edit.id !== food)).toEqual([])
		const mine = edits.filter((edit) => edit.id === food)
		expect(mine.map((edit) => edit.field).sort()).toEqual([
			"archived",
			"openretire.archived_at",
			"openretire.updated_at",
			"openretire.version",
		])
		expect(new Set(mine.map((edit) => edit.atMs))).toEqual(
			new Set([Date.parse(row?.updated_at ?? "")]),
		)
	})

	it("finds no edit in a transaction whose shape an account's type change moved, since shape is derived", () => {
		const mirror = mirrorOfBuilt()
		const { plain, salary } = mirror.ids
		expect(mirror.result.applied.get(keyOf(TRANSACTION, plain))?.["shape"]).toBe("simple")
		const retyped = setField(
			recordOf(mirror.records, ACCOUNT, salary),
			"type",
			"asset",
			clockAt(LATER),
		)
		const result = applyBatch(mirror, [retyped])
		expect(localRowOf(mirror.db, TRANSACTION, plain).values["shape"]).toBe("transfer")
		const records = mirror.records.map((record) =>
			record.type === ACCOUNT && record.id === salary ? retyped : record,
		)
		const applied = new Map([...mirror.result.applied, ...result.applied])
		const { edits } = localEdits(mirror.db, storedOf(records, applied))
		expect(edits.filter((edit) => edit.id === plain)).toEqual([])
	})

	it("reports a legs change with the shape the row now has, and nothing else", () => {
		const mirror = mirrorOfBuilt()
		const { plain } = mirror.ids
		mirror.db.run(
			`UPDATE posting SET dimensions = '{"project":"x"}' WHERE tx_id = ? AND ordinal = 0`,
			[plain],
		)
		const { edits } = localEdits(mirror.db, storedOf(mirror.records, mirror.result.applied))
		expect(edits.map((edit) => edit.field)).toEqual(["legs", "shape"])
		expect(edits.find((edit) => edit.field === "shape")?.value).toBe("simple")
	})
})
