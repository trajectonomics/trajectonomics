import { describe, expect, it } from "bun:test"
import { isAppError } from "../../errors"
import { localEdits } from "./local-edits"
import { mirrorOfBuilt } from "./mirror-testing"
import { storedOf } from "./testing"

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
})
