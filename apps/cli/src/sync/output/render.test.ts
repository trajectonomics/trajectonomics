import { describe, expect, test } from "bun:test"
import { renderResult } from "../../render"
import type { CycleSummary } from "../driver/session"
import { cycleFields, pullOutput } from "./cycle"
import { pushOutput } from "./cycle-push"
import { deletedBlocks, deletedSpaceLine, disagreeBlocks } from "./render"

/** A cycle summary with nothing pulled or written. */
function summaryOf(): CycleSummary {
	return {
		attempts: 1,
		pulled: 0,
		verdicts: { applied: 0, held: 0, refused: 0, warned: 0 },
		written: [],
		review: [],
		comparison: null,
		departed: [],
	}
}

/** The human render `sync pull` gives a cycle: its fields, then its blocks. */
function pullHuman(deletedSpaces: readonly string[]): string {
	const data = { ...cycleFields(summaryOf(), deletedSpaces), disagree: [] }
	return renderResult(data, "human", {
		blocks: (shown) => [...disagreeBlocks(shown), ...deletedBlocks(shown)],
	})
}

describe("the deleted-space line", () => {
	test("is printed once per space deleted this run, naming it, and not when none was", () => {
		expect(deletedSpaceLine("space-1")).toBe(
			"The owner deleted synced space space-1, so sync for it has stopped. Nothing more is sent to or pulled from the relay.",
		)
		expect(deletedBlocks({ deleted_spaces: ["space-1", "space-2"] })).toEqual([
			deletedSpaceLine("space-1"),
			deletedSpaceLine("space-2"),
		])
		expect(deletedBlocks({ deleted_spaces: [] })).toEqual([])
		const shown = pullHuman(["space-1"])
		expect(shown.split(deletedSpaceLine("space-1")).length - 1).toBe(1)
		expect(pullHuman([])).not.toContain(deletedSpaceLine("space-1"))
	})

	test("the pull and push outputs carry deleted_spaces", () => {
		const fields = cycleFields(summaryOf(), ["space-1"])
		expect(fields.deleted_spaces).toEqual(["space-1"])
		expect(() => pullOutput.parse({ ...fields, disagree: [] })).not.toThrow()
		expect(() =>
			pushOutput.parse({
				pushed: 0,
				rounds: 0,
				duties: { rotated: [], resigned: [], summaries: [] },
				...fields,
			}),
		).not.toThrow()
	})
})
