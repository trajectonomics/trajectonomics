import { describe, expect, test } from "bun:test"
import { renderResult } from "../../render"
import type { CycleSummary } from "../driver/session"
import { cycleFields, pullOutput, pushOutput } from "./cycle"
import { DELETED_SPACE_LINE, deletedBlocks, disagreeBlocks } from "./render"

/** A cycle summary with the given spaces deleted this run. */
function summaryOf(deletedSpaces: readonly string[]): CycleSummary {
	return {
		attempts: 1,
		pulled: 0,
		verdicts: { applied: 0, held: 0, refused: 0, warned: 0 },
		written: [],
		review: [],
		comparison: null,
		deletedSpaces,
	}
}

/** The human render `sync pull` gives a cycle: its fields, then its blocks. */
function pullHuman(deletedSpaces: readonly string[]): string {
	const data = { ...cycleFields(summaryOf(deletedSpaces)), disagree: [] }
	return renderResult(data, "human", {
		blocks: (shown) => [...disagreeBlocks(shown), ...deletedBlocks(shown)],
	})
}

describe("the deleted-space line", () => {
	test("is printed once for a space deleted this run, and not when none was", () => {
		expect(deletedBlocks({ deleted_spaces: ["space-1"] })).toEqual([DELETED_SPACE_LINE])
		expect(deletedBlocks({ deleted_spaces: [] })).toEqual([])
		const shown = pullHuman(["space-1"])
		expect(shown.split(DELETED_SPACE_LINE).length - 1).toBe(1)
		expect(pullHuman([])).not.toContain(DELETED_SPACE_LINE)
	})

	test("the pull and push outputs carry deleted_spaces", () => {
		const fields = cycleFields(summaryOf(["space-1"]))
		expect(fields.deleted_spaces).toEqual(["space-1"])
		expect(() => pullOutput.parse({ ...fields, disagree: [] })).not.toThrow()
		expect(() => pushOutput.parse({ pushed: 0, rounds: 0, ...fields })).not.toThrow()
	})
})
