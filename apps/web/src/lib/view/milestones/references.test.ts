import { describe, expect, test } from "bun:test"
import { itemNames } from "../item-names"
import { DOC, HOUSEHOLD } from "./plans.test-support"
import { milestoneReferences, referenceWords } from "./references"

const NAMES = itemNames(new Map(), HOUSEHOLD, DOC)

describe("the items that name a Milestone", () => {
	test("a Flow's end and start, a payout's end, and another Milestone's months are listed", () => {
		expect(milestoneReferences(DOC, "retire")).toEqual([
			{ kind: "flow", id: "salary", edge: "end" },
			{ kind: "payout", id: "fund", edge: "end" },
		])
		expect(milestoneReferences(DOC, "stop-work")).toEqual([
			{ kind: "flow", id: "rent", edge: "start" },
			{ kind: "milestone", id: "retire", months: 6 },
		])
	})

	test("a Milestone nothing names has no references", () => {
		expect(milestoneReferences(DOC, "ten-million")).toEqual([])
		expect(milestoneReferences(DOC, "nowhere")).toEqual([])
	})

	test("the Milestone being deleted does not name itself", () => {
		const doc = {
			...DOC,
			milestones: [
				{
					id: "loop",
					combine: "all",
					criteria: [{ id: "loop", kind: "milestone", milestone: "loop", months: 0 }],
				},
			],
		}
		expect(milestoneReferences(doc, "loop")).toEqual([])
	})
})

describe("a reference in the page's words", () => {
	test("a Flow and a payout say what they do, named by the document and the ledger", () => {
		const names = itemNames(new Map([["fund", "Index fund"]]), HOUSEHOLD, DOC)
		expect(referenceWords({ kind: "flow", id: "salary", edge: "end" }, names)).toBe(
			"Salary stops at it",
		)
		expect(referenceWords({ kind: "flow", id: "rent", edge: "start" }, NAMES)).toBe(
			"Rent starts at it",
		)
		expect(referenceWords({ kind: "payout", id: "fund", edge: "end" }, names)).toBe(
			"Index fund stops paying at it",
		)
	})

	test("another Milestone says how many months after or before it fires", () => {
		expect(referenceWords({ kind: "milestone", id: "retire", months: 6 }, NAMES)).toBe(
			"Retire fires 6 months after it",
		)
		expect(referenceWords({ kind: "milestone", id: "retire", months: -1 }, NAMES)).toBe(
			"Retire fires 1 month before it",
		)
		expect(referenceWords({ kind: "milestone", id: "retire", months: 0 }, NAMES)).toBe(
			"Retire fires when it does",
		)
	})

	test("an item the document names no label for shows its id", () => {
		expect(referenceWords({ kind: "flow", id: "unknown", edge: "end" }, NAMES)).toBe(
			"unknown stops at it",
		)
	})
})
