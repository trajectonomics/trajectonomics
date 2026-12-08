import { describe, expect, it } from "bun:test"
import type { RecordState } from "@trajectonomics/sync-core"
import { isAppError } from "../../errors"
import { contentHash } from "../../store/canonical"
import { canonicalScenarioDocument } from "../../store/scenario-rows"
import { SCENARIO_DOCUMENT } from "../../store/testing"
import { keyOf, SCENARIO } from "./mapping"
import { applyBatch, type Mirror, mirrorOfBuilt } from "./mirror-testing"
import { onlyRow, scenariosWhere } from "./row-reads"
import { clockAt, stateOf } from "./testing"

const FIRST = "0194c000-0001-7000-8000-000000000001"
const SECOND = "0194c000-0002-7000-8000-000000000002"
const LATER = Date.parse("2026-03-01T00:00:00.000Z")

/** The canonical text of the shared Scenario document, and the hash that text states. */
function canonicalOf(): { text: string; hash: string } {
	const text = canonicalScenarioDocument(SCENARIO_DOCUMENT)
	if (isAppError(text)) throw new Error("the shared Scenario document is not canonical")
	return { text, hash: contentHash(text) }
}

/** A Scenario record stated in `text`, claiming the main plan with the clock of `ms`. */
function scenarioOf(
	id: string,
	name: string,
	main: boolean,
	ms: number,
	text: string,
	hash: string,
): RecordState {
	const values = { name, document: text, content_hash: hash, main, deleted: false }
	return stateOf(SCENARIO, id, values, clockAt(ms))
}

/** A ledger in which `FIRST` holds the main plan, applied through a batch as another device sends it. */
function withStoredMain(): { mirror: Mirror; text: string; hash: string } {
	const mirror = mirrorOfBuilt()
	const { text, hash } = canonicalOf()
	const applied = applyBatch(mirror, [scenarioOf(FIRST, "Base", true, LATER, text, hash)])
	expect(applied.written).toContain(keyOf(SCENARIO, FIRST))
	return { mirror, text, hash }
}

describe("the main plan a batch leaves behind (cli ADR-0095 §4)", () => {
	it("keeps the stored main plan when the later claim to it is refused, with no follow-up", () => {
		const { mirror, text, hash } = withStoredMain()
		const pretty = JSON.stringify(JSON.parse(text), null, 2)
		const refused = scenarioOf(SECOND, "Later", true, LATER + 1000, pretty, hash)
		const result = applyBatch(mirror, [refused])
		expect(result.review.get(keyOf(SCENARIO, SECOND))).toEqual(["malformed-record"])
		expect(result.written).not.toContain(keyOf(SCENARIO, FIRST))
		expect(result.followUps).toEqual([])
		expect(onlyRow(scenariosWhere(mirror.db, FIRST)).main).toBe(true)
		expect(scenariosWhere(mirror.db, SECOND)).toEqual([])
	})

	it("keeps the stored main plan when the later claim to it is refused for its name", () => {
		const { mirror, text, hash } = withStoredMain()
		const taken = scenarioOf(SECOND, "Base", true, LATER + 1000, text, hash)
		const result = applyBatch(mirror, [taken])
		expect(result.review.get(keyOf(SCENARIO, SECOND))).toEqual(["scenario_name_taken"])
		expect(result.followUps).toEqual([])
		expect(onlyRow(scenariosWhere(mirror.db, FIRST)).main).toBe(true)
	})

	it("hands the main plan to a valid later claim, unmarking the stored one with one follow-up", () => {
		const { mirror, text, hash } = withStoredMain()
		const later = scenarioOf(SECOND, "Later", true, LATER + 1000, text, hash)
		const result = applyBatch(mirror, [later])
		expect(result.review.size).toBe(0)
		expect(onlyRow(scenariosWhere(mirror.db, SECOND)).main).toBe(true)
		expect(onlyRow(scenariosWhere(mirror.db, FIRST)).main).toBe(false)
		const followUps = result.followUps.map((edit) => [edit.id, edit.field, edit.value])
		expect(followUps).toEqual([[FIRST, "main", false]])
	})
})
