import { describe, expect, test } from "bun:test"
import { planLedger } from "../lib/view/start/route-fixtures.test-support"
import { restampDrafts } from "./start-refused"

const HASH = (digit: string): string => `jcs1:sha256:${digit.repeat(64)}`

const HOLDER = {
	id: "me",
	displayLabel: "Ploy",
	role: "holder" as const,
	born: "2003-06",
	lifeExpectancy: 90,
}

/** The re-read a refused update answers, after its partial writes moved both hashes. */
const REREAD = planLedger({
	parts: {
		contentHash: HASH("c"),
		householdHash: HASH("d"),
		household: { schemaVersion: 3, people: [HOLDER], anchors: [], owners: [] },
	},
})

const DRAFTS = { contentHash: HASH("a"), householdHash: HASH("b"), rows: ["Food"] }

describe("a refused save's drafts", () => {
	test("move onto the re-read's hashes, so the retry sends them", () => {
		expect(restampDrafts(DRAFTS, REREAD, "invalid_input")).toEqual({
			contentHash: HASH("c"),
			householdHash: HASH("d"),
			rows: ["Food"],
		})
	})

	test("keep their own hashes on scenario_changed, so another process's change is never overwritten", () => {
		expect(restampDrafts(DRAFTS, REREAD, "scenario_changed")).toBe(DRAFTS)
	})

	test("stay as they are without a re-read, and stay null without drafts", () => {
		expect(restampDrafts(DRAFTS, null, "invalid_input")).toBe(DRAFTS)
		expect(restampDrafts(null, REREAD, "invalid_input")).toBeNull()
	})
})
