import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { DEMO } from "../lib/view/what-if/fixtures.test-support"
import { saveMilestone } from "./milestone-save.js"
import {
	AFTER,
	AGE,
	ANCHOR,
	CONTENT,
	HOUSEHOLD,
	householdWith,
	PLAN,
	plan,
	sent,
	server,
	snapshotWith,
	start,
	stop,
} from "./milestone-save.test-support"

beforeEach(start)
afterEach(stop)

describe("a Milestone save", () => {
	test("a date sends one plan write and changes nothing else", async () => {
		server({ ok: true, snapshot: snapshotWith("after", AFTER) })
		const result = await saveMilestone({
			name: PLAN,
			contentHash: CONTENT,
			householdHash: HOUSEHOLD,
			asOf: "2026-10-31",
			doc: plan().document,
			household: plan().household,
			milestone: { ...AGE, id: "date", criteria: [{ id: "date", kind: "date", on: "2030-01-01" }] },
			anchors: [],
		})
		expect(result.done).toBe(true)
		expect(sent).toHaveLength(1)
		expect(sent[0]).toMatchObject({ kind: "apply-plan", name: PLAN, contentHash: CONTENT })
	})

	test("an age sends the plan, then the household the new Snapshot states, naming its hash", async () => {
		const grown = householdWith({ path: "flows.pension.end", person: "partner", age: 55 })
		server(
			{ ok: true, snapshot: snapshotWith("after", AFTER, grown) },
			{ ok: true, snapshot: DEMO },
		)
		const result = await saveMilestone({
			name: PLAN,
			contentHash: CONTENT,
			householdHash: HOUSEHOLD,
			asOf: "2026-10-31",
			doc: plan().document,
			household: plan().household,
			milestone: AGE,
			anchors: [ANCHOR],
		})
		expect(result.done).toBe(true)
		expect(sent).toHaveLength(2)
		expect(sent[1]).toMatchObject({
			kind: "set-household",
			name: PLAN,
			householdHash: AFTER,
		})
		// The base is the household the plan write returned, not the one the page read.
		expect(sent[1]).toMatchObject({
			household: { anchors: expect.arrayContaining([ANCHOR, grown.anchors.at(-1)]) },
		})
		expect(result.sent?.anchors).toContainEqual(ANCHOR)
	})

	test("a changed anchor alone sends the household write, naming the hash the page read", async () => {
		const document = { ...plan().document, milestones: [AGE] }
		server({ ok: true, snapshot: DEMO })
		const result = await saveMilestone({
			name: PLAN,
			contentHash: CONTENT,
			householdHash: HOUSEHOLD,
			asOf: "2026-10-31",
			doc: document,
			household: plan().household,
			milestone: AGE,
			anchors: [{ ...ANCHOR, age: 61 }],
		})
		expect(result.done).toBe(true)
		expect(sent).toHaveLength(1)
		expect(sent[0]).toMatchObject({ kind: "set-household", householdHash: HOUSEHOLD })
	})
})
